import { Types, type ClientSession } from 'mongoose';
import { percentOf } from '../../utils/money';
import { Product, RentalPlan } from '../catalog/catalog.models';
import { Vendor } from '../vendors/vendor.models';
import { ServiceArea } from '../service-areas/service-area.model';
import { getSettings } from '../platform/settings.service';
import { evaluateCoupon, type CouponEvaluation } from '../coupons/coupons.service';
import { RoomPackage } from '../catalog/catalog.models';

/**
 * The single source of truth for money on an order. Clients never send prices.
 *
 * Per line (quantity q, monthly rent m, tenure t):
 *   rent (first month)   = m × q
 *   contract value       = m × t × q
 *   deposit (refundable) = product deposit × q        ← never taxed, never discounted
 *   delivery             = (city/area override ?? product charge) × q
 *   installation         = product installation charge × q (if requested and offered)
 *   discount             = coupon share (rent only, allocated by rent)
 *   tax                  = GST% × (rent − discount + delivery + installation)
 *   payable now          = rent − discount + delivery + installation + tax + deposit
 * Later months are billed monthly (m × q + GST).
 */

export interface PriceLineInput {
  key?: string; // caller's id for the line (cart item id)
  productId: string;
  tenureMonths: number;
  quantity: number;
  installation?: boolean;
  /** Set for lines added as part of a room / move-in package. */
  packageId?: string | null;
}

export interface PricedLine {
  key?: string;
  productId: string;
  vendorId: string;
  name: string;
  slug: string;
  brand: string;
  image: string | null;
  tenureMonths: number;
  quantity: number;
  monthlyRentPaise: number;
  /** Monthly rent after the package bundle discount (equals monthlyRentPaise otherwise). */
  effectiveMonthlyRentPaise: number;
  bundleDiscountPaise: number;
  packageId: string | null;
  packageName: string | null;
  rentPaise: number;
  contractValuePaise: number;
  depositPaise: number;
  deliveryPaise: number;
  installation: boolean;
  installationPaise: number;
  discountPaise: number;
  taxPaise: number;
  payableNowPaise: number;
  commissionBps: number;
  /** Blocking problems; an order cannot be placed while any line has errors. */
  errors: string[];
  warnings: string[];
  availableTenures: Array<{ tenureMonths: number; monthlyRentPaise: number }>;
}

export interface Quote {
  lines: PricedLine[];
  totals: {
    rentPaise: number;
    depositPaise: number;
    deliveryPaise: number;
    installationPaise: number;
    discountPaise: number;
    taxPaise: number;
    payableNowPaise: number;
    contractValuePaise: number;
    monthlyRecurringPaise: number;
    taxBps: number;
  };
  coupon: CouponEvaluation | null;
  hasErrors: boolean;
}

/** Splits `amount` across `weights` proportionally, in integers that sum exactly to `amount`. */
export function allocate(amount: number, weights: number[]): number[] {
  const total = weights.reduce((a, b) => a + b, 0);
  if (amount === 0 || total === 0) return weights.map(() => 0);
  const raw = weights.map((w) => (amount * w) / total);
  const out = raw.map(Math.floor);
  let rest = amount - out.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => ({ i, frac: r - Math.floor(r) })).sort((a, b) => b.frac - a.frac);
  for (let k = 0; rest > 0; k++, rest--) out[order[k % order.length].i]++;
  return out;
}

