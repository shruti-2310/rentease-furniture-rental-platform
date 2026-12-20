import { Types, type PipelineStage } from 'mongoose';
import type { z } from 'zod';
import type { AuthUser } from '../../middleware/auth';
import { ApiError } from '../../utils/ApiError';
import { buildMeta, skipFor } from '../../utils/pagination';
import { escapeRegex, uniqueSlug } from '../../utils/slug';
import { audit } from '../platform/audit.service';
import { notify } from '../notifications/notification.service';
import { Vendor } from '../vendors/vendor.models';
import { InventoryUnit } from '../inventory/inventory.models';
import { OrderItem } from '../commerce/commerce.models';
import { BrowsingEvent } from '../users/user.models';
import { Category, Product, RentalPlan, type ProductStatus } from './catalog.models';
import { CONTENT_FIELDS, type PublicListQuery, type createProductBody, type plansBody, type updateProductBody } from './products.validators';

type CreateInput = z.infer<typeof createProductBody>;
type UpdateInput = z.infer<typeof updateProductBody>;

/* ======================================================================
 * Helpers
 * ==================================================================== */

async function assertCategoryPair(categoryId: string, subcategoryId?: string | null) {
  const cat = await Category.findById(categoryId).lean();
  if (!cat || cat.parent) throw ApiError.badRequest('Validation failed', { category: ['Choose a top-level category'] });
  if (subcategoryId) {
    const sub = await Category.findOne({ _id: subcategoryId, parent: cat._id }).lean();
    if (!sub) throw ApiError.badRequest('Validation failed', { subcategory: ['This subcategory is not inside the chosen category'] });
  }
}

/** Ids of vendors whose listings may be public. */
async function approvedVendorIds(): Promise<Types.ObjectId[]> {
  return Vendor.find({ status: 'approved' }).distinct('_id');
}

/** Recomputes the denormalised plan fields used by catalog filters and sorting. */
export async function refreshPlanSummary(productId: Types.ObjectId | string) {
  const plans = await RentalPlan.find({ product: productId, isActive: true }, { tenureMonths: 1, monthlyRentPaise: 1 }).lean();
  await Product.updateOne(
    { _id: productId },
    {
      $set: {
        minMonthlyPaise: plans.length ? Math.min(...plans.map((p) => p.monthlyRentPaise)) : 0,
        tenures: plans.map((p) => p.tenureMonths).sort((a, b) => a - b),
      },
    },
  );
}

/** Units that can currently take bookings (date-level availability arrives with reservations in Phase 3). */
async function availableUnitCounts(productIds: Types.ObjectId[]) {
  const rows = await InventoryUnit.aggregate<{ _id: Types.ObjectId; n: number }>([
    { $match: { product: { $in: productIds }, status: 'available' } },
    { $group: { _id: '$product', n: { $sum: 1 } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), r.n]));
}

async function ownProduct(vendorId: Types.ObjectId, productId: string) {
  const p = await Product.findOne({ _id: productId, vendor: vendorId });
  if (!p) throw ApiError.notFound('Product not found');
  return p;
}

/* ======================================================================
 * Vendor
 * ==================================================================== */

export async function vendorList(vendorId: Types.ObjectId, q: { page: number; limit: number; status?: ProductStatus; search?: string }) {
  const filter: Record<string, unknown> = { vendor: vendorId };
  if (q.status) filter.status = q.status;
  if (q.search) filter.name = new RegExp(escapeRegex(q.search), 'i');
  const [items, total] = await Promise.all([
    Product.find(filter).sort({ updatedAt: -1 }).skip(skipFor(q.page, q.limit)).limit(q.limit).populate({ path: 'category', select: 'name slug' }).lean(),
    Product.countDocuments(filter),
  ]);
  const ids = items.map((p) => p._id);
  const [units, planCounts] = await Promise.all([
    InventoryUnit.aggregate<{ _id: Types.ObjectId; total: number; available: number }>([
      { $match: { product: { $in: ids } } },
      { $group: { _id: '$product', total: { $sum: 1 }, available: { $sum: { $cond: [{ $eq: ['$status', 'available'] }, 1, 0] } } } },
    ]),
    RentalPlan.aggregate<{ _id: Types.ObjectId; n: number }>([{ $match: { product: { $in: ids }, isActive: true } }, { $group: { _id: '$product', n: { $sum: 1 } } }]),
  ]);
  const um = new Map(units.map((u) => [String(u._id), u]));
  const pm = new Map(planCounts.map((p) => [String(p._id), p.n]));
  return {
    items: items.map((p) => ({ ...p, unitCount: um.get(String(p._id))?.total ?? 0, availableUnits: um.get(String(p._id))?.available ?? 0, planCount: pm.get(String(p._id)) ?? 0 })),
    meta: buildMeta(q.page, q.limit, total),
  };
}

