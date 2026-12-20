import { Types, type ClientSession } from 'mongoose';
import type { AuthUser } from '../../middleware/auth';
import { ApiError } from '../../utils/ApiError';
import { addMonths, formatDateOnly, parseDateOnly, todayIST } from '../../utils/dates';
import { withTxn } from '../../utils/txn';
import { audit } from '../platform/audit.service';
import { notify } from '../notifications/notification.service';
import { Order, OrderItem } from '../commerce/commerce.models';
import { Delivery, type DeliveryStatus } from '../operations/operations.models';
import { InventoryUnit, Reservation } from '../inventory/inventory.models';
import { Product } from '../catalog/catalog.models';
import { Rental } from '../rentals/rental.models';
import { transitionRental } from '../rentals/timeline';
import { assertAssignableStaff } from '../staff/staff.routes';
import { assertDeliveryDate, bookSlot, releaseSlot } from '../timeslots/timeslots.service';
import { moveReservationEnd } from '../inventory/reservation.service';

/** Called when a vendor confirms a booking: creates the (unassigned) delivery task. */
export async function createDeliveryForItem(itemId: Types.ObjectId, session: ClientSession) {
  const it = await OrderItem.findById(itemId).session(session).lean();
  if (!it) return;
  if (await Delivery.exists({ orderItem: it._id }).session(session)) return;
  const order = await Order.findById(it.order).session(session).lean();
  const rental = await Rental.findOne({ orderItem: it._id }, { _id: 1 }).session(session).lean();
  if (!order || !rental) return;
  await Delivery.create(
    [
      {
        order: order._id,
        orderItem: it._id,
        rental: rental._id,
        vendor: it.vendor,
        customer: order.customer,
        scheduledDate: order.deliveryDate,
        slot: order.deliverySlot,
        slotLabel: order.deliverySlotLabel,
        address: order.address,
        installation: it.installation,
        status: null,
        history: [{ status: 'created', at: new Date(), note: 'Waiting for staff assignment' }],
      },
    ],
    { session },
  );
}

/** Order becomes "scheduled" once every live item has an assigned delivery, "delivered" once all are delivered. */
async function syncOrderDeliveryStatus(orderId: Types.ObjectId, session: ClientSession) {
  const items = await OrderItem.find({ order: orderId, status: { $in: ['confirmed', 'delivered', 'pending'] } }, { _id: 1, status: 1 }).session(session).lean();
  if (items.length === 0) return;
  const deliveries = await Delivery.find({ orderItem: { $in: items.map((i) => i._id) } }, { status: 1 }).session(session).lean();
  const order = await Order.findById(orderId).session(session);
  if (!order) return;
  if (items.every((i) => i.status === 'delivered')) order.status = 'delivered';
  else if (items.every((i) => i.status !== 'pending') && deliveries.length === items.length && deliveries.every((d) => d.status !== null)) order.status = 'scheduled';
  if (order.isModified('status')) await order.save({ session });
}

async function vendorDelivery(vendorId: Types.ObjectId, deliveryId: string, session?: ClientSession) {
  const d = await Delivery.findOne({ _id: deliveryId, vendor: vendorId }).session(session ?? null);
  if (!d) throw ApiError.notFound('Delivery not found');
  return d;
}

export async function assignDelivery(actor: AuthUser, vendorId: Types.ObjectId, deliveryId: string, staffUserId: string) {
  await assertAssignableStaff(vendorId, staffUserId);
  return withTxn(async (session) => {
    const d = await vendorDelivery(vendorId, deliveryId, session);
    if (d.status && !['assigned', 'accepted', 'rescheduled', 'failed'].includes(d.status)) throw ApiError.unprocessable(`A delivery that is ${d.status.replace(/_/g, ' ')} cannot be reassigned`);
    d.staff = new Types.ObjectId(staffUserId);
    d.status = 'assigned';
    d.history.push({ status: 'assigned', at: new Date(), by: new Types.ObjectId(actor.id) });
    await d.save({ session });
    await transitionRental(d.rental, ['confirmed', 'scheduled'], 'scheduled', actor, session, { type: 'delivery_scheduled', note: `Delivery on ${formatDateOnly(d.scheduledDate)} (${d.slotLabel})` });
    await syncOrderDeliveryStatus(d.order, session);
    await audit({ actor, action: 'delivery.assigned', entityType: 'Delivery', entityId: d._id, after: { staff: staffUserId } }, session);
    await notify(
      [
        { user: d.staff, type: 'task_assigned', title: 'New delivery assigned', body: `${formatDateOnly(d.scheduledDate)}, ${d.slotLabel}, ${d.address.areaName ?? d.address.cityName}`, link: `/delivery/deliveries/${d._id}` },
        { user: d.customer, type: 'delivery_update', title: 'Delivery scheduled', body: `Your delivery is scheduled for ${formatDateOnly(d.scheduledDate)}, ${d.slotLabel}.`, link: '/customer/orders', email: true },
      ],
      session,
    );
    return d.toObject();
  });
}

export async function rescheduleDelivery(actor: AuthUser, vendorId: Types.ObjectId, deliveryId: string, date: string, slotId: string) {
  const newDate = parseDateOnly(date);
  await assertDeliveryDate(newDate);
  return withTxn(async (session) => {
    const d = await vendorDelivery(vendorId, deliveryId, session);
    if (d.status && !['assigned', 'accepted', 'failed', 'rescheduled'].includes(d.status)) throw ApiError.unprocessable('This delivery can no longer be rescheduled');
    const order = await Order.findById(d.order).session(session).lean();
    const slot = await bookSlot(slotId, String(order!.city), newDate, session);
    await releaseSlot(d.slot, d.scheduledDate, session);
    const from = formatDateOnly(d.scheduledDate);
    d.scheduledDate = newDate;
    d.slot = slot._id;
    d.slotLabel = slot.label;
    d.status = d.staff ? 'assigned' : null;
    d.history.push({ status: 'rescheduled', at: new Date(), by: new Types.ObjectId(actor.id), note: `${from} → ${date}` });
    await d.save({ session });
    await audit({ actor, action: 'delivery.rescheduled', entityType: 'Delivery', entityId: d._id, before: { date: from }, after: { date, slot: slot.label } }, session);
    await notify({ user: d.customer, type: 'delivery_update', title: 'Delivery rescheduled', body: `Your delivery is now on ${date}, ${slot.label}.`, link: '/customer/orders', email: true }, session);
    return d.toObject();
  });
}

