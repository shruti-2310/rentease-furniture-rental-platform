import { Router, type Response } from 'express';
import { z } from 'zod';
import { authenticate, authorize, requireVendor } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { idParam, objectId } from '../../validators/common';
import { ApiError } from '../../utils/ApiError';
import { buildMeta, paginationQuery, skipFor } from '../../utils/pagination';
import { escapeRegex } from '../../utils/slug';
import { addDays, parseDateOnly, todayIST } from '../../utils/dates';
import { sendSuccess } from '../../utils/response';
import { audit } from '../platform/audit.service';
import { getSettings, updateSettings } from '../platform/settings.service';
import { AuditLog } from '../platform/platform.models';
import { notify } from '../notifications/notification.service';
import { Session, User, Address, USER_STATUSES } from '../users/user.models';
import { InventoryUnit, UNIT_STATUSES } from '../inventory/inventory.models';
import { Order } from '../commerce/commerce.models';
import { Rental } from '../rentals/rental.models';
import { Commission, Payment, Refund, PAYMENT_PURPOSES } from '../payments/payment.models';
import { PAYMENT_STATUSES } from '../commerce/commerce.models';
import { MaintenanceTicket } from '../operations/operations.models';
import { adminDashboard, customerDashboard, deliveryDashboard, vendorDashboard } from './dashboards.service';
import { REPORT_TYPES, VENDOR_REPORTS, buildReport, toCsv, type ReportType } from './reports.service';

/* ---------- Role dashboards ---------- */
export const adminDashboardRouter = Router();
adminDashboardRouter.get('/', authenticate, authorize('admin'), async (_req, res) => sendSuccess(res, await adminDashboard()));

export const vendorDashboardRouter = Router();
vendorDashboardRouter.get('/', authenticate, authorize('vendor'), requireVendor({ approvedOnly: false }), async (req, res) => sendSuccess(res, await vendorDashboard(req.vendorId!)));

export const deliveryDashboardRouter = Router();
deliveryDashboardRouter.get('/', authenticate, authorize('delivery'), async (req, res) => sendSuccess(res, await deliveryDashboard(req.user!.id)));

export const customerDashboardRouter = Router();
customerDashboardRouter.get('/', authenticate, authorize('customer'), async (req, res) => sendSuccess(res, await customerDashboard(req.user!.id)));

/* ---------- Reports (JSON or CSV) ---------- */
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const reportQuery = z.object({ from: dateOnly.optional(), to: dateOnly.optional(), format: z.enum(['json', 'csv']).default('json') });

function reportRange(q: z.infer<typeof reportQuery>) {
  const to = q.to ? addDays(parseDateOnly(q.to), 1) : addDays(todayIST(), 1); // inclusive end date
  const from = q.from ? parseDateOnly(q.from) : addDays(to, -90);
  if (from >= to) throw ApiError.badRequest('Validation failed', { from: ['Start must be before end'] });
  if (to.getTime() - from.getTime() > 3 * 366 * 86_400_000) throw ApiError.badRequest('Validation failed', { from: ['Range is limited to 3 years'] });
  return { from, to };
}

async function sendReport(res: Response, type: ReportType, q: z.infer<typeof reportQuery>, vendorId?: import('mongoose').Types.ObjectId) {
  const range = reportRange(q);
  const report = await buildReport(type, { ...range, vendorId });
  if (q.format === 'csv') {
    const file = `rentease-${type}-${q.from ?? range.from.toISOString().slice(0, 10)}-to-${q.to ?? 'today'}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${file}"`);
    return void res.send(toCsv(report));
  }
  sendSuccess(res, { ...report, range: { from: range.from.toISOString().slice(0, 10), to: addDays(range.to, -1).toISOString().slice(0, 10) } });
}

export const adminReportsRouter = Router();
adminReportsRouter.get('/:type', authenticate, authorize('admin'), validate({ params: z.object({ type: z.enum(REPORT_TYPES) }), query: reportQuery }), async (req, res) => {
  await sendReport(res, req.valid.params.type, req.valid.query);
});