export async function vendorGet(vendorId: Types.ObjectId, productId: string) {
  const p = await Product.findOne({ _id: productId, vendor: vendorId })
    .populate({ path: 'category', select: 'name slug' })
    .populate({ path: 'subcategory', select: 'name slug' })
    .lean();
  if (!p) throw ApiError.notFound('Product not found');
  const plans = await RentalPlan.find({ product: p._id }).sort({ tenureMonths: 1 }).lean();
  return { ...p, plans };
}

export async function vendorCreate(actor: AuthUser, vendorId: Types.ObjectId, input: CreateInput) {
  await assertCategoryPair(input.category, input.subcategory);
  const vendor = await Vendor.findById(vendorId, { serviceAreas: 1 }).lean();
  const p = await Product.create({ ...input, vendor: vendorId, slug: uniqueSlug(input.name), status: 'draft', cityIds: vendor?.serviceAreas ?? [] });
  await audit({ actor, action: 'product.created', entityType: 'Product', entityId: p._id, after: { name: p.name, status: 'draft' } });
  return vendorGet(vendorId, String(p._id));
}

export async function vendorUpdate(actor: AuthUser, vendorId: Types.ObjectId, productId: string, input: UpdateInput) {
  const p = await ownProduct(vendorId, productId);
  if (p.status === 'archived') throw ApiError.unprocessable('Restore the product before editing it');

  if (input.category || input.subcategory !== undefined) {
    await assertCategoryPair(input.category ?? String(p.category), input.subcategory === undefined ? (p.subcategory ? String(p.subcategory) : null) : input.subcategory);
  }
  const nextMin = input.minTenureMonths ?? p.minTenureMonths;
  const nextMax = input.maxTenureMonths ?? p.maxTenureMonths;
  if (nextMin > nextMax) throw ApiError.badRequest('Validation failed', { maxTenureMonths: ['Maximum tenure must be at least the minimum'] });
  if (input.minTenureMonths || input.maxTenureMonths) {
    const outside = await RentalPlan.exists({ product: p._id, isActive: true, $or: [{ tenureMonths: { $lt: nextMin } }, { tenureMonths: { $gt: nextMax } }] });
    if (outside) throw ApiError.unprocessable('Some active rental plans fall outside the new tenure range. Update the plans first.');
  }

  const before = { status: p.status, name: p.name, depositPaise: p.depositPaise };
  // Compare real values: forms resend every field, and Mongoose marks arrays as modified
  // even when they are set to identical contents.
  const norm = (v: unknown) => JSON.stringify(v ?? null, (_k, x) => (x && typeof x === 'object' && '_bsontype' in x ? String(x) : x));
  const snapshot = Object.fromEntries(CONTENT_FIELDS.map((f) => [f, norm(p.toObject()[f])]));
  p.set(input);
  // Material content changes on a live listing go back through review.
  const contentChanged = CONTENT_FIELDS.some((f) => f in input && norm(p.toObject()[f]) !== snapshot[f]);
  let resubmitted = false;
  if (p.status === 'approved' && contentChanged) {
    p.status = 'pending_approval';
    resubmitted = true;
  }
  await p.save();
  await audit({ actor, action: 'product.updated', entityType: 'Product', entityId: p._id, before, after: { ...input, status: p.status } });
  if (resubmitted) await notifyAdmins('Product changed, needs review', `"${p.name}" was edited and is waiting for re-approval.`, `/admin/products?status=pending_approval`);
  return { ...(await vendorGet(vendorId, productId)), resubmittedForReview: resubmitted };
}

