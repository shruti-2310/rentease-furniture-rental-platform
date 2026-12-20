import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { authenticate, authorize, optionalAuth, requireVendor } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { idParam, objectId } from '../../validators/common';
import { ApiError } from '../../utils/ApiError';
import { buildMeta, paginationQuery, skipFor } from '../../utils/pagination';
import { sendCreated, sendSuccess } from '../../utils/response';
import { audit } from '../platform/audit.service';
import { notify } from '../notifications/notification.service';
import { Product } from '../catalog/catalog.models';
import { Vendor } from '../vendors/vendor.models';
import { Rental, type RentalStatus } from '../rentals/rental.models';
import { Wishlist } from '../commerce/commerce.models';
import { BrowsingEvent } from '../users/user.models';
import { REVIEW_STATUSES, Review } from './engagement.models';

/** Rental history that proves the customer actually used the product. */
const VERIFYING_STATUSES: RentalStatus[] = ['active', 'extension_requested', 'return_requested', 'pickup_scheduled', 'inspection_pending', 'completed'];

/** Keeps product and vendor rating aggregates in sync with published reviews. */
export async function refreshRatings(productId: Types.ObjectId | string) {
  const pid = new Types.ObjectId(String(productId));
  const [p] = await Review.aggregate<{ avg: number; n: number }>([{ $match: { product: pid, status: 'published' } }, { $group: { _id: null, avg: { $avg: '$rating' }, n: { $sum: 1 } } }]);
  const product = await Product.findByIdAndUpdate(pid, { $set: { ratingAvg: p ? Math.round(p.avg * 10) / 10 : 0, ratingCount: p?.n ?? 0 } }, { returnDocument: 'after' }).lean();
  if (!product) return;
  const [v] = await Review.aggregate<{ avg: number; n: number }>([{ $match: { vendor: product.vendor, status: 'published' } }, { $group: { _id: null, avg: { $avg: '$rating' }, n: { $sum: 1 } } }]);
  await Vendor.updateOne({ _id: product.vendor }, { $set: { ratingAvg: v ? Math.round(v.avg * 10) / 10 : 0, ratingCount: v?.n ?? 0 } });
}

/* ======================================================================
 * Reviews
 * ==================================================================== */
const reviewBody = z.object({
  productId: objectId,
  rating: z.number().int().min(1).max(5),
  title: z.string().trim().max(120).optional(),
  body: z.string().trim().max(2000).optional(),
});

export const reviewsRouter = Router();

/** Public: published reviews for a product with a rating breakdown. */
reviewsRouter.get(
  '/product/:slug',
  validate({ params: z.object({ slug: z.string().max(100) }), query: paginationQuery.extend({ sort: z.enum(['newest', 'highest', 'lowest']).default('newest'), verified: z.enum(['true']).optional() }) }),
  async (req, res) => {
    const p = await Product.findOne({ slug: req.valid.params.slug, status: 'approved' }, { _id: 1, ratingAvg: 1, ratingCount: 1 }).lean();
    if (!p) throw ApiError.notFound('Product not found');
    const { page, limit, sort, verified } = req.valid.query;
    const filter: Record<string, unknown> = { product: p._id, status: 'published' };
    if (verified) filter.isVerified = true;
    const order: Record<string, 1 | -1> = sort === 'highest' ? { rating: -1, createdAt: -1 } : sort === 'lowest' ? { rating: 1, createdAt: -1 } : { createdAt: -1 };
    const [items, total, breakdown] = await Promise.all([
      Review.find(filter, { moderationNote: 0 }).sort(order).skip(skipFor(page, limit)).limit(limit).populate({ path: 'customer', select: 'name' }).lean(),
      Review.countDocuments(filter),
      Review.aggregate<{ _id: number; n: number }>([{ $match: { product: p._id, status: 'published' } }, { $group: { _id: '$rating', n: { $sum: 1 } } }]),
    ]);
    // Show first name + initial only.
    const safe = items.map((r) => {
      const name = (r.customer as unknown as { name?: string })?.name ?? 'Customer';
      const [first, last] = name.split(' ');
      return { ...r, customer: { name: last ? `${first} ${last[0]}.` : first } };
    });
    sendSuccess(res, { items: safe, summary: { average: p.ratingAvg, count: p.ratingCount, breakdown: Object.fromEntries([5, 4, 3, 2, 1].map((s) => [s, breakdown.find((b) => b._id === s)?.n ?? 0])) } }, 200, buildMeta(page, limit, total));
  },
);