export const vendorReportsRouter = Router();
vendorReportsRouter.get('/:type', authenticate, authorize('vendor'), requireVendor(), validate({ params: z.object({ type: z.enum(VENDOR_REPORTS as [ReportType, ...ReportType[]]) }), query: reportQuery }), async (req, res) => {
  await sendReport(res, req.valid.params.type, req.valid.query, req.vendorId);
});

/* ---------- Admin: customers, audit logs, settings, finance lists, inventory ---------- */
export const adminToolsRouter = Router();
adminToolsRouter.use(authenticate, authorize('admin'));

adminToolsRouter.get('/customers', validate({ query: paginationQuery.extend({ search: z.string().trim().max(80).optional(), status: z.enum(USER_STATUSES).optional() }) }), async (req, res) => {
  const q = req.valid.query as { page: number; limit: number; search?: string; status?: string };
  const filter: Record<string, unknown> = { role: 'customer' };
  if (q.status) filter.status = q.status;
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i');
    filter.$or = [{ name: rx }, { email: rx }, { phone: rx }];
  }
  const [items, total] = await Promise.all([User.find(filter).sort({ createdAt: -1 }).skip(skipFor(q.page, q.limit)).limit(q.limit).lean(), User.countDocuments(filter)]);
  const counts = await Rental.aggregate<{ _id: unknown; active: number; total: number }>([
    { $match: { customer: { $in: items.map((u) => u._id) } } },
    { $group: { _id: '$customer', total: { $sum: 1 }, active: { $sum: { $cond: [{ $in: ['$status', ['active', 'extension_requested', 'return_requested', 'pickup_scheduled']] }, 1, 0] } } } },
  ]);
  sendSuccess(
    res,
    items.map((u) => {
      const c = counts.find((x) => String(x._id) === String(u._id));
      return { _id: u._id, name: u.name, email: u.email, phone: u.phone ?? null, status: u.status, createdAt: u.createdAt, lastLoginAt: u.lastLoginAt ?? null, rentals: c?.total ?? 0, activeRentals: c?.active ?? 0 };
    }),
    200,
    buildMeta(q.page, q.limit, total),
  );
});

adminToolsRouter.get('/customers/:id', validate({ params: idParam }), async (req, res) => {
  const u = await User.findOne({ _id: req.valid.params.id, role: 'customer' }).lean();
  if (!u) throw ApiError.notFound('Customer not found');
  const [addresses, rentals, orders, payments, tickets] = await Promise.all([
    Address.find({ user: u._id }).populate({ path: 'city', select: 'name' }).lean(),
    Rental.find({ customer: u._id }, { rentalNumber: 1, status: 1, startDate: 1, endDate: 1, monthlyRentPaise: 1, product: 1 }).sort({ createdAt: -1 }).limit(50).populate({ path: 'product', select: 'name' }).lean(),
    Order.find({ customer: u._id }, { orderNumber: 1, status: 1, paymentStatus: 1, 'pricing.payableNowPaise': 1, createdAt: 1 }).sort({ createdAt: -1 }).limit(50).lean(),
    Payment.find({ customer: u._id }, { gatewayRef: 0 }).sort({ createdAt: -1 }).limit(50).lean(),
    MaintenanceTicket.find({ customer: u._id }, { ticketNumber: 1, status: 1, category: 1, createdAt: 1 }).sort({ createdAt: -1 }).limit(20).lean(),
  ]);
  const { toPublicUser } = await import('../users/user.models');
  sendSuccess(res, { user: { ...toPublicUser(u), lastLoginAt: u.lastLoginAt ?? null }, addresses, rentals, orders, payments, tickets });
});