/* ---------- Delivery staff flow ---------- */

const NEXT: Record<string, DeliveryStatus[]> = {
  assigned: ['accepted', 'failed'],
  accepted: ['on_the_way', 'failed'],
  on_the_way: ['arrived', 'failed'],
  arrived: ['delivered', 'failed'],
  delivered: ['completed'],
};

export interface StaffDeliveryUpdate {
  status: DeliveryStatus;
  note?: string;
  failureReason?: string;
  photos?: Array<{ url: string; publicId?: string; alt?: string }>;
  customerName?: string;
}

export async function staffUpdateDelivery(actor: AuthUser, deliveryId: string, u: StaffDeliveryUpdate) {
  return withTxn(async (session) => {
    const d = await Delivery.findOne({ _id: deliveryId, staff: actor.id }).session(session);
    if (!d) throw ApiError.notFound('Delivery not found');
    const allowed = NEXT[d.status ?? ''] ?? [];
    if (!allowed.includes(u.status)) throw ApiError.unprocessable(`Cannot move a delivery from ${d.status ?? 'unassigned'} to ${u.status}`);
    if (u.status === 'delivered') {
      if (!u.photos?.length && d.proofPhotos.length === 0) throw ApiError.badRequest('Validation failed', { photos: ['Upload at least one delivery photo'] });
      if (!u.customerName) throw ApiError.badRequest('Validation failed', { customerName: ['Enter the name of the person who received it'] });
      if (d.scheduledDate > todayIST()) throw ApiError.unprocessable('This delivery is scheduled for a later date');
    }
    if (u.status === 'failed' && !u.failureReason) throw ApiError.badRequest('Validation failed', { failureReason: ['Say why the delivery failed'] });

    if (u.photos?.length) d.proofPhotos.push(...u.photos);
    d.status = u.status;
    if (u.status === 'failed') d.failureReason = u.failureReason;
    if (u.status === 'delivered') d.customerConfirmation = { name: u.customerName, at: new Date() };
    d.history.push({ status: u.status, at: new Date(), by: new Types.ObjectId(actor.id), note: u.note ?? u.failureReason });
    await d.save({ session });

    if (u.status === 'delivered') await activateRental(d.rental, d.orderItem, actor, session);
    if (u.status === 'failed') {
      const vendorUser = (await (await import('../vendors/vendor.models')).Vendor.findById(d.vendor, { user: 1 }).session(session).lean())?.user;
      await notify(
        [
          ...(vendorUser ? [{ user: vendorUser, type: 'delivery_update' as const, title: 'Delivery failed', body: `${u.failureReason}. Reschedule it from your deliveries list.`, link: '/vendor/deliveries' }] : []),
          { user: d.customer, type: 'delivery_update' as const, title: 'Delivery attempt failed', body: `${u.failureReason}. The vendor will contact you to reschedule.`, link: '/customer/orders', email: true },
        ],
        session,
      );
    } else if (['on_the_way', 'arrived'].includes(u.status)) {
      await notify({ user: d.customer, type: 'delivery_update', title: u.status === 'on_the_way' ? 'Your delivery is on the way' : 'Our team has arrived', body: d.slotLabel ?? '', link: '/customer/orders' }, session);
    }
    await audit({ actor, action: `delivery.${u.status}`, entityType: 'Delivery', entityId: d._id, after: { status: u.status }, note: u.note ?? u.failureReason }, session);
    return d.toObject();
  });
}

/**
 * Delivery completed: the rental starts on the actual delivery date. If that is
 * later than planned, the end date (and the unit's reservation) move with it.
 */
async function activateRental(rentalId: Types.ObjectId, itemId: Types.ObjectId, actor: AuthUser, session: ClientSession) {
  const rental = await Rental.findById(rentalId).session(session);
  if (!rental) throw ApiError.notFound('Rental not found');
  const start = todayIST();
  const end = addMonths(start, rental.tenureMonths);
  if (end > rental.endDate) await moveReservationEnd(rental.reservation, end, session);
  await Reservation.updateOne({ _id: rental.reservation }, { $set: { start } }, { session });
  await transitionRental(rentalId, ['scheduled', 'confirmed'], 'active', actor, session, {
    type: 'activated',
    note: 'Delivered and installed',
    set: { startDate: start, endDate: end, activatedAt: new Date() },
  });
  await InventoryUnit.updateOne({ _id: rental.unit }, { $set: { status: 'rented' } }, { session });
  await OrderItem.updateOne({ _id: itemId }, { $set: { status: 'delivered' } }, { session });
  await Product.updateOne({ _id: rental.product }, { $inc: { rentalCount: 1 } }, { session });
  const it = await OrderItem.findById(itemId, { order: 1 }).session(session).lean();
  await syncOrderDeliveryStatus(it!.order, session);
  await notify(
    { user: rental.customer, type: 'rental_activated', title: 'Your rental is active', body: `Rental ${rental.rentalNumber} runs until ${formatDateOnly(end)}. Enjoy!`, link: `/customer/rentals/${rental._id}`, email: true },
    session,
  );
}
