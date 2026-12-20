import { Router } from 'express';
import mongoose, { Types } from 'mongoose';
import { z } from 'zod';
import { authenticate, authorize, requireVendor } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { idParam, objectId } from '../../validators/common';
import { ApiError } from '../../utils/ApiError';
import { buildMeta, paginationQuery, skipFor } from '../../utils/pagination';
import { sendCreated, sendSuccess } from '../../utils/response';
import { addDays, addMonths, parseDateOnly, todayIST } from '../../utils/dates';
import { audit } from '../platform/audit.service';
import { getSettings } from '../platform/settings.service';
import { Product, PRODUCT_CONDITIONS, TENURES } from '../catalog/catalog.models';
import { Vendor } from '../vendors/vendor.models';
import { InventoryUnit, Reservation, UNIT_STATUSES } from './inventory.models';
import { availabilityCalendar, blockingFilter, freeUnitIds, releaseReservation, reserveUnit } from './reservation.service';
import { quote } from '../pricing/pricing.service';

const dateOnly = z.string().refine((s) => {
  try {
    parseDateOnly(s);
    return true;
  } catch {
    return false;
  }
}, 'Use YYYY-MM-DD');

/* ======================================================================
 * Vendor: /vendor/inventory
 * ==================================================================== */
export const vendorInventoryRouter = Router();
vendorInventoryRouter.use(authenticate, authorize('vendor'), requireVendor());

async function ownProduct(vendorId: Types.ObjectId, productId: string) {
  const p = await Product.findOne({ _id: productId, vendor: vendorId }, { _id: 1, name: 1 }).lean();
  if (!p) throw ApiError.notFound('Product not found');
  return p;
}

const addUnitsBody = z
  .object({
    product: objectId,
    condition: z.enum(PRODUCT_CONDITIONS).default('new'),
    serialNumbers: z.array(z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{2,40}$/, 'Use letters, numbers and dashes')).max(200).optional(),
    /** Alternatively generate `count` serials as PREFIX-0001… */
    count: z.number().int().min(1).max(200).optional(),
    prefix: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,12}$/).optional(),
  })
  .refine((b) => (b.serialNumbers?.length ?? 0) > 0 || (b.count && b.prefix), { message: 'Give serialNumbers, or count + prefix' });

vendorInventoryRouter.post('/', validate({ body: addUnitsBody }), async (req, res) => {
  const body = req.valid.body as z.infer<typeof addUnitsBody>;
  await ownProduct(req.vendorId!, body.product);
  let serials = body.serialNumbers ?? [];
  if (serials.length === 0) {
    const existing = await InventoryUnit.countDocuments({ vendor: req.vendorId, serialNumber: new RegExp(`^${body.prefix}-\\d+$`) });
    serials = Array.from({ length: body.count! }, (_, i) => `${body.prefix}-${String(existing + i + 1).padStart(4, '0')}`);
  }
  if (new Set(serials).size !== serials.length) throw ApiError.badRequest('Validation failed', { serialNumbers: ['Serial numbers must be unique'] });
  const clash = await InventoryUnit.findOne({ vendor: req.vendorId, serialNumber: { $in: serials } }, { serialNumber: 1 }).lean();
  if (clash) throw ApiError.conflict(`Serial number ${clash.serialNumber} already exists`);
  const units = await InventoryUnit.insertMany(serials.map((serialNumber) => ({ product: body.product, vendor: req.vendorId, serialNumber, condition: body.condition, status: 'available' })));
  await audit({ actor: req.user, action: 'inventory.units_added', entityType: 'Product', entityId: new Types.ObjectId(body.product), after: { serials } });
  sendCreated(res, units);
});

const listQuery = paginationQuery.extend({ product: objectId.optional(), status: z.enum(UNIT_STATUSES).optional(), search: z.string().trim().max(40).optional() });

