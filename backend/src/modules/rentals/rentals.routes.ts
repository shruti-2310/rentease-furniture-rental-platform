import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { authenticate, authorize, requireVendor } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { idParam, nonEmpty, objectId } from '../../validators/common';
import { uploadedImage } from '../../validators/images';
import { ApiError } from '../../utils/ApiError';
import { buildMeta, paginationQuery, skipFor } from '../../utils/pagination';
import { escapeRegex } from '../../utils/slug';
import { sendCreated, sendSuccess } from '../../utils/response';
import { Delivery, DamageClaim, Dispute, Pickup, DELIVERY_STATUSES, PICKUP_STATUSES, DAMAGE_CLAIM_STATUSES, DISPUTE_STATUSES } from '../operations/operations.models';
import { Payment, Refund, VendorSettlement, Commission } from '../payments/payment.models';
import { generateSettlements, markSettlementPaid } from '../payments/billing.service';
import { assignDelivery, rescheduleDelivery } from '../deliveries/deliveries.service';
import { RENTAL_STATUSES, Rental, RentalEvent, RentalExtension, ReturnRequest, EXTENSION_STATUSES, RETURN_STATUSES } from './rental.models';
import * as life from './lifecycle.service';

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const reasonBody = z.object({ reason: z.string().trim().min(3).max(500).optional() });
const listQuery = paginationQuery.extend({ status: z.enum(RENTAL_STATUSES).optional() });

/** Everything about one rental, for the timeline view. `scope` limits who may see it. */
async function rentalDetail(filter: Record<string, unknown>, opts: { hidePrivateNotes?: boolean } = {}) {
  const r = await Rental.findOne(filter)
    .populate({ path: 'product', select: 'name slug images brand extensionPolicy earlyReturnPolicy' })
    .populate({ path: 'vendor', select: 'businessName slug contactPhone' })
    .populate({ path: 'unit', select: 'serialNumber condition' })
    .lean();
  if (!r) throw ApiError.notFound('Rental not found');
  const [events, extensions, returns, delivery, pickup, claims, disputes, payments, refunds] = await Promise.all([
    RentalEvent.find({ rental: r._id }, opts.hidePrivateNotes ? { meta: 0 } : {}).sort({ createdAt: 1 }).lean(),
    RentalExtension.find({ rental: r._id }).sort({ createdAt: -1 }).lean(),
    ReturnRequest.find({ rental: r._id }).sort({ createdAt: -1 }).lean(),
    Delivery.findOne({ rental: r._id }, { history: 1, status: 1, scheduledDate: 1, slotLabel: 1, staff: 1, proofPhotos: 1, customerConfirmation: 1, failureReason: 1 }).populate({ path: 'staff', select: 'name phone' }).lean(),
    Pickup.findOne({ rental: r._id }).sort({ createdAt: -1 }).populate({ path: 'staff', select: 'name phone' }).lean(),
    DamageClaim.find({ rental: r._id }).lean(),
    Dispute.find({ rental: r._id }).lean(),
    Payment.find({ rental: r._id }, { gatewayRef: 0 }).sort({ dueDate: 1, createdAt: 1 }).lean(),
    Refund.find({ rental: r._id }).lean(),
  ]);
  return { ...r, timeline: events, extensions, returns, delivery, pickup, damageClaims: claims, disputes, payments, refunds };
}

/* ======================================================================
 * Customer: /rentals, /damage-claims
 * ==================================================================== */
export const customerRentalsRouter = Router();
customerRentalsRouter.use(authenticate, authorize('customer'));

customerRentalsRouter.get('/', validate({ query: listQuery }), async (req, res) => {
  const { page, limit, status } = req.valid.query as z.infer<typeof listQuery>;
  const filter: Record<string, unknown> = { customer: req.user!.id };
  if (status) filter.status = status;
  const [items, total] = await Promise.all([
    Rental.find(filter).sort({ createdAt: -1 }).skip(skipFor(page, limit)).limit(limit).populate({ path: 'product', select: 'name slug images' }).populate({ path: 'vendor', select: 'businessName' }).lean(),
    Rental.countDocuments(filter),
  ]);
  sendSuccess(res, items, 200, buildMeta(page, limit, total));
});
customerRentalsRouter.get('/:id', validate({ params: idParam }), async (req, res) => {
  sendSuccess(res, await rentalDetail({ _id: req.valid.params.id, customer: req.user!.id }, { hidePrivateNotes: true }));
});