export async function quote(
  inputs: PriceLineInput[],
  ctx: { cityId?: string | null; areaId?: string | null; couponCode?: string | null; userId?: string; session?: ClientSession },
): Promise<Quote> {
  const s = ctx.session ?? null;
  const settings = await getSettings();
  const taxBps = settings.taxBps ?? 0;

  const productIds = [...new Set(inputs.map((l) => l.productId))].filter((id) => Types.ObjectId.isValid(id));
  const [products, plans, area, city] = await Promise.all([
    Product.find({ _id: { $in: productIds } }).session(s).lean(),
    RentalPlan.find({ product: { $in: productIds }, isActive: true }).session(s).lean(),
    ctx.areaId ? ServiceArea.findById(ctx.areaId).session(s).lean() : null,
    ctx.cityId ? ServiceArea.findById(ctx.cityId).session(s).lean() : null,
  ]);
  const vendors = await Vendor.find({ _id: { $in: products.map((p) => p.vendor) } }, { status: 1, commissionBps: 1 }).session(s).lean();
  const pm = new Map(products.map((p) => [String(p._id), p]));
  const vm = new Map(vendors.map((v) => [String(v._id), v]));

  // Area override beats city override beats the product's own delivery charge.
  const deliveryOverride = area?.deliveryChargePaise ?? city?.deliveryChargePaise ?? null;

  const lines: PricedLine[] = inputs.map((input) => {
    const p = pm.get(input.productId);
    const errors: string[] = [];
    const warnings: string[] = [];
    if (!p) {
      return blankLine(input, ['This product no longer exists']);
    }
    const vendor = vm.get(String(p.vendor));
    const productPlans = plans.filter((pl) => String(pl.product) === input.productId).sort((a, b) => a.tenureMonths - b.tenureMonths);
    const plan = productPlans.find((pl) => pl.tenureMonths === input.tenureMonths);

    if (p.status !== 'approved' || vendor?.status !== 'approved') errors.push('This product is currently unavailable');
    if (!plan) errors.push(`No ${input.tenureMonths}-month plan is available for this product`);
    if (input.tenureMonths < p.minTenureMonths || input.tenureMonths > p.maxTenureMonths) errors.push(`Choose a tenure between ${p.minTenureMonths} and ${p.maxTenureMonths} months`);
    if (ctx.cityId && !p.cityIds.some((c) => String(c) === String(ctx.cityId))) errors.push('Not delivered to your selected city');
    if (city && !city.deliveryAvailable) errors.push(`Delivery is paused in ${city.name}`);
    if (area && !area.deliveryAvailable) errors.push(`Delivery is paused in ${area.name}`);

    let installation = Boolean(input.installation);
    if (installation && !p.installationAvailable) {
      installation = false;
      warnings.push('Installation is not offered for this product');
    }

    const q = input.quantity;
    const monthly = plan?.monthlyRentPaise ?? 0;
    return {
      key: input.key,
      productId: input.productId,
      vendorId: String(p.vendor),
      name: p.name,
      slug: p.slug,
      brand: p.brand ?? '',
      image: p.images?.[0]?.url ?? null,
      tenureMonths: input.tenureMonths,
      quantity: q,
      monthlyRentPaise: monthly,
      effectiveMonthlyRentPaise: monthly,
      bundleDiscountPaise: 0,
      packageId: input.packageId ?? null,
      packageName: null,
      rentPaise: monthly * q,
      contractValuePaise: monthly * input.tenureMonths * q,
      depositPaise: p.depositPaise * q,
      deliveryPaise: (deliveryOverride ?? p.deliveryChargePaise) * q,
      installation,
      installationPaise: installation ? p.installationChargePaise * q : 0,
      discountPaise: 0,
      taxPaise: 0,
      payableNowPaise: 0,
      commissionBps: vendor?.commissionBps ?? settings.defaultCommissionBps ?? 0,
      errors,
      warnings,
      availableTenures: productPlans.map((pl) => ({ tenureMonths: pl.tenureMonths, monthlyRentPaise: pl.monthlyRentPaise })),
    };
  });

  await applyBundleDiscounts(lines, s);

  // Coupon: evaluated on first-month rent of valid lines, then allocated by rent.
  let coupon: CouponEvaluation | null = null;
  if (ctx.couponCode) {
    const rentByVendor = new Map<string, number>();
    for (const l of lines) if (l.errors.length === 0) rentByVendor.set(l.vendorId, (rentByVendor.get(l.vendorId) ?? 0) + l.rentPaise);
    coupon = await evaluateCoupon(ctx.couponCode, ctx.userId, rentByVendor, ctx.session);
    if (coupon.ok) {
      const eligible = lines.map((l) => l.errors.length === 0 && (!coupon!.vendor || String(coupon!.vendor) === l.vendorId));
      const shares = allocate(coupon.discountPaise, lines.map((l, i) => (eligible[i] ? l.rentPaise : 0)));
      lines.forEach((l, i) => (l.discountPaise = shares[i]));
    }
  }

  for (const l of lines) {
    const taxable = l.rentPaise - l.discountPaise + l.deliveryPaise + l.installationPaise;
    l.taxPaise = percentOf(taxable, taxBps);
    l.payableNowPaise = taxable + l.taxPaise + l.depositPaise;
  }

  const sum = (f: (l: PricedLine) => number) => lines.reduce((a, l) => a + f(l), 0);
  const monthlyRent = sum((l) => l.rentPaise);
  return {
    lines,
    totals: {
      rentPaise: monthlyRent,
      depositPaise: sum((l) => l.depositPaise),
      deliveryPaise: sum((l) => l.deliveryPaise),
      installationPaise: sum((l) => l.installationPaise),
      discountPaise: sum((l) => l.discountPaise),
      taxPaise: sum((l) => l.taxPaise),
      payableNowPaise: sum((l) => l.payableNowPaise),
      contractValuePaise: sum((l) => l.contractValuePaise),
      monthlyRecurringPaise: monthlyRent + percentOf(monthlyRent, taxBps),
      taxBps,
    },
    coupon,
    hasErrors: lines.some((l) => l.errors.length > 0),
  };
}