for (const [action, status] of [['suspend', 'suspended'], ['activate', 'active']] as const) {
  adminToolsRouter.post(`/users/:id/${action}`, validate({ params: idParam, body: z.object({ reason: z.string().trim().min(3).max(300).optional() }) }), async (req, res) => {
    if (req.valid.params.id === req.user!.id) throw ApiError.unprocessable('You cannot change your own account status');
    if (action === 'suspend' && !req.valid.body.reason) throw ApiError.badRequest('Validation failed', { reason: ['A reason is required'] });
    const u = await User.findById(req.valid.params.id);
    if (!u) throw ApiError.notFound('User not found');
    if (u.role === 'admin') throw ApiError.forbidden('Admin accounts cannot be suspended here');
    const before = u.status;
    u.status = status;
    await u.save();
    // Suspending signs the user out everywhere immediately.
    if (status === 'suspended') await Session.updateMany({ user: u._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
    await audit({ actor: req.user, action: `user.${action}`, entityType: 'User', entityId: u._id, before: { status: before }, after: { status }, note: req.valid.body.reason });
    if (status === 'active' && before === 'suspended') await notify({ user: u._id, type: 'system', title: 'Your account is active again', body: 'You can sign in and use RentEase as usual.', email: true });
    sendSuccess(res, { _id: u._id, status: u.status });
  });
}

adminToolsRouter.get(
  '/audit-logs',
  validate({ query: paginationQuery.extend({ entityType: z.string().max(40).optional(), entityId: objectId.optional(), action: z.string().max(60).optional(), actor: objectId.optional(), from: dateOnly.optional(), to: dateOnly.optional() }) }),
  async (req, res) => {
    const q = req.valid.query as { page: number; limit: number; entityType?: string; entityId?: string; action?: string; actor?: string; from?: string; to?: string };
    const filter: Record<string, unknown> = {};
    if (q.entityType) filter.entityType = q.entityType;
    if (q.entityId) filter.entityId = q.entityId;
    if (q.actor) filter.actor = q.actor;
    if (q.action) filter.action = new RegExp(`^${escapeRegex(q.action)}`);
    if (q.from || q.to) filter.createdAt = { ...(q.from ? { $gte: parseDateOnly(q.from) } : {}), ...(q.to ? { $lt: addDays(parseDateOnly(q.to), 1) } : {}) };
    const [items, total] = await Promise.all([AuditLog.find(filter).sort({ createdAt: -1 }).skip(skipFor(q.page, q.limit)).limit(q.limit).populate({ path: 'actor', select: 'name email role' }).lean(), AuditLog.countDocuments(filter)]);
    sendSuccess(res, items, 200, buildMeta(q.page, q.limit, total));
  },
);

adminToolsRouter.get('/settings', async (_req, res) => sendSuccess(res, await getSettings()));
const settingsBody = z
  .object({
    taxBps: z.number().int().min(0).max(5000),
    defaultCommissionBps: z.number().int().min(0).max(5000),
    holdMinutes: z.number().int().min(5).max(120),
    turnaroundDays: z.number().int().min(0).max(14),
    minLeadDays: z.number().int().min(0).max(14),
    maxAdvanceDays: z.number().int().min(1).max(90),
    lateFee: z.object({ perDayBps: z.number().int().min(0).max(5000), graceDays: z.number().int().min(0).max(30) }).partial(),
    cancellationPolicy: z.object({ freeBeforeHours: z.number().int().min(0).max(168), feeBps: z.number().int().min(0).max(10000) }).partial(),
    referral: z.object({ referrerRewardPaise: z.number().int().min(0).max(1_000_000), refereeDiscountPaise: z.number().int().min(0).max(1_000_000) }).partial(),
    supportEmail: z.string().email(),
    supportPhone: z.string().trim().max(20),
  })
  .partial()
  .strict();
adminToolsRouter.patch('/settings', validate({ body: settingsBody }), async (req, res) => {
  const before = await getSettings();
  // Nested objects are set field by field so a partial update keeps the other values.
  const patch: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(req.valid.body)) {
    if (v && typeof v === 'object') for (const [sk, sv] of Object.entries(v)) patch[`${k}.${sk}`] = sv;
    else patch[k] = v;
  }
  const after = await updateSettings(patch);
  await audit({ actor: req.user, action: 'settings.updated', entityType: 'PlatformSetting', entityId: (after as unknown as { _id: import('mongoose').Types.ObjectId })._id, before, after: req.valid.body });
  sendSuccess(res, after);
});

adminToolsRouter.get('/payments', validate({ query: paginationQuery.extend({ status: z.enum(PAYMENT_STATUSES).optional(), purpose: z.enum(PAYMENT_PURPOSES).optional(), search: z.string().trim().max(40).optional() }) }), async (req, res) => {
  const q = req.valid.query as { page: number; limit: number; status?: string; purpose?: string; search?: string };
  const filter: Record<string, unknown> = {};
  if (q.status) filter.status = q.status;
  if (q.purpose) filter.purpose = q.purpose;
  if (q.search) filter.paymentNumber = new RegExp(escapeRegex(q.search), 'i');
  const [items, total] = await Promise.all([
    Payment.find(filter, { gatewayRef: 0 }).sort({ createdAt: -1 }).skip(skipFor(q.page, q.limit)).limit(q.limit).populate({ path: 'customer', select: 'name email' }).populate({ path: 'order', select: 'orderNumber' }).populate({ path: 'rental', select: 'rentalNumber' }).lean(),
    Payment.countDocuments(filter),
  ]);
  sendSuccess(res, items, 200, buildMeta(q.page, q.limit, total));
});

adminToolsRouter.get('/refunds', validate({ query: paginationQuery.extend({ kind: z.enum(['deposit', 'cancellation', 'other']).optional() }) }), async (req, res) => {
  const q = req.valid.query as { page: number; limit: number; kind?: string };
  const filter: Record<string, unknown> = q.kind ? { kind: q.kind } : {};
  const [items, total] = await Promise.all([
    Refund.find(filter).sort({ createdAt: -1 }).skip(skipFor(q.page, q.limit)).limit(q.limit).populate({ path: 'customer', select: 'name' }).populate({ path: 'order', select: 'orderNumber' }).populate({ path: 'rental', select: 'rentalNumber' }).lean(),
    Refund.countDocuments(filter),
  ]);
  sendSuccess(res, items, 200, buildMeta(q.page, q.limit, total));
});

adminToolsRouter.get('/commissions', validate({ query: paginationQuery.extend({ period: z.string().regex(/^\d{4}-\d{2}$/).optional(), vendor: objectId.optional() }) }), async (req, res) => {
  const q = req.valid.query as { page: number; limit: number; period?: string; vendor?: string };
  const filter: Record<string, unknown> = {};
  if (q.period) filter.period = q.period;
  if (q.vendor) filter.vendor = q.vendor;
  const [items, total, sums] = await Promise.all([
    Commission.find(filter).sort({ createdAt: -1 }).skip(skipFor(q.page, q.limit)).limit(q.limit).populate({ path: 'vendor', select: 'businessName' }).populate({ path: 'orderItem', select: 'productSnapshot.name' }).lean(),
    Commission.countDocuments(filter),
    Commission.aggregate<{ gross: number; commission: number; net: number }>([{ $match: q.vendor ? { ...filter, vendor: new (await import('mongoose')).Types.ObjectId(q.vendor) } : filter }, { $group: { _id: null, gross: { $sum: '$grossPaise' }, commission: { $sum: '$commissionPaise' }, net: { $sum: '$netVendorPaise' } } }]),
  ]);
  sendSuccess(res, { items, totals: { grossPaise: sums[0]?.gross ?? 0, commissionPaise: sums[0]?.commission ?? 0, netPaise: sums[0]?.net ?? 0 } }, 200, buildMeta(q.page, q.limit, total));
});

adminToolsRouter.get('/inventory', validate({ query: paginationQuery.extend({ status: z.enum(UNIT_STATUSES).optional(), vendor: objectId.optional(), product: objectId.optional(), search: z.string().trim().max(40).optional() }) }), async (req, res) => {
  const q = req.valid.query as { page: number; limit: number; status?: string; vendor?: string; product?: string; search?: string };
  const filter: Record<string, unknown> = {};
  for (const k of ['status', 'vendor', 'product'] as const) if (q[k]) filter[k] = q[k];
  if (q.search) filter.serialNumber = new RegExp(escapeRegex(q.search), 'i');
  const [items, total] = await Promise.all([
    InventoryUnit.find(filter).sort({ updatedAt: -1 }).skip(skipFor(q.page, q.limit)).limit(q.limit).populate({ path: 'product', select: 'name' }).populate({ path: 'vendor', select: 'businessName' }).lean(),
    InventoryUnit.countDocuments(filter),
  ]);
  sendSuccess(res, items, 200, buildMeta(q.page, q.limit, total));
});