const months = z.coerce.number().int().min(1).max(24);
customerRentalsRouter.get('/:id/extension-quote', validate({ params: idParam, query: z.object({ months }) }), async (req, res) => {
  sendSuccess(res, await life.extensionQuote(req.user!, req.valid.params.id, req.valid.query.months));
});
customerRentalsRouter.post('/:id/extensions', validate({ params: idParam, body: z.object({ months }) }), async (req, res) => {
  sendCreated(res, await life.requestExtension(req.user!, req.valid.params.id, req.valid.body.months));
});
customerRentalsRouter.delete('/:id/extensions', validate({ params: idParam }), async (req, res) => sendSuccess(res, await life.cancelExtension(req.user!, req.valid.params.id)));

customerRentalsRouter.get('/:id/return-quote', validate({ params: idParam, query: z.object({ date: dateOnly }) }), async (req, res) => {
  sendSuccess(res, await life.returnQuote(req.user!, req.valid.params.id, req.valid.query.date));
});
customerRentalsRouter.post('/:id/returns', validate({ params: idParam, body: z.object({ preferredPickupDate: dateOnly, reason: z.string().trim().max(500).optional() }) }), async (req, res) => {
  sendCreated(res, await life.requestReturn(req.user!, req.valid.params.id, req.valid.body.preferredPickupDate, req.valid.body.reason));
});
customerRentalsRouter.delete('/:id/returns', validate({ params: idParam }), async (req, res) => sendSuccess(res, await life.cancelReturn(req.user!, req.valid.params.id)));

export const customerClaimsRouter = Router();
customerClaimsRouter.use(authenticate, authorize('customer'));
customerClaimsRouter.post('/:id/accept', validate({ params: idParam }), async (req, res) => sendSuccess(res, await life.customerRespondToClaim(req.user!, req.valid.params.id, 'accept')));
customerClaimsRouter.post(
  '/:id/dispute',
  validate({ params: idParam, body: z.object({ subject: nonEmpty(200), description: z.string().trim().min(10).max(4000), evidence: z.array(uploadedImage).max(10).default([]) }) }),
  async (req, res) => sendCreated(res, await life.customerRespondToClaim(req.user!, req.valid.params.id, 'dispute', req.valid.body)),
);

/* ======================================================================
 * Vendor: rentals, deliveries, extensions, returns, pickups, claims, money
 * ==================================================================== */
export const vendorRentalsRouter = Router();
vendorRentalsRouter.use(authenticate, authorize('vendor'), requireVendor());

const vendorList = <T extends string>(statuses: readonly [T, ...T[]]) => paginationQuery.extend({ status: z.enum(statuses).optional() });

vendorRentalsRouter.get('/rentals', validate({ query: listQuery.extend({ search: z.string().trim().max(30).optional() }) }), async (req, res) => {
  const q = req.valid.query as z.infer<typeof listQuery> & { search?: string };
  const filter: Record<string, unknown> = { vendor: req.vendorId };
  if (q.status) filter.status = q.status;
  if (q.search) filter.rentalNumber = new RegExp(escapeRegex(q.search), 'i');
  const [items, total] = await Promise.all([
    Rental.find(filter).sort({ endDate: 1 }).skip(skipFor(q.page, q.limit)).limit(q.limit).populate({ path: 'product', select: 'name' }).populate({ path: 'customer', select: 'name phone' }).populate({ path: 'unit', select: 'serialNumber' }).lean(),
    Rental.countDocuments(filter),
  ]);
  sendSuccess(res, items, 200, buildMeta(q.page, q.limit, total));
});
vendorRentalsRouter.get('/rentals/:id', validate({ params: idParam }), async (req, res) => sendSuccess(res, await rentalDetail({ _id: req.valid.params.id, vendor: req.vendorId })));