export async function vendorSetPlans(actor: AuthUser, vendorId: Types.ObjectId, productId: string, input: z.infer<typeof plansBody>) {
  const p = await ownProduct(vendorId, productId);
  if (p.status === 'archived') throw ApiError.unprocessable('Restore the product before editing plans');
  const out = input.plans.filter((pl) => pl.isActive && (pl.tenureMonths < p.minTenureMonths || pl.tenureMonths > p.maxTenureMonths));
  if (out.length) {
    throw ApiError.badRequest('Validation failed', { plans: [`Tenure ${out[0].tenureMonths} months is outside this product's ${p.minTenureMonths}–${p.maxTenureMonths} month range`] });
  }
  const active = input.plans.filter((pl) => pl.isActive);
  if (active.length === 0) throw ApiError.badRequest('Validation failed', { plans: ['Keep at least one plan active'] });

  // discountBps = saving per month vs. the shortest active tenure (display only).
  const shortest = [...active].sort((a, b) => a.tenureMonths - b.tenureMonths)[0];
  const before = await RentalPlan.find({ product: p._id }).lean();
  for (const pl of input.plans) {
    const discountBps = pl.isActive && shortest.monthlyRentPaise > pl.monthlyRentPaise ? Math.floor(((shortest.monthlyRentPaise - pl.monthlyRentPaise) * 10000) / shortest.monthlyRentPaise) : 0;
    await RentalPlan.updateOne(
      { product: p._id, tenureMonths: pl.tenureMonths },
      { $set: { monthlyRentPaise: pl.monthlyRentPaise, isActive: pl.isActive, discountBps } },
      { upsert: true },
    );
  }
  // Tenures not in the request are switched off (kept for history; past orders snapshot their price).
  await RentalPlan.updateMany({ product: p._id, tenureMonths: { $nin: input.plans.map((pl) => pl.tenureMonths) } }, { $set: { isActive: false } });
  await refreshPlanSummary(p._id);
  await audit({
    actor,
    action: 'product.plans_updated',
    entityType: 'Product',
    entityId: p._id,
    before: before.map((b) => ({ t: b.tenureMonths, rent: b.monthlyRentPaise, on: b.isActive })),
    after: input.plans,
  });
  return vendorGet(vendorId, productId);
}

/** Checks a listing is complete enough to be reviewed. Returns a list of missing items. */
async function completenessIssues(p: InstanceType<typeof Product>) {
  const issues: string[] = [];
  if (p.images.length === 0) issues.push('Add at least one photo');
  if (!(await RentalPlan.exists({ product: p._id, isActive: true }))) issues.push('Add at least one rental plan');
  if (p.description.length < 20) issues.push('Write a longer description');
  return issues;
}

async function notifyAdmins(title: string, body: string, link: string) {
  const { User } = await import('../users/user.models');
  const admins = await User.find({ role: 'admin', status: 'active' }, { _id: 1 }).lean();
  await notify(admins.map((a) => ({ user: a._id, type: 'product_status' as const, title, body, link })));
}

export async function vendorSubmit(actor: AuthUser, vendorId: Types.ObjectId, productId: string) {
  const p = await ownProduct(vendorId, productId);
  if (!['draft', 'rejected'].includes(p.status)) throw ApiError.unprocessable(`A ${p.status.replace('_', ' ')} product cannot be submitted`);
  const issues = await completenessIssues(p);
  if (issues.length) throw ApiError.unprocessable('This listing is not ready for review', { issues });
  const before = p.status;
  p.status = 'pending_approval';
  p.rejectionReason = undefined;
  await p.save();
  await audit({ actor, action: 'product.submitted', entityType: 'Product', entityId: p._id, before: { status: before }, after: { status: p.status } });
  await notifyAdmins('Product waiting for approval', `"${p.name}" was submitted for review.`, `/admin/products?status=pending_approval`);
  return p.toObject();
}

export async function vendorArchive(actor: AuthUser, vendorId: Types.ObjectId, productId: string) {
  const p = await ownProduct(vendorId, productId);
  if (p.status === 'archived') return p.toObject();
  const before = p.status;
  p.status = 'archived';
  await p.save();
  await audit({ actor, action: 'product.archived', entityType: 'Product', entityId: p._id, before: { status: before }, after: { status: 'archived' } });
  return p.toObject();
}

export async function vendorRestore(actor: AuthUser, vendorId: Types.ObjectId, productId: string) {
  const p = await ownProduct(vendorId, productId);
  if (p.status !== 'archived') throw ApiError.unprocessable('Only archived products can be restored');
  p.status = 'draft';
  await p.save();
  await audit({ actor, action: 'product.restored', entityType: 'Product', entityId: p._id, before: { status: 'archived' }, after: { status: 'draft' } });
  return p.toObject();
}