vendorInventoryRouter.get('/', validate({ query: listQuery }), async (req, res) => {
  const q = req.valid.query as z.infer<typeof listQuery>;
  const filter: Record<string, unknown> = { vendor: req.vendorId };
  if (q.product) filter.product = q.product;
  if (q.status) filter.status = q.status;
  if (q.search) filter.serialNumber = { $regex: q.search.replace(/[^A-Z0-9-]/gi, ''), $options: 'i' };
  const [items, total] = await Promise.all([
    InventoryUnit.find(filter).sort({ createdAt: -1 }).skip(skipFor(q.page, q.limit)).limit(q.limit).populate({ path: 'product', select: 'name slug' }).lean(),
    InventoryUnit.countDocuments(filter),
  ]);
  // Current and next booking per unit, so vendors can see what each unit is doing.
  const now = todayIST();
  const res2 = await Reservation.find({ unit: { $in: items.map((u) => u._id) }, ...blockingFilter(), end: { $gt: now } }, { unit: 1, kind: 1, start: 1, end: 1 })
    .sort({ start: 1 })
    .lean();
  sendSuccess(
    res,
    items.map((u) => ({ ...u, upcoming: res2.filter((r) => r.unit.equals(u._id)).slice(0, 3) })),
    200,
    buildMeta(q.page, q.limit, total),
  );
});

/**
 * Stock summary. "reserved" = available units already booked for a future period;
 * "available" = bookable units with no booking covering today.
 */
vendorInventoryRouter.get('/summary', validate({ query: z.object({ product: objectId.optional() }) }), async (req, res) => {
  const match: Record<string, unknown> = { vendor: req.vendorId };
  if (req.valid.query.product) match.product = new Types.ObjectId(req.valid.query.product);
  const byStatus = await InventoryUnit.aggregate<{ _id: string; n: number }>([{ $match: match }, { $group: { _id: '$status', n: { $sum: 1 } } }]);
  const counts = Object.fromEntries(byStatus.map((s) => [s._id, s.n])) as Record<string, number>;
  const availableUnits = await InventoryUnit.find({ ...match, status: 'available' }, { _id: 1 }).lean();
  const today = todayIST();
  const reservedIds = await Reservation.distinct('unit', { unit: { $in: availableUnits.map((u) => u._id) }, ...blockingFilter(), kind: { $in: ['hold', 'rental'] }, end: { $gt: today } });
  const blockedToday = await Reservation.distinct('unit', { unit: { $in: availableUnits.map((u) => u._id) }, ...blockingFilter(), start: { $lte: today }, end: { $gt: today } });
  const total = Object.entries(counts).filter(([k]) => k !== 'retired').reduce((a, [, n]) => a + n, 0);
  sendSuccess(res, {
    total,
    available: availableUnits.length - new Set([...reservedIds, ...blockedToday].map(String)).size,
    reserved: reservedIds.length,
    rented: counts.rented ?? 0,
    inspection: counts.inspection ?? 0,
    maintenance: counts.maintenance ?? 0,
    damaged: counts.damaged ?? 0,
    unavailable: counts.retired ?? 0,
  });
});

/** Manual physical status changes. reserved/rented/inspection are system-driven. */
const statusBody = z.object({ status: z.enum(['available', 'maintenance', 'damaged', 'retired']), notes: z.string().trim().max(500).optional(), condition: z.enum(PRODUCT_CONDITIONS).optional() });

vendorInventoryRouter.patch('/:id', validate({ params: idParam, body: statusBody }), async (req, res) => {
  const unit = await InventoryUnit.findOne({ _id: req.valid.params.id, vendor: req.vendorId });
  if (!unit) throw ApiError.notFound('Unit not found');
  const { status, notes, condition } = req.valid.body as z.infer<typeof statusBody>;
  if (['rented', 'inspection'].includes(unit.status) && status !== unit.status) {
    throw ApiError.unprocessable(`This unit is ${unit.status}. Complete the return and inspection workflow first.`);
  }
  if (status === 'retired') {
    const future = await Reservation.exists({ unit: unit._id, ...blockingFilter(), kind: { $in: ['hold', 'rental'] }, end: { $gt: todayIST() } });
    if (future) throw ApiError.conflict('This unit has upcoming bookings and cannot be retired');
  }
  const before = { status: unit.status, condition: unit.condition };
  unit.status = status;
  if (notes !== undefined) unit.notes = notes;
  if (condition) unit.condition = condition;
  await unit.save();
  await audit({ actor: req.user, action: 'inventory.unit_status_changed', entityType: 'InventoryUnit', entityId: unit._id, before, after: { status, condition }, note: notes });
  sendSuccess(res, unit);
});