vendorRentalsRouter.get('/deliveries', validate({ query: paginationQuery.extend({ status: z.enum([...DELIVERY_STATUSES, 'unassigned']).optional(), date: dateOnly.optional() }) }), async (req, res) => {
  const q = req.valid.query as { page: number; limit: number; status?: string; date?: string };
  const filter: Record<string, unknown> = { vendor: req.vendorId };
  if (q.status) filter.status = q.status === 'unassigned' ? null : q.status;
  if (q.date) filter.scheduledDate = new Date(`${q.date}T00:00:00.000Z`);
  const [items, total] = await Promise.all([
    Delivery.find(filter).sort({ scheduledDate: 1 }).skip(skipFor(q.page, q.limit)).limit(q.limit).populate({ path: 'staff', select: 'name phone' }).populate({ path: 'orderItem', select: 'productSnapshot' }).lean(),
    Delivery.countDocuments(filter),
  ]);
  sendSuccess(res, items, 200, buildMeta(q.page, q.limit, total));
});
vendorRentalsRouter.post('/deliveries/:id/assign', validate({ params: idParam, body: z.object({ staffUserId: objectId }) }), async (req, res) => {
  sendSuccess(res, await assignDelivery(req.user!, req.vendorId!, req.valid.params.id, req.valid.body.staffUserId));
});
vendorRentalsRouter.post('/deliveries/:id/reschedule', validate({ params: idParam, body: z.object({ date: dateOnly, slotId: objectId }) }), async (req, res) => {
  sendSuccess(res, await rescheduleDelivery(req.user!, req.vendorId!, req.valid.params.id, req.valid.body.date, req.valid.body.slotId));
});

vendorRentalsRouter.get('/extensions', validate({ query: vendorList(EXTENSION_STATUSES) }), async (req, res) => {
  const q = req.valid.query as { page: number; limit: number; status?: string };
  const filter: Record<string, unknown> = { vendor: req.vendorId, ...(q.status ? { status: q.status } : {}) };
  const [items, total] = await Promise.all([RentalExtension.find(filter).sort({ createdAt: -1 }).skip(skipFor(q.page, q.limit)).limit(q.limit).populate({ path: 'rental', select: 'rentalNumber endDate' }).lean(), RentalExtension.countDocuments(filter)]);
  sendSuccess(res, items, 200, buildMeta(q.page, q.limit, total));
});
vendorRentalsRouter.post('/extensions/:id/approve', validate({ params: idParam }), async (req, res) => sendSuccess(res, await life.decideExtension(req.user!, req.vendorId!, req.valid.params.id, true)));
vendorRentalsRouter.post('/extensions/:id/reject', validate({ params: idParam, body: reasonBody }), async (req, res) => sendSuccess(res, await life.decideExtension(req.user!, req.vendorId!, req.valid.params.id, false, req.valid.body.reason)));

vendorRentalsRouter.get('/returns', validate({ query: vendorList(RETURN_STATUSES) }), async (req, res) => {
  const q = req.valid.query as { page: number; limit: number; status?: string };
  const filter: Record<string, unknown> = { vendor: req.vendorId, ...(q.status ? { status: q.status } : {}) };
  const [items, total] = await Promise.all([ReturnRequest.find(filter).sort({ preferredPickupDate: 1 }).skip(skipFor(q.page, q.limit)).limit(q.limit).populate({ path: 'rental', select: 'rentalNumber endDate' }).lean(), ReturnRequest.countDocuments(filter)]);
  sendSuccess(res, items, 200, buildMeta(q.page, q.limit, total));
});
vendorRentalsRouter.post('/returns/:id/confirm', validate({ params: idParam }), async (req, res) => sendSuccess(res, await life.decideReturn(req.user!, req.vendorId!, req.valid.params.id, true)));
vendorRentalsRouter.post('/returns/:id/reject', validate({ params: idParam, body: reasonBody }), async (req, res) => sendSuccess(res, await life.decideReturn(req.user!, req.vendorId!, req.valid.params.id, false, req.valid.body.reason)));

