import { Router } from 'express';
import { z } from 'zod';
import type { Types } from 'mongoose';
import { authenticate, authorize, requireVendor } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { idParam, objectId } from '../../validators/common';
import { ApiError } from '../../utils/ApiError';
import { buildMeta, paginationQuery, skipFor } from '../../utils/pagination';
import { sendCreated, sendSuccess } from '../../utils/response';
import { audit } from '../platform/audit.service';
import { Coupon, CouponRedemption } from '../commerce/commerce.models';
import { couponView } from './coupons.service';

const couponFields = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{3,24}$/, '3–24 letters, numbers or dashes'),
  description: z.string().trim().max(200).default(''),
  type: z.enum(['fixed', 'percent']),
  valuePaise: z.number().int().min(0).max(10_000_000).default(0),
  valueBps: z.number().int().min(0).max(10000).default(0),
  maxDiscountPaise: z.number().int().min(0).nullable().default(null),
  minOrderPaise: z.number().int().min(0).default(0),
  usageLimit: z.number().int().min(1).nullable().default(null),
  perUserLimit: z.number().int().min(1).max(100).default(1),
  validFrom: z.coerce.date(),
  validTo: z.coerce.date(),
  allowedUsers: z.array(objectId).max(500).default([]),
  isActive: z.boolean().default(true),
});

const createBody = couponFields
  .refine((c) => c.validTo > c.validFrom, { path: ['validTo'], message: 'End must be after start' })
  .refine((c) => (c.type === 'fixed' ? c.valuePaise > 0 : c.valueBps > 0), { path: ['valuePaise'], message: 'Set a discount value' });

const updateBody = couponFields.omit({ code: true }).partial().strict();
const listQuery = paginationQuery.extend({ active: z.enum(['true', 'false']).optional(), search: z.string().trim().max(30).optional() });

/**
 * One router factory for admin (platform-wide or any vendor) and vendor (own coupons only).
 * Vendors can never create platform-wide or other vendors' coupons.
 */
function couponAdminRouter(scope: 'admin' | 'vendor') {
  const r = Router();
  if (scope === 'admin') r.use(authenticate, authorize('admin'));
  else r.use(authenticate, authorize('vendor'), requireVendor());

  const ownFilter = (vendorId?: Types.ObjectId) => (scope === 'vendor' ? { vendor: vendorId } : {});

  r.get('/', validate({ query: listQuery }), async (req, res) => {
    const q = req.valid.query as z.infer<typeof listQuery>;
    const filter: Record<string, unknown> = { ...ownFilter(req.vendorId), source: 'promo' };
    if (q.active) filter.isActive = q.active === 'true';
    if (q.search) filter.code = { $regex: `^${q.search.replace(/[^A-Z0-9-]/gi, '')}`, $options: 'i' };
    const [items, total] = await Promise.all([
      Coupon.find(filter).sort({ createdAt: -1 }).skip(skipFor(q.page, q.limit)).limit(q.limit).populate({ path: 'vendor', select: 'businessName' }).lean(),
      Coupon.countDocuments(filter),
    ]);
    sendSuccess(res, items, 200, buildMeta(q.page, q.limit, total));
  });

  r.post('/', validate({ body: scope === 'admin' ? createBody.and(z.object({ vendor: objectId.nullable().default(null) })) : createBody }), async (req, res) => {
    const body = req.valid.body as z.infer<typeof createBody> & { vendor?: string | null };
    if (await Coupon.exists({ code: body.code })) throw ApiError.conflict('This coupon code already exists');
    // body is Zod-validated; nullable limits (null = unlimited) don't fit Mongoose's inferred types.
    const c = await Coupon.create({ ...(body as Record<string, unknown>), vendor: (scope === 'vendor' ? req.vendorId : body.vendor) ?? undefined, createdBy: req.user!.id, source: 'promo' });
    await audit({ actor: req.user, action: 'coupon.created', entityType: 'Coupon', entityId: c._id, after: body });
    sendCreated(res, c);
  });

  r.patch('/:id', validate({ params: idParam, body: updateBody }), async (req, res) => {
    const c = await Coupon.findOne({ _id: req.valid.params.id, ...ownFilter(req.vendorId) });
    if (!c) throw ApiError.notFound('Coupon not found');
    const before = c.toObject();
    c.set(req.valid.body);
    if (c.validTo <= c.validFrom) throw ApiError.badRequest('Validation failed', { validTo: ['End must be after start'] });
    await c.save();
    await audit({ actor: req.user, action: 'coupon.updated', entityType: 'Coupon', entityId: c._id, before, after: req.valid.body });
    sendSuccess(res, c);
  });

  r.get('/:id/redemptions', validate({ params: idParam }), async (req, res) => {
    const c = await Coupon.findOne({ _id: req.valid.params.id, ...ownFilter(req.vendorId) }, { _id: 1 }).lean();
    if (!c) throw ApiError.notFound('Coupon not found');
    const items = await CouponRedemption.find({ coupon: c._id })
      .sort({ createdAt: -1 })
      .limit(200)
      .populate({ path: 'order', select: 'orderNumber createdAt' })
      .populate({ path: 'user', select: 'name' })
      .lean();
    sendSuccess(res, items);
  });

  return r;
}

export const adminCouponsRouter = couponAdminRouter('admin');
export const vendorCouponsRouter = couponAdminRouter('vendor');

/** Customer: coupons available to me (my personal ones + public active promos). */
export const myCouponsRouter = Router();
myCouponsRouter.get('/', authenticate, authorize('customer'), async (req, res) => {
  const now = new Date();
  const list = await Coupon.find({
    isActive: true,
    validFrom: { $lte: now },
    validTo: { $gte: now },
    $or: [{ allowedUsers: req.user!.id }, { allowedUsers: { $size: 0 }, vendor: null, source: 'promo' }],
  })
    .sort({ validTo: 1 })
    .limit(50)
    .lean();
  const used = new Set((await CouponRedemption.find({ user: req.user!.id }, { coupon: 1 }).lean()).map((r) => String(r.coupon)));
  sendSuccess(res, list.filter((c) => c.allowedUsers.length === 0 || !used.has(String(c._id))).map(couponView));
});
