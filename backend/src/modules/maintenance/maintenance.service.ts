import { Types } from 'mongoose';
import type { AuthUser } from '../../middleware/auth';
import { ApiError } from '../../utils/ApiError';
import { addDays, parseDateOnly, todayIST } from '../../utils/dates';
import { buildMeta, skipFor } from '../../utils/pagination';
import { withTxn } from '../../utils/txn';
import { audit } from '../platform/audit.service';
import { formatNumber, nextSequence } from '../platform/platform.models';
import { notify } from '../notifications/notification.service';
import { Vendor } from '../vendors/vendor.models';
import { Rental } from '../rentals/rental.models';
import { logRentalEvent } from '../rentals/timeline';
import { MaintenanceTicket, TICKET_CATEGORIES, type TicketStatus } from '../operations/operations.models';

type TicketCategory = (typeof TICKET_CATEGORIES)[number];
import { assertAssignableStaff } from '../staff/staff.routes';

/** Rentals that are in the customer's home and can get service. */
const SERVICEABLE = ['active', 'extension_requested', 'return_requested', 'pickup_scheduled'];

/**
 * Ticket workflow:
 *   open → assigned → in_progress ⇄ waiting_for_customer → resolved → closed
 *   open/assigned → rejected (reason required)
 */
const TRANSITIONS: Record<TicketStatus, TicketStatus[]> = {
  open: ['assigned', 'in_progress', 'rejected'],
  assigned: ['in_progress', 'rejected', 'assigned'],
  in_progress: ['waiting_for_customer', 'resolved'],
  waiting_for_customer: ['in_progress', 'resolved'],
  resolved: ['closed', 'in_progress'],
  closed: [],
  rejected: [],
};

type Img = { url: string; publicId?: string; alt?: string };
type Scope = { customerId?: string; vendorId?: Types.ObjectId; assigneeId?: string; admin?: boolean };

function scopeFilter(s: Scope): Record<string, unknown> {
  if (s.admin) return {};
  if (s.customerId) return { customer: s.customerId };
  if (s.vendorId) return { vendor: s.vendorId };
  if (s.assigneeId) return { assignee: s.assigneeId };
  throw ApiError.forbidden();
}

async function vendorUser(vendorId: Types.ObjectId) {
  return (await Vendor.findById(vendorId, { user: 1 }).lean())?.user;
}

export async function createTicket(user: AuthUser, input: { rentalId: string; category: TicketCategory; description: string; photos: Img[]; preferredDate?: string }) {
  const preferred = input.preferredDate ? parseDateOnly(input.preferredDate) : undefined;
  if (preferred && (preferred < todayIST() || preferred > addDays(todayIST(), 30))) throw ApiError.badRequest('Validation failed', { preferredDate: ['Choose a date within the next 30 days'] });
  return withTxn(async (session) => {
    const r = await Rental.findOne({ _id: input.rentalId, customer: user.id }).session(session).lean();
    if (!r) throw ApiError.notFound('Rental not found');
    if (!SERVICEABLE.includes(r.status)) throw ApiError.unprocessable('Maintenance can be requested only for rentals currently with you');
    const open = await MaintenanceTicket.countDocuments({ rental: r._id, status: { $in: ['open', 'assigned', 'in_progress', 'waiting_for_customer'] } }).session(session);
    if (open >= 3) throw ApiError.unprocessable('This rental already has 3 open tickets');
    const [t] = await MaintenanceTicket.create(
      [
        {
          ticketNumber: formatNumber('MT', await nextSequence('maintenance', session)),
          rental: r._id,
          customer: r.customer,
          vendor: r.vendor,
          product: r.product,
          unit: r.unit,
          category: input.category,
          description: input.description,
          photos: input.photos,
          preferredDate: preferred,
          status: 'open',
          responses: [{ by: new Types.ObjectId(user.id), role: 'customer', message: input.description }],
        },
      ],
      { session },
    );
    await logRentalEvent(r._id, 'maintenance_requested', r.status, r.status, user, session, `${t.ticketNumber}: ${input.category}`);
    await audit({ actor: user, action: 'maintenance.created', entityType: 'MaintenanceTicket', entityId: t._id, after: { category: input.category } }, session);
    const vu = await vendorUser(r.vendor);
    if (vu) await notify({ user: vu, type: 'maintenance_update', title: `New maintenance ticket ${t.ticketNumber}`, body: input.description.slice(0, 140), link: `/vendor/maintenance/${t._id}`, email: true }, session);
    return t.toObject();
  });
}