vendorRentalsRouter.get('/pickups', validate({ query: vendorList(PICKUP_STATUSES) }), async (req, res) => {
  const q = req.valid.query as { page: number; limit: number; status?: string };
  const filter: Record<string, unknown> = { vendor: req.vendorId, ...(q.status ? { status: q.status } : {}) };
  const [items, total] = await Promise.all([Pickup.find(filter).sort({ scheduledDate: 1 }).skip(skipFor(q.page, q.limit)).limit(q.limit).populate({ path: 'staff', select: 'name phone' }).populate({ path: 'rental', select: 'rentalNumber' }).lean(), Pickup.countDocuments(filter)]);
  sendSuccess(res, items, 200, buildMeta(q.page, q.limit, total));
});
vendorRentalsRouter.post('/pickups/:id/schedule', validate({ params: idParam, body: z.object({ staffUserId: objectId, date: dateOnly.optional(), slotLabel: z.string().trim().max(40).optional() }) }), async (req, res) => {
  sendSuccess(res, await life.schedulePickup(req.user!, req.vendorId!, req.valid.params.id, req.valid.body.staffUserId, req.valid.body.date, req.valid.body.slotLabel));
});

export const inspectionBody = z
  .object({
    checklist: z.array(z.object({ item: nonEmpty(80), ok: z.boolean(), note: z.string().trim().max(300).optional() })).min(1).max(30),
    conditionGrade: z.enum(['excellent', 'good', 'fair', 'damaged']),
    damageFound: z.boolean(),
    notes: z.string().trim().max(2000).optional(),
    photos: z.array(uploadedImage).max(10).default([]),
    estimatedDamagePaise: z.number().int().min(1).max(10_000_000).optional(),
  })
  .refine((b) => b.damageFound === (b.conditionGrade === 'damaged'), { path: ['conditionGrade'], message: 'Use grade "damaged" exactly when damage is found' });

vendorRentalsRouter.post('/pickups/:id/inspection', validate({ params: idParam, body: inspectionBody }), async (req, res) => {
  sendSuccess(res, await life.recordInspection(req.user!, { vendorId: req.vendorId }, req.valid.params.id, req.valid.body));
});

vendorRentalsRouter.get('/damage-claims', validate({ query: vendorList(DAMAGE_CLAIM_STATUSES) }), async (req, res) => {
  const q = req.valid.query as { page: number; limit: number; status?: string };
  const filter: Record<string, unknown> = { vendor: req.vendorId, ...(q.status ? { status: q.status } : {}) };
  const [items, total] = await Promise.all([DamageClaim.find(filter).sort({ createdAt: -1 }).skip(skipFor(q.page, q.limit)).limit(q.limit).populate({ path: 'rental', select: 'rentalNumber' }).lean(), DamageClaim.countDocuments(filter)]);
  sendSuccess(res, items, 200, buildMeta(q.page, q.limit, total));
});

vendorRentalsRouter.get('/settlements', validate({ query: paginationQuery }), async (req, res) => {
  const { page, limit } = req.valid.query;
  const [items, total] = await Promise.all([VendorSettlement.find({ vendor: req.vendorId }).sort({ period: -1 }).skip(skipFor(page, limit)).limit(limit).lean(), VendorSettlement.countDocuments({ vendor: req.vendorId })]);
  sendSuccess(res, items, 200, buildMeta(page, limit, total));
});

/** Revenue for a month: gross, platform commission, net, settled vs pending. */
vendorRentalsRouter.get('/revenue', validate({ query: z.object({ period: z.string().regex(/^\d{4}-\d{2}$/).optional() }) }), async (req, res) => {
  const period = req.valid.query.period ?? new Date().toISOString().slice(0, 7);
  const [row] = await Commission.aggregate<{ gross: number; commission: number; net: number; settledNet: number }>([
    { $match: { vendor: new Types.ObjectId(String(req.vendorId)), period } },
    { $lookup: { from: 'vendorsettlements', localField: 'settlement', foreignField: '_id', as: 's' } },
    { $group: { _id: null, gross: { $sum: '$grossPaise' }, commission: { $sum: '$commissionPaise' }, net: { $sum: '$netVendorPaise' }, settledNet: { $sum: { $cond: [{ $eq: [{ $arrayElemAt: ['$s.status', 0] }, 'paid'] }, '$netVendorPaise', 0] } } } },
  ]);
  sendSuccess(res, { period, grossPaise: row?.gross ?? 0, commissionPaise: row?.commission ?? 0, netPaise: row?.net ?? 0, settledPaise: row?.settledNet ?? 0, pendingPaise: (row?.net ?? 0) - (row?.settledNet ?? 0) });
});