/** Block a unit for maintenance or other reasons over a period. */
const blockBody = z.object({ start: dateOnly, end: dateOnly, kind: z.enum(['maintenance', 'blocked']).default('maintenance'), note: z.string().trim().max(300).optional() });

vendorInventoryRouter.post('/:id/blocks', validate({ params: idParam, body: blockBody }), async (req, res) => {
  const unit = await InventoryUnit.findOne({ _id: req.valid.params.id, vendor: req.vendorId }).lean();
  if (!unit) throw ApiError.notFound('Unit not found');
  const b = req.valid.body as z.infer<typeof blockBody>;
  const start = parseDateOnly(b.start);
  const end = parseDateOnly(b.end);
  if (end <= start) throw ApiError.badRequest('Validation failed', { end: ['End must be after start'] });
  const session = await mongoose.startSession();
  try {
    let created;
    await session.withTransaction(async () => {
      created = await reserveUnit({ productId: unit.product, unitId: unit._id, start, end, kind: b.kind, note: b.note }, session);
      await audit({ actor: req.user, action: 'inventory.unit_blocked', entityType: 'InventoryUnit', entityId: unit._id, after: { start: b.start, end: b.end, kind: b.kind } }, session);
    });
    sendCreated(res, created);
  } finally {
    await session.endSession();
  }
});

vendorInventoryRouter.delete('/:id/blocks/:blockId', validate({ params: idParam.extend({ blockId: objectId }) }), async (req, res) => {
  const unit = await InventoryUnit.findOne({ _id: req.valid.params.id, vendor: req.vendorId }, { _id: 1 }).lean();
  if (!unit) throw ApiError.notFound('Unit not found');
  const r = await Reservation.findOne({ _id: req.valid.params.blockId, unit: unit._id, kind: { $in: ['maintenance', 'blocked'] }, status: 'active' }).lean();
  if (!r) throw ApiError.notFound('Block not found');
  await releaseReservation(r._id);
  await audit({ actor: req.user, action: 'inventory.unit_unblocked', entityType: 'InventoryUnit', entityId: unit._id, before: { start: r.start, end: r.end } });
  sendSuccess(res, { released: true });
});

vendorInventoryRouter.delete('/:id', validate({ params: idParam }), async (req, res) => {
  const unit = await InventoryUnit.findOne({ _id: req.valid.params.id, vendor: req.vendorId });
  if (!unit) throw ApiError.notFound('Unit not found');
  if (await Reservation.exists({ unit: unit._id, kind: { $in: ['hold', 'rental'] } })) throw ApiError.conflict('This unit has booking history. Retire it instead.');
  await Reservation.deleteMany({ unit: unit._id });
  await unit.deleteOne();
  await audit({ actor: req.user, action: 'inventory.unit_deleted', entityType: 'InventoryUnit', entityId: unit._id, before: { serialNumber: unit.serialNumber } });
  sendSuccess(res, { deleted: true });
});

vendorInventoryRouter.get('/calendar/:id', validate({ params: idParam, query: z.object({ from: dateOnly.optional(), days: z.coerce.number().int().min(1).max(180).default(60) }) }), async (req, res) => {
  await ownProduct(req.vendorId!, req.valid.params.id);
  const from = req.valid.query.from ? parseDateOnly(req.valid.query.from) : todayIST();
  sendSuccess(res, await availabilityCalendar(req.valid.params.id, from, req.valid.query.days));
});

/* ======================================================================
 * Public: availability, calendar, price calculator
 * ==================================================================== */
export const publicAvailabilityRouter = Router();

async function publicProductBySlug(slug: string) {
  const p = await Product.findOne({ slug, status: 'approved' }, { _id: 1, vendor: 1 }).lean();
  if (!p || !(await Vendor.exists({ _id: p.vendor, status: 'approved' }))) throw ApiError.notFound('Product not found');
  return p;
}

const tenureQ = z.coerce.number().int().refine((t) => (TENURES as readonly number[]).includes(t), 'Invalid tenure');