export async function listTickets(scope: Scope, q: { page: number; limit: number; status?: TicketStatus; rental?: string }) {
  const filter: Record<string, unknown> = scopeFilter(scope);
  if (q.status) filter.status = q.status;
  if (q.rental) filter.rental = q.rental;
  const [items, total] = await Promise.all([
    MaintenanceTicket.find(filter, { responses: { $slice: -1 } })
      .sort({ updatedAt: -1 })
      .skip(skipFor(q.page, q.limit))
      .limit(q.limit)
      .populate({ path: 'product', select: 'name slug images' })
      .populate({ path: 'assignee', select: 'name phone' })
      .populate({ path: 'rental', select: 'rentalNumber' })
      .lean(),
    MaintenanceTicket.countDocuments(filter),
  ]);
  return { items, meta: buildMeta(q.page, q.limit, total) };
}

export async function getTicket(scope: Scope, id: string) {
  const t = await MaintenanceTicket.findOne({ _id: id, ...scopeFilter(scope) })
    .populate({ path: 'product', select: 'name slug images' })
    .populate({ path: 'assignee', select: 'name phone' })
    .populate({ path: 'rental', select: 'rentalNumber status' })
    .populate({ path: 'customer', select: 'name phone' })
    .populate({ path: 'responses.by', select: 'name' })
    .lean();
  if (!t) throw ApiError.notFound('Ticket not found');
  // Technicians get the visit address from the rental's order.
  if (scope.assigneeId || scope.vendorId || scope.admin) {
    const { Order } = await import('../commerce/commerce.models');
    const r = await Rental.findById((t.rental as unknown as { _id: Types.ObjectId })._id, { order: 1 }).lean();
    const o = r ? await Order.findById(r.order, { address: 1 }).lean() : null;
    return { ...t, address: o?.address ?? null };
  }
  return t;
}

const STATUS_COPY: Partial<Record<TicketStatus, string>> = {
  assigned: 'A technician has been assigned',
  in_progress: 'Work on your request has started',
  waiting_for_customer: 'We need more information from you',
  resolved: 'Your request has been resolved',
  closed: 'Ticket closed',
  rejected: 'Your request could not be accepted',
};

/** Status change by vendor, assigned technician or admin. */
export async function changeStatus(actor: AuthUser, scope: Scope, id: string, next: TicketStatus, opts: { message?: string; resolution?: string; assigneeUserId?: string } = {}) {
  if (next === 'rejected' && !opts.message) throw ApiError.badRequest('Validation failed', { message: ['Explain why the request is rejected'] });
  if (next === 'resolved' && !opts.resolution) throw ApiError.badRequest('Validation failed', { resolution: ['Describe what was done'] });
  if (next === 'waiting_for_customer' && !opts.message) throw ApiError.badRequest('Validation failed', { message: ['Tell the customer what you need'] });
  if (scope.assigneeId && ['assigned', 'rejected', 'closed'].includes(next)) throw ApiError.forbidden('Technicians cannot assign, reject or close tickets');

  return withTxn(async (session) => {
    const t = await MaintenanceTicket.findOne({ _id: id, ...scopeFilter(scope) }).session(session);
    if (!t) throw ApiError.notFound('Ticket not found');
    const from = t.status as TicketStatus;
    if (!TRANSITIONS[from].includes(next)) throw ApiError.unprocessable(`Cannot move a ticket from ${from.replace(/_/g, ' ')} to ${next.replace(/_/g, ' ')}`);
    if (next === 'assigned') {
      if (!opts.assigneeUserId) throw ApiError.badRequest('Validation failed', { assigneeUserId: ['Choose a technician'] });
      await assertAssignableStaff(t.vendor, opts.assigneeUserId);
      t.assignee = new Types.ObjectId(opts.assigneeUserId);
    }
    if (next === 'in_progress' && from === 'open' && !t.assignee) t.assignee = scope.assigneeId ? new Types.ObjectId(scope.assigneeId) : t.assignee;
    t.status = next;
    if (next === 'resolved') {
      t.resolution = opts.resolution;
      t.resolvedAt = new Date();
    }
    if (opts.message || opts.resolution) t.responses.push({ by: new Types.ObjectId(actor.id), role: actor.role, message: opts.message ?? `Resolution: ${opts.resolution}`, at: new Date() });
    await t.save({ session });
    await audit({ actor, action: `maintenance.${next}`, entityType: 'MaintenanceTicket', entityId: t._id, before: { status: from }, after: { status: next, assignee: t.assignee }, note: opts.message ?? opts.resolution }, session);
    await logRentalEvent(t.rental, `maintenance_${next}`, null, (await Rental.findById(t.rental, { status: 1 }).session(session).lean())!.status, actor, session, t.ticketNumber);

    const targets = [{ user: t.customer, type: 'maintenance_update' as const, title: `${t.ticketNumber}: ${STATUS_COPY[next] ?? next}`, body: opts.resolution ?? opts.message ?? '', link: `/customer/maintenance/${t._id}`, email: ['resolved', 'rejected', 'waiting_for_customer'].includes(next) }];
    if (next === 'assigned' && t.assignee) targets.push({ user: t.assignee, type: 'maintenance_update', title: `Maintenance visit ${t.ticketNumber}`, body: t.description.slice(0, 140), link: `/delivery/maintenance/${t._id}`, email: false });
    await notify(targets, session);
    return t.toObject();
  });
}

