import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { idParam, nonEmpty, objectId } from '../../validators/common';
import { uploadedImage } from '../../validators/images';
import { ApiError } from '../../utils/ApiError';
import { sendCreated, sendSuccess } from '../../utils/response';
import { slugify } from '../../utils/slug';
import { audit } from '../platform/audit.service';
import { PACKAGE_AUDIENCES, PACKAGE_KINDS, Product, RentalPlan, RoomPackage, TENURES } from '../catalog/catalog.models';
import { Vendor } from '../vendors/vendor.models';
import { Cart } from '../commerce/commerce.models';
import { quote } from '../pricing/pricing.service';
import { viewCart } from '../cart/cart.service';

/**
 * Package price for a tenure = Σ(item plan rent × qty) − bundle discount.
 * Only tenures every item offers are available.
 */
async function packagePricing(pkg: { _id: Types.ObjectId; items: Array<{ product: Types.ObjectId; quantity?: number | null }>; bundleDiscountBps?: number | null }, cityId?: string) {
  const productIds = pkg.items.map((i) => i.product);
  const approvedVendors = await Vendor.find({ status: 'approved' }).distinct('_id');
  const products = await Product.find({ _id: { $in: productIds }, status: 'approved', vendor: { $in: approvedVendors } }, { name: 1, slug: 1, images: { $slice: 1 }, depositPaise: 1, brand: 1, cityIds: 1 }).lean();
  const allAvailable = products.length === productIds.length;
  const plans = await RentalPlan.find({ product: { $in: productIds }, isActive: true }, { product: 1, tenureMonths: 1 }).lean();
  const tenures = (TENURES as readonly number[]).filter((t) => productIds.every((pid) => plans.some((p) => p.product.equals(pid) && p.tenureMonths === t)));
  const options = allAvailable
    ? await Promise.all(
        tenures.map(async (t) => {
          const q = await quote(
            pkg.items.map((i) => ({ productId: String(i.product), tenureMonths: t, quantity: i.quantity ?? 1, packageId: String(pkg._id) })),
            { cityId: cityId ?? null },
          );
          const listMonthly = q.lines.reduce((a, l) => a + l.monthlyRentPaise * l.quantity, 0);
          return {
            tenureMonths: t,
            listMonthlyPaise: listMonthly,
            monthlyRentPaise: q.totals.rentPaise,
            bundleSavingsPaise: listMonthly - q.totals.rentPaise,
            depositPaise: q.totals.depositPaise,
            payableNowPaise: q.totals.payableNowPaise,
            errors: [...new Set(q.lines.flatMap((l) => l.errors))],
          };
        }),
      )
    : [];
  const pm = new Map(products.map((p) => [String(p._id), p]));
  return {
    available: allAvailable && tenures.length > 0,
    items: pkg.items.map((i) => ({ quantity: i.quantity ?? 1, product: pm.get(String(i.product)) ?? null })),
    options,
  };
}

export const packagesRouter = Router();

packagesRouter.get('/', validate({ query: z.object({ kind: z.enum(PACKAGE_KINDS).optional(), audience: z.enum(PACKAGE_AUDIENCES).optional(), city: objectId.optional() }) }), async (req, res) => {
  const { kind, audience, city } = req.valid.query;
  const filter: Record<string, unknown> = { isActive: true };
  if (kind) filter.kind = kind;
  if (audience) filter.audience = audience;
  const pkgs = await RoomPackage.find(filter).sort({ displayOrder: 1, name: 1 }).limit(50).lean();
  const out = await Promise.all(
    pkgs.map(async (p) => {
      const pricing = await packagePricing(p, city);
      const cheapest = pricing.options.filter((o) => o.errors.length === 0).sort((a, b) => a.monthlyRentPaise - b.monthlyRentPaise)[0];
      return { ...p, itemCount: p.items.length, available: pricing.available, fromMonthlyPaise: cheapest?.monthlyRentPaise ?? null, tenures: pricing.options.map((o) => o.tenureMonths) };
    }),
  );
  sendSuccess(res, out.filter((p) => p.available));
});

