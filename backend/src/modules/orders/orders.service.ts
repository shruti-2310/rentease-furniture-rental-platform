import mongoose, { Types, type ClientSession } from 'mongoose';
import type { AuthUser } from '../../middleware/auth';
import { ApiError } from '../../utils/ApiError';
import { addMonths, formatDateOnly, istDateTime, parseDateOnly } from '../../utils/dates';
import { percentOf } from '../../utils/money';
import { buildMeta, skipFor } from '../../utils/pagination';
import { logger } from '../../config/logger';
import { formatNumber, nextSequence } from '../platform/platform.models';
import { audit } from '../platform/audit.service';
import { getSettings } from '../platform/settings.service';
import { notify } from '../notifications/notification.service';
import { Address, User } from '../users/user.models';
import { ServiceArea } from '../service-areas/service-area.model';
import { Vendor } from '../vendors/vendor.models';
import { Cart, Order, OrderItem, type OrderStatus } from '../commerce/commerce.models';
import { Reservation } from '../inventory/inventory.models';
import { Rental, RentalEvent } from '../rentals/rental.models';
import { Commission, Payment, Refund } from '../payments/payment.models';
import { confirmHold, freeUnitIds, releaseReservation, reserveUnit } from '../inventory/reservation.service';
import { quote, type Quote } from '../pricing/pricing.service';
import { assertDeliveryDate, bookSlot, releaseSlot, slotsForDate } from '../timeslots/timeslots.service';
import { redeemCoupon, releaseCoupon, rewardReferrerIfEligible } from '../coupons/coupons.service';
import { gateway } from '../payments/gateway';
import { createDeliveryForItem } from '../deliveries/deliveries.service';

/* ======================================================================
 * Shared helpers
 * ==================================================================== */