/** Messages on a ticket. A customer reply to "waiting for customer" moves it back to work. */
export async function addResponse(actor: AuthUser, scope: Scope, id: string, message: string) {
  return withTxn(async (session) => {
    const t = await MaintenanceTicket.findOne({ _id: id, ...scopeFilter(scope) }).session(session);
    if (!t) throw ApiError.notFound('Ticket not found');
    if (['closed', 'rejected'].includes(t.status)) throw ApiError.unprocessable('This ticket is closed');
    if (t.responses.length >= 100) throw ApiError.unprocessable('This ticket has too many messages; please open a new one');
    t.responses.push({ by: new Types.ObjectId(actor.id), role: actor.role, message, at: new Date() });
    if (actor.role === 'customer' && t.status === 'waiting_for_customer') t.status = 'in_progress';
    await t.save({ session });
    if (actor.role === 'customer') {
      const recipients = [await vendorUser(t.vendor), t.assignee].filter(Boolean) as Types.ObjectId[];
      await notify(recipients.map((u) => ({ user: u, type: 'maintenance_update' as const, title: `Customer replied on ${t.ticketNumber}`, body: message.slice(0, 140), link: `/vendor/maintenance/${t._id}` })), session);
    } else {
      await notify({ user: t.customer, type: 'maintenance_update', title: `New reply on ${t.ticketNumber}`, body: message.slice(0, 140), link: `/customer/maintenance/${t._id}` }, session);
    }
    return t.toObject();
  });
}

/** Customer confirms the fix (closed) or reopens it. */
export async function customerClose(user: AuthUser, id: string, satisfied: boolean, message?: string) {
  return withTxn(async (session) => {
    const t = await MaintenanceTicket.findOne({ _id: id, customer: user.id }).session(session);
    if (!t) throw ApiError.notFound('Ticket not found');
    if (t.status !== 'resolved') throw ApiError.unprocessable('Only resolved tickets can be closed or reopened');
    t.status = satisfied ? 'closed' : 'in_progress';
    t.responses.push({ by: new Types.ObjectId(user.id), role: 'customer', message: message ?? (satisfied ? 'Confirmed fixed' : 'Issue not fixed'), at: new Date() });
    await t.save({ session });
    await audit({ actor: user, action: satisfied ? 'maintenance.closed' : 'maintenance.reopened', entityType: 'MaintenanceTicket', entityId: t._id }, session);
    return t.toObject();
  });
}

/** Job: resolved tickets with no customer response for 7 days are closed. */
export async function autoCloseResolved(now = new Date()) {
  const r = await MaintenanceTicket.updateMany({ status: 'resolved', resolvedAt: { $lt: addDays(now, -7) } }, { $set: { status: 'closed' } });
  return r.modifiedCount;
}