function blankLine(input: PriceLineInput, errors: string[]): PricedLine {
  return {
    key: input.key,
    productId: input.productId,
    vendorId: '',
    name: 'Unavailable product',
    slug: '',
    brand: '',
    image: null,
    tenureMonths: input.tenureMonths,
    quantity: input.quantity,
    monthlyRentPaise: 0,
    effectiveMonthlyRentPaise: 0,
    bundleDiscountPaise: 0,
    packageId: input.packageId ?? null,
    packageName: null,
    rentPaise: 0,
    contractValuePaise: 0,
    depositPaise: 0,
    deliveryPaise: 0,
    installation: false,
    installationPaise: 0,
    discountPaise: 0,
    taxPaise: 0,
    payableNowPaise: 0,
    commissionBps: 0,
    errors,
    warnings: [],
    availableTenures: [],
  };
}

/**
 * Package bundle discount: applies only while every item of the package is in the
 * cart (at least the package quantity, same tenure, no errors). Removing an item
 * removes the discount for the rest.
 */
async function applyBundleDiscounts(lines: PricedLine[], session: ClientSession | null) {
  const ids = [...new Set(lines.map((l) => l.packageId).filter(Boolean))] as string[];
  if (ids.length === 0) return;
  const pkgs = await RoomPackage.find({ _id: { $in: ids }, isActive: true }).session(session).lean();
  for (const pkg of pkgs) {
    const group = lines.filter((l) => l.packageId === String(pkg._id));
    group.forEach((l) => (l.packageName = pkg.name));
    const sameTenure = new Set(group.map((l) => l.tenureMonths)).size === 1;
    const complete =
      sameTenure &&
      group.every((l) => l.errors.length === 0) &&
      pkg.items.every((it) => group.some((l) => l.productId === String(it.product) && l.quantity >= (it.quantity ?? 1)));
    if (!complete) {
      group.forEach((l) => l.warnings.push(`Add all items of "${pkg.name}" with the same tenure to get the bundle discount`));
      continue;
    }
    for (const l of group) {
      const off = percentOf(l.monthlyRentPaise, pkg.bundleDiscountBps ?? 0);
      l.bundleDiscountPaise = off * l.quantity;
      l.effectiveMonthlyRentPaise = l.monthlyRentPaise - off;
      l.rentPaise = l.effectiveMonthlyRentPaise * l.quantity;
      l.contractValuePaise = l.effectiveMonthlyRentPaise * l.tenureMonths * l.quantity;
    }
  }
  for (const l of lines) if (l.packageId && !pkgs.some((p) => String(p._id) === l.packageId)) l.packageId = null;
}