async function withTxn<T>(fn: (session: ClientSession) => Promise<T>): Promise<T> {
  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

async function loadAddress(userId: string, addressId: string, session?: ClientSession) {
  const a = await Address.findOne({ _id: addressId, user: userId }).session(session ?? null).lean();
  if (!a) throw ApiError.badRequest('Validation failed', { addressId: ['Choose one of your saved addresses'] });
  const [city, area] = await Promise.all([
    ServiceArea.findById(a.city).session(session ?? null).lean(),
    a.area ? ServiceArea.findById(a.area).session(session ?? null).lean() : null,
  ]);
  if (!city?.isActive) throw ApiError.unprocessable('We do not deliver to this city yet');
  return { address: a, city, area };
}

function cartLines(cart: { items: Array<{ _id: Types.ObjectId; product: Types.ObjectId; tenureMonths: number; quantity: number; installation?: boolean | null; package?: Types.ObjectId | null }> }) {
  return cart.items.map((i) => ({ key: String(i._id), productId: String(i.product), tenureMonths: i.tenureMonths, quantity: i.quantity, installation: Boolean(i.installation), packageId: i.package ? String(i.package) : null }));
}

/** Re-derives the order status from its items. */
async function recomputeOrderStatus(orderId: Types.ObjectId, session: ClientSession): Promise<OrderStatus> {
  const order = await Order.findById(orderId).session(session);
  if (!order) throw ApiError.notFound('Order not found');
  const items = await OrderItem.find({ order: orderId }, { status: 1 }).session(session).lean();
  const live = items.filter((i) => !['rejected', 'cancelled'].includes(i.status));
  let next: OrderStatus = order.status as OrderStatus;
  if (['pending_payment', 'scheduled', 'delivered', 'completed'].includes(order.status)) return next;
  if (live.length === 0) next = 'cancelled';
  else if (live.every((i) => i.status === 'confirmed' || i.status === 'delivered')) next = 'confirmed';
  else if (live.some((i) => i.status === 'confirmed')) next = 'partially_confirmed';
  else next = 'placed';
  if (next !== order.status) {
    order.status = next;
    if (next === 'cancelled') order.cancelledAt = new Date();
    await order.save({ session });
  }
  return next;
}

/** Records a refund against the order's successful payment (simulated when the gateway is). */
async function refundOnPayment(
  orderId: Types.ObjectId,
  amountPaise: number,
  kind: 'cancellation' | 'other',
  note: string,
  actor: AuthUser | null,
  session: ClientSession,
) {
  if (amountPaise <= 0) return null;
  const payment = await Payment.findOne({ order: orderId, purpose: 'order', status: { $in: ['successful', 'partially_refunded'] } }).session(session);
  if (!payment) return null;
  const refundable = payment.amountPaise - payment.refundedPaise;
  const amount = Math.min(amountPaise, refundable);
  if (amount <= 0) return null;
  const g = gateway();
  const { refundRef } = await g.refund({ gatewayRef: payment.gatewayRef ?? '', amountPaise: amount });
  const [refund] = await Refund.create(
    [{ payment: payment._id, order: orderId, customer: payment.customer, kind, grossPaise: amount, amountPaise: amount, status: 'processed', isSimulated: g.isSimulated, processedBy: actor?.id, processedAt: new Date(), note: `${note} (ref ${refundRef})` }],
    { session },
  );
  payment.refundedPaise += amount;
  payment.status = payment.refundedPaise >= payment.amountPaise ? 'refunded' : 'partially_refunded';
  await payment.save({ session });
  await Order.updateOne({ _id: orderId }, { $set: { paymentStatus: payment.status } }, { session });
  await audit({ actor, action: 'payment.refunded', entityType: 'Payment', entityId: payment._id, after: { amountPaise: amount, kind, simulated: g.isSimulated }, note }, session);
  return refund;
}

async function rentalEvent(rentalId: Types.ObjectId, type: string, from: string | null, to: string, actor: AuthUser | null, note: string | undefined, session: ClientSession) {
  await RentalEvent.create([{ rental: rentalId, type, fromStatus: from ?? undefined, toStatus: to, actor: actor?.id, actorRole: actor?.role ?? 'system', note }], { session });
}

/* ======================================================================
 * Checkout
 * ==================================================================== */

export interface CheckoutInput {
  addressId: string;
  deliveryDate: string;
  slotId: string;
  acceptTerms?: boolean;
  notes?: string;
}

/** Validates everything an order needs, without writing anything. */
export async function checkoutPreview(user: AuthUser, input: CheckoutInput) {
  const cart = await Cart.findOne({ user: user.id }).lean();
  if (!cart || cart.items.length === 0) throw ApiError.unprocessable('Your cart is empty');
  const date = parseDateOnly(input.deliveryDate);
  await assertDeliveryDate(date);
  const { address, city, area } = await loadAddress(user.id, input.addressId);

  const q = await quote(cartLines(cart), { cityId: String(city._id), areaId: area ? String(area._id) : null, couponCode: cart.couponCode, userId: user.id });
  for (const l of q.lines) {
    if (l.errors.length) continue;
    const free = (await freeUnitIds(l.productId, date, addMonths(date, l.tenureMonths))).length;
    if (free < l.quantity) l.errors.push(free === 0 ? 'Not available from this delivery date' : `Only ${free} available from this delivery date`);
  }
  q.hasErrors = q.lines.some((l) => l.errors.length > 0);
  const slots = await slotsForDate(String(city._id), date);
  const slot = slots.find((s) => String(s._id) === input.slotId);
  return {
    quote: q,
    delivery: { date: formatDateOnly(date), slot: slot ?? null, slotAvailable: Boolean(slot?.available), city: city.name, area: area?.name ?? null, address },
    canPlaceOrder: !q.hasErrors && Boolean(slot?.available) && (q.coupon ? q.coupon.ok : true),
    payment: { gateway: gateway().name, isSimulated: gateway().isSimulated },
  };
}

/**
 * Places an order atomically: re-prices on the server, books the slot, holds one
 * unit per quantity, records items, coupon use and a pending payment, then empties
 * the cart. Any failure rolls everything back.
 */
export async function placeOrder(user: AuthUser, input: CheckoutInput) {
  if (!input.acceptTerms) throw ApiError.badRequest('Validation failed', { acceptTerms: ['Please accept the rental terms'] });
  const date = parseDateOnly(input.deliveryDate);
  await assertDeliveryDate(date);
  const settings = await getSettings();
  const g = gateway();

  const result = await withTxn(async (session) => {
    const cart = await Cart.findOne({ user: user.id }).session(session);
    if (!cart || cart.items.length === 0) throw ApiError.unprocessable('Your cart is empty');
    const { address, city, area } = await loadAddress(user.id, input.addressId, session);

    const q: Quote = await quote(cartLines(cart), { cityId: String(city._id), areaId: area ? String(area._id) : null, couponCode: cart.couponCode, userId: user.id, session });
    const bad = q.lines.find((l) => l.errors.length);
    if (bad) throw ApiError.unprocessable(`${bad.name}: ${bad.errors[0]}`, { lines: q.lines.filter((l) => l.errors.length).map((l) => ({ key: l.key, errors: l.errors })) });
    if (q.coupon && !q.coupon.ok) throw ApiError.unprocessable(q.coupon.message);

    const slot = await bookSlot(input.slotId, String(city._id), date, session);
    const orderNumber = formatNumber('RE', await nextSequence('order', session));
    const holdUntil = new Date(Date.now() + (settings.holdMinutes ?? 15) * 60_000);
    const vendorIds = [...new Set(q.lines.map((l) => l.vendorId))].map((v) => new Types.ObjectId(v));

    const [order] = await Order.create(
      [
        {
          orderNumber,
          customer: user.id,
          address: {
            fullName: address.fullName,
            phone: address.phone,
            line1: address.line1,
            line2: address.line2,
            landmark: address.landmark,
            areaName: area?.name,
            cityName: city.name,
            postalCode: address.postalCode,
            area: area?._id,
            city: city._id,
          },
          city: city._id,
          deliveryDate: date,
          deliverySlot: slot._id,
          deliverySlotLabel: slot.label,
          status: 'pending_payment',
          paymentStatus: 'pending',
          pricing: { ...q.totals },
          coupon: q.coupon?.ok ? { code: q.coupon.code, discountPaise: q.coupon.discountPaise } : undefined,
          vendors: vendorIds,
          termsAcceptedAt: new Date(),
          notes: input.notes,
        },
      ],
      { session },
    );

    // One OrderItem (and one unit hold) per unit of quantity, so each physical unit has its own rental.
    const itemDocs = [];
    for (const l of q.lines) {
      const taken: Types.ObjectId[] = [];
      const end = addMonths(date, l.tenureMonths);
      const split = (v: number) => {
        const base = Math.floor(v / l.quantity);
        return Array.from({ length: l.quantity }, (_, i) => base + (i < v - base * l.quantity ? 1 : 0));
      };
      const [deliv, inst, disc, tax, pay] = [l.deliveryPaise, l.installationPaise, l.discountPaise, l.taxPaise, l.payableNowPaise].map(split);
      for (let k = 0; k < l.quantity; k++) {
        const hold = await reserveUnit({ productId: l.productId, start: date, end, kind: 'hold', expiresAt: holdUntil, excludeUnits: taken }, session);
        taken.push(hold.unit);
        itemDocs.push({
          order: order._id,
          customer: user.id,
          vendor: l.vendorId,
          product: l.productId,
          unit: hold.unit,
          reservation: hold._id,
          productSnapshot: { name: l.name, image: l.image, brand: l.brand, slug: l.slug },
          tenureMonths: l.tenureMonths,
          monthlyRentPaise: l.monthlyRentPaise,
          effectiveMonthlyRentPaise: l.effectiveMonthlyRentPaise,
          package: l.packageId ?? undefined,
          depositPaise: l.depositPaise / l.quantity,
          deliveryPaise: deliv[k],
          installation: l.installation,
          installationPaise: inst[k],
          discountPaise: disc[k],
          taxPaise: tax[k],
          payableNowPaise: pay[k],
          commissionBps: l.commissionBps,
          status: 'pending',
          startDate: date,
          endDate: end,
        });
      }
    }
    const items = await OrderItem.insertMany(itemDocs, { session });
    for (const it of items) await Reservation.updateOne({ _id: it.reservation }, { $set: { orderItem: it._id } }, { session });

    if (q.coupon?.ok) await redeemCoupon(q.coupon.code, user.id, order._id, q.coupon.discountPaise, session);

    const [payment] = await Payment.create(
      [
        {
          paymentNumber: formatNumber('PAY', await nextSequence('payment', session)),
          customer: user.id,
          order: order._id,
          purpose: 'order',
          amountPaise: q.totals.payableNowPaise,
          depositPaise: q.totals.depositPaise,
          gateway: g.name,
          isSimulated: g.isSimulated,
          status: 'pending',
        },
      ],
      { session },
    );
    const intent = await g.createIntent({ paymentId: String(payment._id), amountPaise: payment.amountPaise, currency: 'INR', description: `RentEase order ${orderNumber}` });
    payment.gatewayRef = intent.gatewayRef;
    await payment.save({ session });

    cart.items.splice(0, cart.items.length);
    cart.couponCode = undefined;
    await cart.save({ session });

    await audit({ actor: user, action: 'order.created', entityType: 'Order', entityId: order._id, after: { orderNumber, totals: q.totals, items: items.length } }, session);
    return { orderId: order._id, paymentId: payment._id, nextAction: intent.nextAction, holdUntil };
  });

  return { order: await getOrderForCustomer(user, String(result.orderId)), payment: await paymentView(result.paymentId), nextAction: result.nextAction, holdExpiresAt: result.holdUntil };
}

/* ======================================================================
 * Payment completion
 * ==================================================================== */

async function paymentView(paymentId: Types.ObjectId | string) {
  const p = await Payment.findById(paymentId).lean();
  if (!p) throw ApiError.notFound('Payment not found');
  return {
    id: String(p._id),
    paymentNumber: p.paymentNumber,
    amountPaise: p.amountPaise,
    depositPaise: p.depositPaise,
    status: p.status,
    gateway: p.gateway,
    isSimulated: p.isSimulated,
    failureReason: p.failureReason ?? null,
    paidAt: p.paidAt ?? null,
  };
}

/** Starts a fresh payment attempt for an unpaid order (e.g. after a failed attempt). */
export async function retryPayment(user: AuthUser, orderId: string) {
  const order = await Order.findOne({ _id: orderId, customer: user.id }).lean();
  if (!order) throw ApiError.notFound('Order not found');
  if (order.status !== 'pending_payment') throw ApiError.unprocessable('This order does not need payment');
  const open = await Payment.findOne({ order: order._id, purpose: 'order', status: { $in: ['pending', 'processing'] } }).lean();
  const g = gateway();
  if (open) {
    const intent = await g.createIntent({ paymentId: String(open._id), amountPaise: open.amountPaise, currency: 'INR', description: `RentEase order ${order.orderNumber}` });
    return { payment: await paymentView(open._id), nextAction: intent.nextAction };
  }
  const payment = await Payment.create({
    paymentNumber: formatNumber('PAY', await nextSequence('payment')),
    customer: user.id,
    order: order._id,
    purpose: 'order',
    amountPaise: order.pricing.payableNowPaise,
    depositPaise: order.pricing.depositPaise,
    gateway: g.name,
    isSimulated: g.isSimulated,
    status: 'pending',
  });
  const intent = await g.createIntent({ paymentId: String(payment._id), amountPaise: payment.amountPaise, currency: 'INR', description: `RentEase order ${order.orderNumber}` });
  payment.gatewayRef = intent.gatewayRef;
  await payment.save();
  await Order.updateOne({ _id: order._id }, { $set: { paymentStatus: 'pending' } });
  return { payment: await paymentView(payment._id), nextAction: intent.nextAction };
}

/**
 * Completes an order payment. On success: holds become rental reservations,
 * a Rental (status pending) is created per item, commissions are recorded,
 * referral rewards are granted and the customer/vendors are notified.
 */
export async function completeOrderPayment(paymentId: string, outcome: 'success' | 'failure', actor: AuthUser, failureReason?: string) {
  const payment = await Payment.findById(paymentId).lean();
  if (!payment || payment.purpose !== 'order' || !payment.order) throw ApiError.notFound('Payment not found');
  if (actor.role !== 'admin' && String(payment.customer) !== actor.id) throw ApiError.notFound('Payment not found');
  if (payment.status === 'successful') throw ApiError.conflict('This payment is already completed');
  if (!['pending', 'processing', 'failed'].includes(payment.status)) throw ApiError.unprocessable(`Payment is ${payment.status}`);
  const order = await Order.findById(payment.order).lean();
  if (!order || order.status !== 'pending_payment') throw ApiError.unprocessable('This order can no longer be paid');

  if (outcome === 'failure') {
    await Payment.updateOne({ _id: payment._id }, { $set: { status: 'failed', failureReason: failureReason ?? 'Payment declined (simulated)' } });
    await Order.updateOne({ _id: order._id }, { $set: { paymentStatus: 'failed' } });
    await audit({ actor, action: 'payment.failed', entityType: 'Payment', entityId: payment._id, after: { simulated: payment.isSimulated } });
    return { order: await getOrderForCustomer(actor, String(order._id)), payment: await paymentView(payment._id) };
  }

  try {
    await withTxn(async (session) => {
      const p = await Payment.findOneAndUpdate(
        { _id: payment._id, status: { $in: ['pending', 'processing', 'failed'] } },
        { $set: { status: 'successful', paidAt: new Date(), failureReason: null } },
        { session, returnDocument: 'after' },
      );
      if (!p) throw ApiError.conflict('This payment is already completed');
      const o = await Order.findOneAndUpdate({ _id: order._id, status: 'pending_payment' }, { $set: { status: 'placed', paymentStatus: 'successful' } }, { session, returnDocument: 'after' });
      if (!o) throw ApiError.unprocessable('This order can no longer be paid');

      const items = await OrderItem.find({ order: o._id }).session(session);
      const period = formatDateOnly(new Date()).slice(0, 7);
      for (const it of items) {
        const rentalNumber = formatNumber('RN', await nextSequence('rental', session));
        const [rental] = await Rental.create(
          [
            {
              rentalNumber,
              order: o._id,
              orderItem: it._id,
              customer: o.customer,
              vendor: it.vendor,
              product: it.product,
              unit: it.unit,
              reservation: it.reservation,
              city: o.city,
              status: 'pending',
              tenureMonths: it.tenureMonths,
              startDate: it.startDate,
              endDate: it.endDate,
              monthlyRentPaise: it.effectiveMonthlyRentPaise,
              depositPaise: it.depositPaise,
              depositStatus: 'held',
              agreement: { version: o.termsVersion, acceptedAt: o.termsAcceptedAt },
              billedMonths: 1,
            },
          ],
          { session },
        );
        await confirmHold(it.reservation, { orderItem: it._id, rental: rental._id }, session);
        await rentalEvent(rental._id, 'created', null, 'pending', actor, `Order ${o.orderNumber} paid`, session);

        // Commission on rent only (after discount). Delivery/installation pass through to the vendor; deposits are held by the platform.
        const rentNet = it.effectiveMonthlyRentPaise - it.discountPaise;
        const commissionPaise = percentOf(rentNet, it.commissionBps);
        const gross = rentNet + it.deliveryPaise + it.installationPaise;
        await Commission.create(
          [{ orderItem: it._id, payment: p._id, vendor: it.vendor, grossPaise: gross, commissionBps: it.commissionBps, commissionPaise, netVendorPaise: gross - commissionPaise, period }],
          { session },
        );
      }
      await rewardReferrerIfEligible(o.customer, session);
      await audit({ actor, action: 'payment.successful', entityType: 'Payment', entityId: p._id, after: { amountPaise: p.amountPaise, simulated: p.isSimulated } }, session);

      const vendorUsers = await Vendor.find({ _id: { $in: o.vendors } }, { user: 1 }).session(session).lean();
      await notify(
        [
          {
            user: o.customer,
            type: 'order_confirmation',
            title: `Order ${o.orderNumber} placed`,
            body: `We've received your order for delivery on ${formatDateOnly(o.deliveryDate)} (${o.deliverySlotLabel}). The vendor will confirm it shortly.`,
            link: `/customer/orders/${o._id}`,
            email: true,
          },
          ...vendorUsers.map((v) => ({ user: v.user, type: 'order_update' as const, title: `New booking ${o.orderNumber}`, body: 'Review and confirm the new rental booking.', link: '/vendor/bookings', email: true })),
        ],
        session,
      );
    });
  } catch (err) {
    if (err instanceof ApiError && err.statusCode === 409 && /expired/.test(err.message)) {
      await Payment.updateOne({ _id: payment._id }, { $set: { status: 'failed', failureReason: err.message } });
      await Order.updateOne({ _id: order._id }, { $set: { paymentStatus: 'failed' } });
    }
    throw err;
  }
  return { order: await getOrderForCustomer(actor, String(order._id)), payment: await paymentView(payment._id) };
}

/* ======================================================================
 * Cancellation & expiry
 * ==================================================================== */

/** Releases everything an unpaid order holds (units, slot place, coupon). */
async function releaseUnpaidOrder(orderId: Types.ObjectId, reason: string, actor: AuthUser | null, session: ClientSession) {
  const order = await Order.findOneAndUpdate(
    { _id: orderId, status: 'pending_payment' },
    { $set: { status: 'cancelled', cancelledAt: new Date(), cancellationReason: reason } },
    { session, returnDocument: 'after' },
  );
  if (!order) return false;
  const items = await OrderItem.find({ order: orderId }).session(session);
  for (const it of items) {
    await releaseReservation(it.reservation, session);
    it.status = 'cancelled';
    await it.save({ session });
  }
  await releaseSlot(order.deliverySlot, order.deliveryDate, session);
  await releaseCoupon(order._id, session);
  await Payment.updateMany({ order: orderId, status: { $in: ['pending', 'processing'] } }, { $set: { status: 'failed', failureReason: reason } }, { session });
  await Order.updateOne({ _id: orderId }, { $set: { paymentStatus: 'failed' } }, { session });
  await audit({ actor, action: 'order.cancelled', entityType: 'Order', entityId: orderId, after: { reason, paid: false } }, session);
  return true;
}

/** Background job: cancels unpaid orders whose payment window has passed. */
export async function expireUnpaidOrders(now = new Date()) {
  const settings = await getSettings();
  const cutoff = new Date(now.getTime() - ((settings.holdMinutes ?? 15) + 5) * 60_000);
  const stale = await Order.find({ status: 'pending_payment', createdAt: { $lt: cutoff } }, { _id: 1 }).limit(100).lean();
  let n = 0;
  for (const o of stale) {
    try {
      const done = await withTxn((session) => releaseUnpaidOrder(o._id, 'Payment not completed in time', null, session));
      if (done) n++;
    } catch (err) {
      logger.error({ err, order: String(o._id) }, 'Failed to expire unpaid order');
    }
  }
  return n;
}

export async function cancellationQuote(user: AuthUser, orderId: string) {
  const order = await Order.findOne({ _id: orderId, customer: user.id }).lean();
  if (!order) throw ApiError.notFound('Order not found');
  return cancellationTerms(order);
}

async function cancellationTerms(order: { _id: Types.ObjectId; status: string; deliveryDate: Date; deliverySlot: Types.ObjectId }) {
  if (order.status === 'pending_payment') return { allowed: true, feePaise: 0, refundPaise: 0, reason: 'Unpaid orders can be cancelled at no cost' };
  if (!['placed', 'confirmed', 'partially_confirmed'].includes(order.status)) {
    return { allowed: false, feePaise: 0, refundPaise: 0, reason: 'This order is already scheduled for delivery. Contact support to cancel.' };
  }
  const s = await getSettings();
  const items = await OrderItem.find({ order: order._id, status: { $in: ['pending', 'confirmed'] } }).lean();
  const refundable = items.reduce((a, i) => a + i.payableNowPaise - i.refundedPaise, 0);
  const firstMonthRent = items.reduce((a, i) => a + i.effectiveMonthlyRentPaise - i.discountPaise, 0);
  const slot = (await slotsForDate(String((await Order.findById(order._id, { city: 1 }).lean())!.city), order.deliveryDate)).find((x) => String(x._id) === String(order.deliverySlot));
  const deliveryAt = istDateTime(order.deliveryDate, slot?.startMinutes ?? 540);
  const hoursLeft = (deliveryAt.getTime() - Date.now()) / 3_600_000;
  const freeBefore = s.cancellationPolicy?.freeBeforeHours ?? 24;
  const feePaise = hoursLeft >= freeBefore ? 0 : Math.min(refundable, percentOf(firstMonthRent, s.cancellationPolicy?.feeBps ?? 0));
  return {
    allowed: true,
    feePaise,
    refundPaise: refundable - feePaise,
    reason: feePaise ? `Cancelling within ${freeBefore} hours of delivery has a fee of ${(s.cancellationPolicy?.feeBps ?? 0) / 100}% of the first month's rent` : 'Free cancellation',
  };
}

export async function cancelOrder(user: AuthUser, orderId: string, reason: string) {
  const order = await Order.findOne({ _id: orderId, ...(user.role === 'admin' ? {} : { customer: user.id }) }).lean();
  if (!order) throw ApiError.notFound('Order not found');
  const terms = await cancellationTerms(order);
  if (!terms.allowed) throw ApiError.unprocessable(terms.reason);

  await withTxn(async (session) => {
    if (order.status === 'pending_payment') {
      if (!(await releaseUnpaidOrder(order._id, reason, user, session))) throw ApiError.conflict('Order status changed, please refresh');
      return;
    }
    const items = await OrderItem.find({ order: order._id, status: { $in: ['pending', 'confirmed'] } }).session(session);
    for (const it of items) {
      await releaseReservation(it.reservation, session);
      it.status = 'cancelled';
      await it.save({ session });
      const rental = await Rental.findOneAndUpdate({ orderItem: it._id }, { $set: { status: 'cancelled', cancelledAt: new Date(), depositStatus: 'refunded' } }, { session });
      if (rental) await rentalEvent(rental._id, 'cancelled', rental.status, 'cancelled', user, reason, session);
      await Commission.deleteOne({ orderItem: it._id, settlement: null }, { session });
    }
    await releaseSlot(order.deliverySlot, order.deliveryDate, session);
    const updated = await Order.findOneAndUpdate(
      { _id: order._id, status: order.status },
      { $set: { status: 'cancelled', cancelledAt: new Date(), cancellationReason: reason } },
      { session },
    );
    if (!updated) throw ApiError.conflict('Order status changed, please refresh');
    const refund = await refundOnPayment(order._id, terms.refundPaise, 'cancellation', `Order cancelled: ${reason}`, user, session);
    // Spread the refund over items for item-level accounting.
    let left = refund?.amountPaise ?? 0;
    for (const it of items) {
      const share = Math.min(left, it.payableNowPaise - it.refundedPaise);
      if (share > 0) await OrderItem.updateOne({ _id: it._id }, { $inc: { refundedPaise: share } }, { session });
      left -= share;
    }
    await audit({ actor: user, action: 'order.cancelled', entityType: 'Order', entityId: order._id, before: { status: order.status }, after: { feePaise: terms.feePaise, refundPaise: refund?.amountPaise ?? 0 }, note: reason }, session);
    const vendorUsers = await Vendor.find({ _id: { $in: order.vendors } }, { user: 1 }).session(session).lean();
    await notify(
      [
        { user: order.customer, type: 'refund_update', title: `Order ${order.orderNumber} cancelled`, body: refund ? `A refund of ₹${refund.amountPaise / 100} has been initiated.` : 'Your order has been cancelled.', link: `/customer/orders/${order._id}`, email: true },
        ...vendorUsers.map((v) => ({ user: v.user, type: 'order_update' as const, title: `Booking ${order.orderNumber} cancelled by customer`, body: reason, link: '/vendor/bookings' })),
      ],
      session,
    );
  });
  return getOrderForCustomer(user, orderId);
}

/* ======================================================================
 * Vendor booking decisions
 * ==================================================================== */

export async function vendorDecide(actor: AuthUser, vendorId: Types.ObjectId, itemId: string, decision: 'confirm' | 'reject', reason?: string) {
  if (decision === 'reject' && !reason) throw ApiError.badRequest('Validation failed', { reason: ['Tell the customer why'] });
  await withTxn(async (session) => {
    const it = await OrderItem.findOne({ _id: itemId, vendor: vendorId }).session(session);
    if (!it) throw ApiError.notFound('Booking not found');
    if (it.status !== 'pending') throw ApiError.unprocessable(`This booking is already ${it.status}`);
    const order = await Order.findById(it.order).session(session).lean();
    if (!order || !['placed', 'partially_confirmed', 'confirmed'].includes(order.status)) throw ApiError.unprocessable('Only paid orders can be confirmed or rejected');
    const rental = await Rental.findOne({ orderItem: it._id }).session(session);

    if (decision === 'confirm') {
      it.status = 'confirmed';
      it.decidedAt = new Date();
      await it.save({ session });
      if (rental) {
        rental.status = 'confirmed';
        await rental.save({ session });
        await rentalEvent(rental._id, 'confirmed', 'pending', 'confirmed', actor, undefined, session);
        await createDeliveryForItem(it._id, session);
      }
    } else {
      it.status = 'rejected';
      it.rejectionReason = reason;
      it.decidedAt = new Date();
      await releaseReservation(it.reservation, session);
      if (rental) {
        const from = rental.status;
        rental.status = 'cancelled';
        rental.cancelledAt = new Date();
        rental.depositStatus = 'refunded';
        await rental.save({ session });
        await rentalEvent(rental._id, 'rejected_by_vendor', from, 'cancelled', actor, reason, session);
      }
      await Commission.deleteOne({ orderItem: it._id, settlement: null }, { session });
      // The customer gets this item's full payment back, deposit included.
      const refund = await refundOnPayment(it.order, it.payableNowPaise - it.refundedPaise, 'cancellation', `Vendor declined ${it.productSnapshot?.name}: ${reason}`, actor, session);
      it.refundedPaise += refund?.amountPaise ?? 0;
      await it.save({ session });
    }
    const status = await recomputeOrderStatus(it.order, session);
    if (status === 'cancelled') await releaseSlot(order.deliverySlot, order.deliveryDate, session);
    await audit({ actor, action: `booking.${decision}ed`, entityType: 'OrderItem', entityId: it._id, after: { status: it.status, orderStatus: status }, note: reason }, session);
    await notify(
      {
        user: order.customer,
        type: 'order_update',
        title: decision === 'confirm' ? `${it.productSnapshot?.name} confirmed` : `${it.productSnapshot?.name} could not be confirmed`,
        body: decision === 'confirm' ? `Order ${order.orderNumber}: the vendor confirmed your booking.` : `Order ${order.orderNumber}: ${reason}. A full refund for this item has been initiated.`,
        link: `/customer/orders/${order._id}`,
        email: true,
      },
      session,
    );
  });
  return vendorBooking(vendorId, itemId);
}

/* ======================================================================
 * Reads
 * ==================================================================== */

export async function getOrderForCustomer(user: AuthUser, orderId: string) {
  const filter = user.role === 'admin' ? { _id: orderId } : { _id: orderId, customer: user.id };
  const order = await Order.findOne(filter).lean();
  if (!order) throw ApiError.notFound('Order not found');
  const [items, payments, refunds, rentals] = await Promise.all([
    OrderItem.find({ order: order._id }, { commissionBps: 0, unit: 0, reservation: 0 }).populate({ path: 'vendor', select: 'businessName slug' }).lean(),
    Payment.find({ order: order._id }, { gatewayRef: 0 }).sort({ createdAt: 1 }).lean(),
    Refund.find({ order: order._id }).sort({ createdAt: 1 }).lean(),
    Rental.find({ order: order._id }, { rentalNumber: 1, status: 1, orderItem: 1, startDate: 1, endDate: 1 }).lean(),
  ]);
  const rentalByItem = new Map(rentals.map((r) => [String(r.orderItem), r]));
  return { ...order, items: items.map((i) => ({ ...i, rental: rentalByItem.get(String(i._id)) ?? null })), payments, refunds };
}

export async function listCustomerOrders(userId: string, q: { page: number; limit: number; status?: OrderStatus }) {
  const filter: Record<string, unknown> = { customer: userId };
  if (q.status) filter.status = q.status;
  const [items, total] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1 }).skip(skipFor(q.page, q.limit)).limit(q.limit).lean(),
    Order.countDocuments(filter),
  ]);
  const counts = await OrderItem.aggregate<{ _id: Types.ObjectId; n: number; first: string }>([
    { $match: { order: { $in: items.map((o) => o._id) } } },
    { $group: { _id: '$order', n: { $sum: 1 }, first: { $first: '$productSnapshot.name' } } },
  ]);
  const cm = new Map(counts.map((c) => [String(c._id), c]));
  return { items: items.map((o) => ({ ...o, itemCount: cm.get(String(o._id))?.n ?? 0, summary: cm.get(String(o._id))?.first ?? '' })), meta: buildMeta(q.page, q.limit, total) };
}