export async function vendorDelete(actor: AuthUser, vendorId: Types.ObjectId, productId: string) {
  const p = await ownProduct(vendorId, productId);
  if (!['draft', 'rejected'].includes(p.status)) throw ApiError.unprocessable('Only draft or rejected products can be deleted. Archive it instead.');
  if (await OrderItem.exists({ product: p._id })) throw ApiError.conflict('This product has orders. Archive it instead.');
  if (await InventoryUnit.exists({ product: p._id })) throw ApiError.conflict('Remove its inventory units first, or archive it.');
  await RentalPlan.deleteMany({ product: p._id });
  await p.deleteOne();
  await audit({ actor, action: 'product.deleted', entityType: 'Product', entityId: p._id, before: { name: p.name } });
}

/* ======================================================================
 * Admin moderation
 * ==================================================================== */

export async function adminList(q: { page: number; limit: number; status?: ProductStatus; search?: string; vendor?: string; category?: string }) {
  const filter: Record<string, unknown> = {};
  if (q.status) filter.status = q.status;
  if (q.vendor) filter.vendor = q.vendor;
  if (q.category) filter.$or = [{ category: q.category }, { subcategory: q.category }];
  if (q.search) filter.name = new RegExp(escapeRegex(q.search), 'i');
  const [items, total] = await Promise.all([
    Product.find(filter)
      .sort({ status: 1, updatedAt: -1 })
      .skip(skipFor(q.page, q.limit))
      .limit(q.limit)
      .populate({ path: 'vendor', select: 'businessName slug status' })
      .populate({ path: 'category', select: 'name' })
      .lean(),
    Product.countDocuments(filter),
  ]);
  return { items, meta: buildMeta(q.page, q.limit, total) };
}