/* ======================================================================
 * Admin
 * ==================================================================== */
export const adminRentalsRouter = Router();
adminRentalsRouter.use(authenticate, authorize('admin'));

adminRentalsRouter.get('/rentals', validate({ query: listQuery.extend({ vendor: objectId.optional(), customer: objectId.optional(), city: objectId.optional(), search: z.string().trim().max(30).optional() }) }), async (req, res) => {
  const q = req.valid.query as z.infer<typeof listQuery> & { vendor?: string; customer?: string; city?: string; search?: string };
  const filter: Record<string, unknown> = {};
  for (const k of ['status', 'vendor', 'customer', 'city'] as const) if (q[k]) filter[k] = q[k];
  if (q.search) filter.rentalNumber = new RegExp(escapeRegex(q.search), 'i');
  const [items, total] = await Promise.all([
    Rental.find(filter).sort({ createdAt: -1 }).skip(skipFor(q.page, q.limit)).limit(q.limit).populate({ path: 'product', select: 'name' }).populate({ path: 'customer', select: 'name email' }).populate({ path: 'vendor', select: 'businessName' }).lean(),
    Rental.countDocuments(filter),
  ]);
  sendSuccess(res, items, 200, buildMeta(q.page, q.limit, total));
});
adminRentalsRouter.get('/rentals/:id', validate({ params: idParam }), async (req, res) => sendSuccess(res, await rentalDetail({ _id: req.valid.params.id })));

adminRentalsRouter.post('/extensions/:id/approve', validate({ params: idParam }), async (req, res) => sendSuccess(res, await life.decideExtension(req.user!, null, req.valid.params.id, true)));
adminRentalsRouter.post('/extensions/:id/reject', validate({ params: idParam, body: reasonBody }), async (req, res) => sendSuccess(res, await life.decideExtension(req.user!, null, req.valid.params.id, false, req.valid.body.reason)));

adminRentalsRouter.get('/damage-claims', validate({ query: vendorList(DAMAGE_CLAIM_STATUSES) }), async (req, res) => {
  const q = req.valid.query as { page: number; limit: number; status?: string };
  const filter: Record<string, unknown> = q.status ? { status: q.status } : {};
  const [items, total] = await Promise.all([DamageClaim.find(filter).sort({ createdAt: -1 }).skip(skipFor(q.page, q.limit)).limit(q.limit).populate({ path: 'rental', select: 'rentalNumber depositPaise' }).populate({ path: 'vendor', select: 'businessName' }).populate({ path: 'customer', select: 'name' }).lean(), DamageClaim.countDocuments(filter)]);
  sendSuccess(res, items, 200, buildMeta(q.page, q.limit, total));
});
adminRentalsRouter.get('/damage-claims/:id', validate({ params: idParam }), async (req, res) => {
  const c = await DamageClaim.findById(req.valid.params.id).populate({ path: 'pickup', select: 'inspection proofPhotos' }).lean();
  if (!c) throw ApiError.notFound('Damage claim not found');
  sendSuccess(res, { ...c, rental: await rentalDetail({ _id: c.rental }) });
});
adminRentalsRouter.post('/damage-claims/:id/decide', validate({ params: idParam, body: z.object({ approvedPaise: z.number().int().min(0), note: z.string().trim().min(3).max(1000) }) }), async (req, res) => {
  sendSuccess(res, await life.adminDecideClaim(req.user!, req.valid.params.id, req.valid.body.approvedPaise, req.valid.body.note));
});