reviewsRouter.get('/mine', authenticate, authorize('customer'), async (req, res) => {
  sendSuccess(res, await Review.find({ customer: req.user!.id }).sort({ createdAt: -1 }).populate({ path: 'product', select: 'name slug images' }).lean());
});

/** Can I review this product, and will it be verified? */
reviewsRouter.get('/eligibility/:productId', authenticate, authorize('customer'), validate({ params: z.object({ productId: objectId }) }), async (req, res) => {
  const [rental, existing] = await Promise.all([
    Rental.exists({ customer: req.user!.id, product: req.valid.params.productId, status: { $in: VERIFYING_STATUSES } }),
    Review.findOne({ customer: req.user!.id, product: req.valid.params.productId }, { _id: 1 }).lean(),
  ]);
  sendSuccess(res, { canReview: !existing, verified: Boolean(rental), existingReviewId: existing?._id ?? null });
});

reviewsRouter.post('/', authenticate, authorize('customer'), validate({ body: reviewBody }), async (req, res) => {
  const b = req.valid.body as z.infer<typeof reviewBody>;
  const product = await Product.findOne({ _id: b.productId, status: 'approved' }, { vendor: 1, name: 1 }).lean();
  if (!product) throw ApiError.notFound('Product not found');
  if (await Review.exists({ customer: req.user!.id, product: b.productId })) throw ApiError.conflict('You have already reviewed this product. Edit your review instead.');
  const rental = await Rental.findOne({ customer: req.user!.id, product: b.productId, status: { $in: VERIFYING_STATUSES } }, { _id: 1 }).sort({ createdAt: -1 }).lean();
  const review = await Review.create({
    product: b.productId,
    vendor: product.vendor,
    customer: req.user!.id,
    rental: rental?._id,
    isVerified: Boolean(rental),
    rating: b.rating,
    title: b.title,
    body: b.body,
    // Verified renters publish immediately; other reviews wait for moderation.
    status: rental ? 'published' : 'pending',
  });
  await refreshRatings(b.productId);
  const vu = await Vendor.findById(product.vendor, { user: 1 }).lean();
  if (vu && review.status === 'published') await notify({ user: vu.user, type: 'system', title: `New ${b.rating}★ review`, body: `On ${product.name}`, link: '/vendor/reviews' });
  sendCreated(res, review);
});

reviewsRouter.patch('/:id', authenticate, authorize('customer'), validate({ params: idParam, body: reviewBody.omit({ productId: true }).partial().strict() }), async (req, res) => {
  const r = await Review.findOne({ _id: req.valid.params.id, customer: req.user!.id });
  if (!r) throw ApiError.notFound('Review not found');
  if (r.status === 'hidden') throw ApiError.unprocessable('This review was hidden by moderation and cannot be edited');
  r.set(req.valid.body);
  if (!r.isVerified) r.status = 'pending'; // edits to unverified reviews are re-moderated
  await r.save();
  await refreshRatings(r.product);
  sendSuccess(res, r);
});

reviewsRouter.delete('/:id', authenticate, authorize('customer'), validate({ params: idParam }), async (req, res) => {
  const r = await Review.findOneAndDelete({ _id: req.valid.params.id, customer: req.user!.id });
  if (!r) throw ApiError.notFound('Review not found');
  await refreshRatings(r.product);
  sendSuccess(res, { deleted: true });
});

/* Vendor: reviews of my products */
export const vendorReviewsRouter = Router();
vendorReviewsRouter.get('/', authenticate, authorize('vendor'), requireVendor(), validate({ query: paginationQuery }), async (req, res) => {
  const { page, limit } = req.valid.query;
  const filter = { vendor: req.vendorId, status: 'published' as const };
  const [items, total] = await Promise.all([
    Review.find(filter, { moderationNote: 0 }).sort({ createdAt: -1 }).skip(skipFor(page, limit)).limit(limit).populate({ path: 'product', select: 'name' }).populate({ path: 'customer', select: 'name' }).lean(),
    Review.countDocuments(filter),
  ]);
  sendSuccess(res, items, 200, buildMeta(page, limit, total));
});