packagesRouter.get('/:slug', validate({ params: z.object({ slug: z.string().max(100) }), query: z.object({ city: objectId.optional() }) }), async (req, res) => {
  const pkg = await RoomPackage.findOne({ slug: req.valid.params.slug, isActive: true }).lean();
  if (!pkg) throw ApiError.notFound('Package not found');
  sendSuccess(res, { ...pkg, ...(await packagePricing(pkg, req.valid.query.city)) });
});

/** Customer: put every item of a package into the cart at one tenure. */
packagesRouter.post('/:id/add-to-cart', authenticate, authorize('customer'), validate({ params: idParam, body: z.object({ tenureMonths: z.number().int() }) }), async (req, res) => {
  const pkg = await RoomPackage.findOne({ _id: req.valid.params.id, isActive: true }).lean();
  if (!pkg) throw ApiError.notFound('Package not found');
  const pricing = await packagePricing(pkg);
  if (!pricing.options.some((o) => o.tenureMonths === req.valid.body.tenureMonths)) throw ApiError.badRequest('Validation failed', { tenureMonths: ['This package is not offered for that tenure'] });
  const cart = (await Cart.findOne({ user: req.user!.id })) ?? (await Cart.create({ user: req.user!.id, items: [] }));
  // Re-adding a package replaces its previous lines instead of duplicating them.
  const kept = cart.items.filter((i) => String(i.package) !== String(pkg._id));
  if (kept.length + pkg.items.length > 30) throw ApiError.unprocessable('Your cart can hold up to 30 items');
  cart.items.splice(0, cart.items.length, ...kept);
  for (const it of pkg.items) cart.items.push({ product: it.product, tenureMonths: req.valid.body.tenureMonths, quantity: it.quantity ?? 1, installation: false, package: pkg._id });
  await cart.save();
  sendSuccess(res, await viewCart(req.user!.id));
});

/* ---------- Admin ---------- */
const packageFields = z.object({
  name: nonEmpty(100),
  kind: z.enum(PACKAGE_KINDS),
  audience: z.enum(PACKAGE_AUDIENCES).nullable().default(null),
  description: z.string().trim().max(2000).default(''),
  images: z.array(uploadedImage).max(6).default([]),
  items: z
    .array(z.object({ product: objectId, quantity: z.number().int().min(1).max(5).default(1) }))
    .min(2, 'A package needs at least 2 items')
    .max(15)
    .refine((xs) => new Set(xs.map((x) => x.product)).size === xs.length, 'Each product can appear once'),
  bundleDiscountBps: z.number().int().min(0).max(5000).default(0),
  isActive: z.boolean().default(true),
  displayOrder: z.number().int().min(0).max(1000).default(0),
});

async function assertPackageProducts(items: Array<{ product: string }>) {
  const n = await Product.countDocuments({ _id: { $in: items.map((i) => i.product) }, status: 'approved' });
  if (n !== items.length) throw ApiError.badRequest('Validation failed', { items: ['Every item must be an approved product'] });
}

export const adminPackagesRouter = Router();
adminPackagesRouter.use(authenticate, authorize('admin'));
adminPackagesRouter.get('/', async (_req, res) => sendSuccess(res, await RoomPackage.find().sort({ displayOrder: 1 }).populate({ path: 'items.product', select: 'name status' }).lean()));
adminPackagesRouter.post('/', validate({ body: packageFields }), async (req, res) => {
  const b = req.valid.body as z.infer<typeof packageFields>;
  await assertPackageProducts(b.items);
  const slug = slugify(b.name);
  if (await RoomPackage.exists({ slug })) throw ApiError.conflict('A package with this name already exists');
  const pkg = await RoomPackage.create({ ...b, slug });
  await audit({ actor: req.user, action: 'package.created', entityType: 'RoomPackage', entityId: pkg._id, after: b });
  sendCreated(res, pkg);
});
adminPackagesRouter.patch('/:id', validate({ params: idParam, body: packageFields.partial().strict() }), async (req, res) => {
  const pkg = await RoomPackage.findById(req.valid.params.id);
  if (!pkg) throw ApiError.notFound('Package not found');
  if (req.valid.body.items) await assertPackageProducts(req.valid.body.items);
  const before = pkg.toObject();
  pkg.set(req.valid.body);
  await pkg.save();
  await audit({ actor: req.user, action: 'package.updated', entityType: 'RoomPackage', entityId: pkg._id, before, after: req.valid.body });
  sendSuccess(res, pkg);
});