export async function adminGet(productId: string) {
  const p = await Product.findById(productId)
    .populate({ path: 'vendor', select: 'businessName slug status user' })
    .populate({ path: 'category', select: 'name slug' })
    .populate({ path: 'subcategory', select: 'name slug' })
    .lean();
  if (!p) throw ApiError.notFound('Product not found');
  const [plans, units] = await Promise.all([
    RentalPlan.find({ product: p._id }).sort({ tenureMonths: 1 }).lean(),
    InventoryUnit.aggregate<{ _id: string; n: number }>([{ $match: { product: p._id } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
  ]);
  return { ...p, plans, unitsByStatus: Object.fromEntries(units.map((u) => [u._id, u.n])) };
}

const MODERATION: Record<string, { from: ProductStatus[]; to: ProductStatus; needsReason: boolean; title: string }> = {
  approve: { from: ['pending_approval'], to: 'approved', needsReason: false, title: 'Product approved' },
  reject: { from: ['pending_approval'], to: 'rejected', needsReason: true, title: 'Product not approved' },
  suspend: { from: ['approved'], to: 'suspended', needsReason: true, title: 'Product suspended' },
  reinstate: { from: ['suspended'], to: 'approved', needsReason: false, title: 'Product reinstated' },
};

export async function adminModerate(actor: AuthUser, productId: string, action: keyof typeof MODERATION, reason?: string) {
  const m = MODERATION[action];
  if (m.needsReason && !reason) throw ApiError.badRequest('Validation failed', { reason: ['A reason is required'] });
  const p = await Product.findById(productId);
  if (!p) throw ApiError.notFound('Product not found');
  if (!m.from.includes(p.status as ProductStatus)) throw ApiError.unprocessable(`Cannot ${action} a product that is ${p.status.replace('_', ' ')}`);
  const vendor = await Vendor.findById(p.vendor, { status: 1, user: 1 }).lean();
  if (m.to === 'approved') {
    if (vendor?.status !== 'approved') throw ApiError.unprocessable('Approve the vendor before approving their products');
    const issues = await completenessIssues(p);
    if (issues.length) throw ApiError.unprocessable('This listing is incomplete', { issues });
  }
  const before = p.status;
  p.status = m.to;
  p.rejectionReason = m.needsReason ? reason : undefined;
  if (m.to === 'approved') {
    p.approvedAt = new Date();
    p.approvedBy = new Types.ObjectId(actor.id);
  }
  await p.save();
  await audit({ actor, action: `product.${action}`, entityType: 'Product', entityId: p._id, before: { status: before }, after: { status: p.status }, note: reason });
  if (vendor) {
    await notify({
      user: vendor.user,
      type: 'product_status',
      title: `${m.title}: ${p.name}`,
      body: reason ? `Reason: ${reason}` : m.to === 'approved' ? 'It is now visible in the marketplace.' : '',
      link: `/vendor/products/${p._id}`,
      email: true,
    });
  }
  return p.toObject();
}

/* ======================================================================
 * Public catalog
 * ==================================================================== */

const CARD_FIELDS = {
  name: 1, slug: 1, brand: 1, condition: 1, images: { $slice: 2 }, minMonthlyPaise: 1, depositPaise: 1, tenures: 1,
  ratingAvg: 1, ratingCount: 1, rentalCount: 1, vendor: 1, category: 1, subcategory: 1, createdAt: 1,
} as const;

async function buildPublicFilter(q: PublicListQuery, opts: { ignoreBrand?: boolean } = {}) {
  const and: Record<string, unknown>[] = [{ status: 'approved' }, { vendor: { $in: await approvedVendorIds() } }];

  if (q.category) {
    const cat = await Category.findOne({ slug: q.category, isVisible: true }, { _id: 1, parent: 1 }).lean();
    if (!cat) return null;
    and.push(cat.parent ? { subcategory: cat._id } : { category: cat._id });
  }
  if (q.subcategory) {
    const sub = await Category.findOne({ slug: q.subcategory, isVisible: true }, { _id: 1 }).lean();
    if (!sub) return null;
    and.push({ subcategory: sub._id });
  }
  if (q.group) {
    const ids = await Category.find({ group: q.group, parent: null, isVisible: true }).distinct('_id');
    and.push({ category: { $in: ids } });
  }
  if (q.vendor) {
    const v = await Vendor.findOne({ slug: q.vendor, status: 'approved' }, { _id: 1 }).lean();
    if (!v) return null;
    and.push({ vendor: v._id });
  }
  if (q.city) and.push({ cityIds: new Types.ObjectId(q.city) });
  if (q.minPrice !== undefined || q.maxPrice !== undefined) {
    and.push({ minMonthlyPaise: { ...(q.minPrice !== undefined ? { $gte: q.minPrice } : {}), ...(q.maxPrice !== undefined ? { $lte: q.maxPrice } : {}), $gt: 0 } });
  }
  if (q.brand?.length && !opts.ignoreBrand) and.push({ brand: { $in: q.brand.map((b: string) => new RegExp(`^${escapeRegex(b)}$`, 'i')) } });
  if (q.condition?.length) and.push({ condition: { $in: q.condition } });
  if (q.tenure) and.push({ tenures: q.tenure });
  if (q.availability === 'in_stock') {
    and.push({ _id: { $in: await InventoryUnit.distinct('product', { status: 'available' }) } });
  }
  if (q.q) and.push({ $text: { $search: q.q } });
  return { $and: and };
}

const SORTS: Record<string, Record<string, 1 | -1 | { $meta: 'textScore' }>> = {
  price_asc: { minMonthlyPaise: 1, _id: 1 },
  price_desc: { minMonthlyPaise: -1, _id: 1 },
  popular: { rentalCount: -1, viewCount: -1, _id: 1 },
  rating: { ratingAvg: -1, ratingCount: -1, _id: 1 },
  newest: { createdAt: -1, _id: 1 },
};

async function decorateCards(items: Array<Record<string, unknown> & { _id: Types.ObjectId }>) {
  const [avail, vendors, cats] = await Promise.all([
    availableUnitCounts(items.map((p) => p._id)),
    Vendor.find({ _id: { $in: items.map((p) => p.vendor) } }, { businessName: 1, slug: 1 }).lean(),
    Category.find({ _id: { $in: items.flatMap((p) => [p.category, p.subcategory].filter(Boolean)) } }, { name: 1, slug: 1 }).lean(),
  ]);
  const vm = new Map(vendors.map((v) => [String(v._id), { _id: v._id, businessName: v.businessName, slug: v.slug }]));
  const cm = new Map(cats.map((c) => [String(c._id), { _id: c._id, name: c.name, slug: c.slug }]));
  return items.map((p) => {
    const available = avail.get(String(p._id)) ?? 0;
    return {
      ...p,
      vendor: vm.get(String(p.vendor)) ?? null,
      category: cm.get(String(p.category)) ?? null,
      subcategory: p.subcategory ? (cm.get(String(p.subcategory)) ?? null) : null,
      availableUnits: available,
      availability: available > 0 ? 'in_stock' : 'out_of_stock',
    };
  });
}

export async function publicList(q: PublicListQuery) {
  const filter = await buildPublicFilter(q);
  if (!filter) return { items: [], meta: buildMeta(q.page, q.limit, 0), facets: { brands: [], priceRange: null } };

  const sort = q.sort === 'relevance' ? (q.q ? { score: { $meta: 'textScore' as const }, _id: 1 as const } : SORTS.popular) : SORTS[q.sort];
  const projection = q.q ? { ...CARD_FIELDS, score: { $meta: 'textScore' } } : CARD_FIELDS;

  const brandFilter = await buildPublicFilter(q, { ignoreBrand: true });
  const [items, total, brandFacet, priceFacet] = await Promise.all([
    Product.find(filter, projection).sort(sort).skip(skipFor(q.page, q.limit)).limit(q.limit).lean(),
    Product.countDocuments(filter),
    Product.aggregate<{ _id: string; count: number }>([
      { $match: brandFilter! },
      { $match: { brand: { $nin: [null, ''] } } },
      { $group: { _id: '$brand', count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } },
      { $limit: 30 },
    ] as PipelineStage[]),
    Product.aggregate<{ min: number; max: number }>([
      { $match: filter },
      { $match: { minMonthlyPaise: { $gt: 0 } } },
      { $group: { _id: null, min: { $min: '$minMonthlyPaise' }, max: { $max: '$minMonthlyPaise' } } },
    ] as PipelineStage[]),
  ]);
  return {
    items: await decorateCards(items as never),
    meta: buildMeta(q.page, q.limit, total),
    facets: { brands: brandFacet.map((b) => ({ name: b._id, count: b.count })), priceRange: priceFacet[0] ? { min: priceFacet[0].min, max: priceFacet[0].max } : null },
  };
}

export async function publicDetail(slug: string, viewerId?: string) {
  const vendorIds = await approvedVendorIds();
  const p = await Product.findOne({ slug, status: 'approved', vendor: { $in: vendorIds } }, { rejectionReason: 0, approvedBy: 0, viewCount: 0 })
    .populate({ path: 'category', select: 'name slug group' })
    .populate({ path: 'subcategory', select: 'name slug' })
    .populate({ path: 'vendor', select: 'businessName slug logoUrl ratingAvg ratingCount description' })
    .populate({ path: 'cityIds', select: 'name slug' })
    .lean();
  if (!p) throw ApiError.notFound('Product not found');

  const [plans, avail] = await Promise.all([
    RentalPlan.find({ product: p._id, isActive: true }, { tenureMonths: 1, monthlyRentPaise: 1, discountBps: 1 }).sort({ tenureMonths: 1 }).lean(),
    availableUnitCounts([p._id]),
  ]);
  // Best-effort analytics; never blocks or fails the request.
  void Product.updateOne({ _id: p._id }, { $inc: { viewCount: 1 } }).catch(() => undefined);
  if (viewerId) void BrowsingEvent.create({ user: viewerId, product: p._id, category: (p.category as { _id: Types.ObjectId })?._id }).catch(() => undefined);

  const { cityIds, ...rest } = p;
  const availableUnits = avail.get(String(p._id)) ?? 0;
  return {
    ...rest,
    cities: cityIds,
    plans: plans.map((pl) => ({ ...pl, totalRentPaise: pl.monthlyRentPaise * pl.tenureMonths })),
    availableUnits,
    availability: availableUnits > 0 ? 'in_stock' : 'out_of_stock',
  };
}

export async function publicSimilar(slug: string, limit = 8) {
  const p = await Product.findOne({ slug, status: 'approved' }, { category: 1, subcategory: 1, minMonthlyPaise: 1 }).lean();
  if (!p) throw ApiError.notFound('Product not found');
  const vendorIds = await approvedVendorIds();
  const base = { _id: { $ne: p._id }, status: 'approved' as const, vendor: { $in: vendorIds } };
  const lo = Math.floor(p.minMonthlyPaise * 0.6);
  const hi = Math.ceil(p.minMonthlyPaise * 1.4);

  // Prefer same subcategory in a similar price band, then widen to the category.
  const picked = await Product.find({ ...base, ...(p.subcategory ? { subcategory: p.subcategory } : { category: p.category }), minMonthlyPaise: { $gte: lo, $lte: hi } }, CARD_FIELDS)
    .sort({ ratingAvg: -1, rentalCount: -1 })
    .limit(limit)
    .lean();
  if (picked.length < limit) {
    const more = await Product.find({ ...base, category: p.category, _id: { $nin: [p._id, ...picked.map((x) => x._id)] } }, CARD_FIELDS)
      .sort({ rentalCount: -1, ratingAvg: -1 })
      .limit(limit - picked.length)
      .lean();
    picked.push(...more);
  }
  return decorateCards(picked as never);
}