/** Can I rent `quantity` units from `start` for `tenure` months? */
publicAvailabilityRouter.get(
  '/:slug/availability',
  validate({ params: z.object({ slug: z.string().max(100) }), query: z.object({ start: dateOnly.optional(), tenure: tenureQ, quantity: z.coerce.number().int().min(1).max(10).default(1) }) }),
  async (req, res) => {
    const p = await publicProductBySlug(req.valid.params.slug);
    const s = await getSettings();
    const earliest = addDays(todayIST(), s.minLeadDays ?? 1);
    const start = req.valid.query.start ? parseDateOnly(req.valid.query.start) : earliest;
    if (start < earliest) throw ApiError.badRequest('Validation failed', { start: [`Earliest delivery is ${earliest.toISOString().slice(0, 10)}`] });
    const end = addMonths(start, req.valid.query.tenure);
    const free = (await freeUnitIds(p._id, start, end)).length;
    sendSuccess(res, {
      start: start.toISOString().slice(0, 10),
      end: end.toISOString().slice(0, 10),
      requested: req.valid.query.quantity,
      freeUnits: free,
      available: free >= req.valid.query.quantity,
      earliestStart: earliest.toISOString().slice(0, 10),
    });
  },
);

publicAvailabilityRouter.get(
  '/:slug/calendar',
  validate({ params: z.object({ slug: z.string().max(100) }), query: z.object({ from: dateOnly.optional(), days: z.coerce.number().int().min(1).max(120).default(60) }) }),
  async (req, res) => {
    const p = await publicProductBySlug(req.valid.params.slug);
    const from = req.valid.query.from ? parseDateOnly(req.valid.query.from) : todayIST();
    // Only counts are exposed publicly; no customer or booking details.
    const days = await availabilityCalendar(p._id, from, req.valid.query.days);
    sendSuccess(res, days.map((d) => ({ date: d.date, available: d.available, total: d.total, status: d.total === 0 ? 'unavailable' : d.available === 0 ? (d.maintenance > 0 && d.booked === 0 ? 'maintenance' : 'reserved') : 'available' })));
  },
);

/** Rental cost calculator for the product page (and plan comparison). */
export const pricingRouter = Router();
const quoteBody = z.object({
  productId: objectId,
  tenureMonths: tenureQ.optional(),
  quantity: z.number().int().min(1).max(10).default(1),
  installation: z.boolean().default(false),
  cityId: objectId.optional(),
  areaId: objectId.optional(),
});

pricingRouter.post('/quote', validate({ body: quoteBody }), async (req, res) => {
  const b = req.valid.body as z.infer<typeof quoteBody>;
  const p = await Product.findOne({ _id: b.productId, status: 'approved' }, { tenures: 1 }).lean();
  if (!p) throw ApiError.notFound('Product not found');
  // Without a tenure, price every available plan so the UI can compare them.
  const tenures = b.tenureMonths ? [b.tenureMonths] : p.tenures;
  const quotes = await Promise.all(
    tenures.map(async (t) => {
      const q = await quote([{ productId: b.productId, tenureMonths: t, quantity: b.quantity, installation: b.installation }], { cityId: b.cityId, areaId: b.areaId });
      const l = q.lines[0];
      return {
        tenureMonths: t,
        monthlyRentPaise: l.monthlyRentPaise,
        totalRentPaise: l.contractValuePaise,
        depositPaise: l.depositPaise,
        deliveryPaise: l.deliveryPaise,
        installationPaise: l.installationPaise,
        taxPaise: l.taxPaise,
        taxBps: q.totals.taxBps,
        payableNowPaise: l.payableNowPaise,
        monthlyRecurringPaise: q.totals.monthlyRecurringPaise,
        estimatedTotalPaise: l.contractValuePaise + l.deliveryPaise + l.installationPaise + percentOfTotal(l, q.totals.taxBps) + l.depositPaise,
        errors: l.errors,
        warnings: l.warnings,
      };
    }),
  );
  sendSuccess(res, quotes);
});

/** GST on the whole contract (all months) plus one-time charges; used for the "estimated total" line. */
function percentOfTotal(l: { contractValuePaise: number; deliveryPaise: number; installationPaise: number }, taxBps: number) {
  return Math.floor(((l.contractValuePaise + l.deliveryPaise + l.installationPaise) * taxBps + 5000) / 10000);
}