/* Admin moderation */
export const adminReviewsRouter = Router();
adminReviewsRouter.use(authenticate, authorize('admin'));
adminReviewsRouter.get('/', validate({ query: paginationQuery.extend({ status: z.enum(REVIEW_STATUSES).optional() }) }), async (req, res) => {
  const { page, limit, status } = req.valid.query;
  const filter: Record<string, unknown> = status ? { status } : {};
  const [items, total] = await Promise.all([
    Review.find(filter).sort({ status: 1, createdAt: -1 }).skip(skipFor(page, limit)).limit(limit).populate({ path: 'product', select: 'name slug' }).populate({ path: 'customer', select: 'name email' }).lean(),
    Review.countDocuments(filter),
  ]);
  sendSuccess(res, items, 200, buildMeta(page, limit, total));
});
for (const [action, status] of [['publish', 'published'], ['hide', 'hidden']] as const) {
  adminReviewsRouter.post(`/:id/${action}`, validate({ params: idParam, body: z.object({ note: z.string().trim().max(300).optional() }) }), async (req, res) => {
    const r = await Review.findById(req.valid.params.id);
    if (!r) throw ApiError.notFound('Review not found');
    const before = r.status;
    r.status = status;
    r.moderationNote = req.valid.body.note;
    await r.save();
    await refreshRatings(r.product);
    await audit({ actor: req.user, action: `review.${action}`, entityType: 'Review', entityId: r._id, before: { status: before }, after: { status }, note: req.valid.body.note });
    sendSuccess(res, r);
  });
}

/* ======================================================================
 * Wishlist (customer)
 * ==================================================================== */
export const wishlistRouter = Router();
wishlistRouter.use(authenticate, authorize('customer'));

wishlistRouter.get('/', validate({ query: paginationQuery }), async (req, res) => {
  const { page, limit } = req.valid.query;
  const [rows, total] = await Promise.all([
    Wishlist.find({ user: req.user!.id }).sort({ createdAt: -1 }).skip(skipFor(page, limit)).limit(limit).lean(),
    Wishlist.countDocuments({ user: req.user!.id }),
  ]);
  const products = await Product.find({ _id: { $in: rows.map((r) => r.product) } }, { name: 1, slug: 1, images: { $slice: 1 }, minMonthlyPaise: 1, depositPaise: 1, status: 1, ratingAvg: 1, ratingCount: 1, brand: 1 }).lean();
  const pm = new Map(products.map((p) => [String(p._id), p]));
  sendSuccess(
    res,
    rows.map((r) => {
      const p = pm.get(String(r.product));
      // Products that were archived/suspended stay in the list but are flagged.
      return { _id: r._id, addedAt: (r as { createdAt?: Date }).createdAt, product: p ?? null, available: p?.status === 'approved' };
    }),
    200,
    buildMeta(page, limit, total),
  );
});
wishlistRouter.get('/ids', async (req, res) => sendSuccess(res, (await Wishlist.find({ user: req.user!.id }, { product: 1 }).limit(500).lean()).map((w) => String(w.product))));
wishlistRouter.post('/', validate({ body: z.object({ productId: objectId }) }), async (req, res) => {
  if (!(await Product.exists({ _id: req.valid.body.productId, status: 'approved' }))) throw ApiError.notFound('Product not found');
  if ((await Wishlist.countDocuments({ user: req.user!.id })) >= 500) throw ApiError.unprocessable('Your wishlist is full');
  await Wishlist.updateOne({ user: req.user!.id, product: req.valid.body.productId }, { $setOnInsert: { user: req.user!.id, product: req.valid.body.productId } }, { upsert: true });
  sendCreated(res, { saved: true });
});
wishlistRouter.delete('/:productId', validate({ params: z.object({ productId: objectId }) }), async (req, res) => {
  await Wishlist.deleteOne({ user: req.user!.id, product: req.valid.params.productId });
  sendSuccess(res, { removed: true });
});

/* ======================================================================
 * Recommendations (rule-based)
 * ==================================================================== */