adminRentalsRouter.get('/disputes', validate({ query: vendorList(DISPUTE_STATUSES) }), async (req, res) => {
  const q = req.valid.query as { page: number; limit: number; status?: string };
  const filter: Record<string, unknown> = q.status ? { status: q.status } : {};
  const [items, total] = await Promise.all([Dispute.find(filter).sort({ createdAt: -1 }).skip(skipFor(q.page, q.limit)).limit(q.limit).populate({ path: 'raisedBy', select: 'name role' }).lean(), Dispute.countDocuments(filter)]);
  sendSuccess(res, items, 200, buildMeta(q.page, q.limit, total));
});
adminRentalsRouter.get('/disputes/:id', validate({ params: idParam }), async (req, res) => {
  const d = await Dispute.findById(req.valid.params.id).populate({ path: 'damageClaim' }).lean();
  if (!d) throw ApiError.notFound('Dispute not found');
  sendSuccess(res, d);
});
adminRentalsRouter.post('/disputes/:id/resolve', validate({ params: idParam, body: z.object({ resolution: z.string().trim().min(5).max(2000), decidedPaise: z.number().int().min(0).optional() }) }), async (req, res) => {
  sendSuccess(res, await life.adminResolveDispute(req.user!, req.valid.params.id, req.valid.body.resolution, req.valid.body.decidedPaise));
});

adminRentalsRouter.get('/settlements', validate({ query: paginationQuery.extend({ period: z.string().regex(/^\d{4}-\d{2}$/).optional(), vendor: objectId.optional(), status: z.enum(['pending', 'processing', 'paid', 'on_hold']).optional() }) }), async (req, res) => {
  const q = req.valid.query as { page: number; limit: number; period?: string; vendor?: string; status?: string };
  const filter: Record<string, unknown> = {};
  for (const k of ['period', 'vendor', 'status'] as const) if (q[k]) filter[k] = q[k];
  const [items, total] = await Promise.all([VendorSettlement.find(filter).sort({ period: -1 }).skip(skipFor(q.page, q.limit)).limit(q.limit).populate({ path: 'vendor', select: 'businessName' }).lean(), VendorSettlement.countDocuments(filter)]);
  sendSuccess(res, items, 200, buildMeta(q.page, q.limit, total));
});
adminRentalsRouter.post('/settlements/generate', validate({ body: z.object({ period: z.string().regex(/^\d{4}-\d{2}$/, 'Use YYYY-MM') }) }), async (req, res) => {
  sendSuccess(res, await generateSettlements(req.user!, req.valid.body.period));
});
adminRentalsRouter.post('/settlements/:id/mark-paid', validate({ params: idParam, body: z.object({ reference: z.string().trim().min(3).max(100) }) }), async (req, res) => {
  sendSuccess(res, await markSettlementPaid(req.user!, req.valid.params.id, req.valid.body.reference));
});

adminRentalsRouter.get('/deliveries', validate({ query: paginationQuery.extend({ status: z.enum(DELIVERY_STATUSES).optional(), date: dateOnly.optional() }) }), async (req, res) => {
  const q = req.valid.query as { page: number; limit: number; status?: string; date?: string };
  const filter: Record<string, unknown> = {};
  if (q.status) filter.status = q.status;
  if (q.date) filter.scheduledDate = new Date(`${q.date}T00:00:00.000Z`);
  const [items, total] = await Promise.all([Delivery.find(filter).sort({ scheduledDate: -1 }).skip(skipFor(q.page, q.limit)).limit(q.limit).populate({ path: 'vendor', select: 'businessName' }).populate({ path: 'staff', select: 'name' }).lean(), Delivery.countDocuments(filter)]);
  sendSuccess(res, items, 200, buildMeta(q.page, q.limit, total));
});
adminRentalsRouter.get('/pickups', validate({ query: paginationQuery.extend({ status: z.enum(PICKUP_STATUSES).optional() }) }), async (req, res) => {
  const q = req.valid.query as { page: number; limit: number; status?: string };
  const filter: Record<string, unknown> = q.status ? { status: q.status } : {};
  const [items, total] = await Promise.all([Pickup.find(filter).sort({ scheduledDate: -1 }).skip(skipFor(q.page, q.limit)).limit(q.limit).populate({ path: 'vendor', select: 'businessName' }).populate({ path: 'staff', select: 'name' }).lean(), Pickup.countDocuments(filter)]);
  sendSuccess(res, items, 200, buildMeta(q.page, q.limit, total));
});