export async function vendorBookings(vendorId: Types.ObjectId, q: { page: number; limit: number; status?: string }) {
  const filter: Record<string, unknown> = { vendor: vendorId };
  if (q.status) filter.status = q.status;
  // Unpaid orders are not bookings yet.
  const paidOrders = await Order.find({ vendors: vendorId, status: { $ne: 'pending_payment' } }).distinct('_id');
  filter.order = { $in: paidOrders };
  const [items, total] = await Promise.all([
    OrderItem.find(filter).sort({ createdAt: -1 }).skip(skipFor(q.page, q.limit)).limit(q.limit).populate({ path: 'unit', select: 'serialNumber' }).lean(),
    OrderItem.countDocuments(filter),
  ]);
  return { items: await decorateBookings(items), meta: buildMeta(q.page, q.limit, total) };
}

async function decorateBookings(items: Array<{ order: Types.ObjectId; customer: Types.ObjectId }>) {
  const [orders, customers] = await Promise.all([
    Order.find({ _id: { $in: items.map((i) => i.order) } }, { orderNumber: 1, deliveryDate: 1, deliverySlotLabel: 1, status: 1, paymentStatus: 1, 'address.cityName': 1, 'address.areaName': 1, 'address.postalCode': 1 }).lean(),
    User.find({ _id: { $in: items.map((i) => i.customer) } }, { name: 1, phone: 1 }).lean(),
  ]);
  const om = new Map(orders.map((o) => [String(o._id), o]));
  const um = new Map(customers.map((u) => [String(u._id), u]));
  return items.map((i) => ({ ...i, order: om.get(String(i.order)) ?? null, customer: um.get(String(i.customer)) ?? null }));
}

export async function vendorBooking(vendorId: Types.ObjectId, itemId: string) {
  const it = await OrderItem.findOne({ _id: itemId, vendor: vendorId }).populate({ path: 'unit', select: 'serialNumber condition' }).lean();
  if (!it) throw ApiError.notFound('Booking not found');
  const [decorated] = await decorateBookings([it]);
  const rental = await Rental.findOne({ orderItem: it._id }, { rentalNumber: 1, status: 1 }).lean();
  return { ...decorated, rental };
}