export const recommendationsRouter = Router();

/**
 * Scores approved products:
 *   +3 per wishlisted product in the same subcategory (+2 same category)
 *   +2 per recently viewed product in the same subcategory (+1 same category)
 *   + popularity (rentals, rating) as a tie-breaker.
 * Excludes what the customer already has in their wishlist or is renting.
 * Anonymous visitors get the most popular products.
 */
recommendationsRouter.get('/', optionalAuth, validate({ query: z.object({ limit: z.coerce.number().int().min(1).max(24).default(12), city: objectId.optional() }) }), async (req, res) => {
  const { limit, city } = req.valid.query;
  const approvedVendors = await Vendor.find({ status: 'approved' }).distinct('_id');
  const base: Record<string, unknown> = { status: 'approved', vendor: { $in: approvedVendors }, ...(city ? { cityIds: new Types.ObjectId(city) } : {}) };
  const CARD = { name: 1, slug: 1, images: { $slice: 1 }, minMonthlyPaise: 1, depositPaise: 1, ratingAvg: 1, ratingCount: 1, brand: 1, category: 1, subcategory: 1, rentalCount: 1 };

  if (req.user?.role !== 'customer') {
    const items = await Product.find(base, CARD).sort({ rentalCount: -1, ratingAvg: -1 }).limit(limit).lean();
    return void sendSuccess(res, { items, basis: 'popular' });
  }

  const since = new Date(Date.now() - 90 * 86_400_000);
  const [wish, views, renting] = await Promise.all([
    Wishlist.find({ user: req.user.id }, { product: 1 }).limit(100).lean(),
    BrowsingEvent.find({ user: req.user.id, createdAt: { $gte: since } }, { product: 1 }).sort({ createdAt: -1 }).limit(100).lean(),
    Rental.find({ customer: req.user.id, status: { $nin: ['completed', 'cancelled'] } }, { product: 1 }).lean(),
  ]);
  const signalIds = [...new Set([...wish, ...views].map((x) => String(x.product)))];
  const signals = await Product.find({ _id: { $in: signalIds } }, { category: 1, subcategory: 1 }).lean();
  const sm = new Map(signals.map((s) => [String(s._id), s]));
  const catScore = new Map<string, number>();
  const subScore = new Map<string, number>();
  const bump = (m: Map<string, number>, k: unknown, n: number) => k && m.set(String(k), (m.get(String(k)) ?? 0) + n);
  for (const w of wish) {
    const s = sm.get(String(w.product));
    bump(subScore, s?.subcategory, 3);
    bump(catScore, s?.category, 2);
  }
  for (const v of views) {
    const s = sm.get(String(v.product));
    bump(subScore, s?.subcategory, 2);
    bump(catScore, s?.category, 1);
  }
  const exclude = new Set([...wish.map((w) => String(w.product)), ...renting.map((r) => String(r.product))]);

  if (catScore.size === 0) {
    const items = await Product.find({ ...base, _id: { $nin: [...exclude].map((id) => new Types.ObjectId(id)) } }, CARD).sort({ rentalCount: -1, ratingAvg: -1 }).limit(limit).lean();
    return void sendSuccess(res, { items, basis: 'popular' });
  }
  const pool = await Product.find(
    { ...base, _id: { $nin: [...exclude].map((id) => new Types.ObjectId(id)) }, category: { $in: [...catScore.keys()].map((id) => new Types.ObjectId(id)) } },
    CARD,
  )
    .limit(300)
    .lean();
  const scored = pool
    .map((p) => ({ p, score: (subScore.get(String(p.subcategory)) ?? 0) + (catScore.get(String(p.category)) ?? 0) + Math.min(2, (p.rentalCount ?? 0) / 20) + (p.ratingAvg ?? 0) / 5 }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.p);
  if (scored.length < limit) {
    const fill = await Product.find({ ...base, _id: { $nin: [...exclude, ...scored.map((s) => String(s._id))].map((id) => new Types.ObjectId(id)) } }, CARD)
      .sort({ rentalCount: -1, ratingAvg: -1 })
      .limit(limit - scored.length)
      .lean();
    scored.push(...fill);
  }
  sendSuccess(res, { items: scored, basis: 'personal' });
});
