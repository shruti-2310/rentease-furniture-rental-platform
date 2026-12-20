import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { Types } from 'mongoose';
import type { Express } from 'express';
import type TestAgent from 'supertest/lib/agent';
import { cityId, createUser, loginAgent, setupTestApp, teardownTestApp } from './helpers';
import { addDays, addMonths, formatDateOnly, todayIST } from '../src/utils/dates';
import { Coupon, Order, OrderItem, Referral, TimeSlot } from '../src/modules/commerce/commerce.models';
import { Reservation } from '../src/modules/inventory/inventory.models';
import { Rental } from '../src/modules/rentals/rental.models';
import { Commission, Payment, Refund } from '../src/modules/payments/payment.models';
import { Counter } from '../src/modules/platform/platform.models';
import { Notification } from '../src/modules/engagement/engagement.models';
import { User } from '../src/modules/users/user.models';
import { expireUnpaidOrders } from '../src/modules/orders/orders.service';

let app: Express;
let admin: TestAgent;
let vendor: TestAgent;
let otherVendor: TestAgent;
let ahmedabad: string;
let bedId: string;
let bedSlug: string;
let washerId: string;
let washerSlug: string;
let sofaId: string;

const PNG = Buffer.from(
  '89504E470D0A1A0A0000000D49484452000000010000000108060000001F15C4890000000D4944415478DA6364F8CF000000040001FD4B0E1A0000000049454E44AE426082',
  'hex',
);

/** A delivery date a few days out (free-cancellation window), never a Sunday (no slots by default). */
function deliveryDate(offsetDays = 4) {
  let d = addDays(todayIST(), offsetDays);
  if (d.getUTCDay() === 0) d = addDays(d, 1);
  return formatDateOnly(d);
}

async function firstSlot(date: string) {
  const r = await request(app).get(`/api/v1/time-slots?city=${ahmedabad}&date=${date}`);
  expect(r.status).toBe(200);
  return r.body.data.slots.find((s: { available: boolean }) => s.available)._id as string;
}

async function newCustomer(email: string) {
  await createUser('customer', email);
  const a = await loginAgent(app, email);
  const addr = await a.post('/api/v1/addresses').send({ fullName: 'Test Customer', phone: '9876543210', line1: '12 Shanti Towers', city: ahmedabad, postalCode: '380015' });
  expect(addr.status).toBe(201);
  return { agent: a, addressId: addr.body.data._id as string };
}

async function makeVendor(email: string, name: string, phone: string) {
  const a = request.agent(app);
  const r = await a.post('/api/v1/auth/vendor-register').send({
    name: `${name} Owner`, email, phone, password: 'Vendor2026',
    business: { businessType: 'both', businessName: name, address: { line1: 'Ashram Road', city: ahmedabad, postalCode: '380009' }, serviceAreas: [ahmedabad] },
  });
  expect(r.status).toBe(201);
  const me = await a.get('/api/v1/auth/me');
  await admin.post(`/api/v1/admin/vendors/${me.body.data.vendor.id}/approve`).send({});
  return a;
}

async function makeProduct(a: TestAgent, category: string, p: { name: string; deposit: number; delivery: number; installation?: number; plans: Array<[number, number]>; units: number; prefix: string }) {
  const img = (await a.post('/api/v1/uploads/images').field('purpose', 'products').attach('images', PNG, { filename: 'p.png', contentType: 'image/png' })).body.data[0];
  const created = await a.post('/api/v1/vendor/products').send({
    name: p.name,
    description: `${p.name}, sanitised and quality checked before every delivery.`,
    category,
    depositPaise: p.deposit,
    deliveryChargePaise: p.delivery,
    installationAvailable: Boolean(p.installation),
    installationChargePaise: p.installation ?? 0,
    images: [img],
    minTenureMonths: 3,
    maxTenureMonths: 24,
  });
  expect(created.status).toBe(201);
  const id = created.body.data._id;
  await a.put(`/api/v1/vendor/products/${id}/plans`).send({ plans: p.plans.map(([t, rent]) => ({ tenureMonths: t, monthlyRentPaise: rent })) });
  expect((await a.post(`/api/v1/vendor/products/${id}/submit`)).status).toBe(200);
  expect((await admin.post(`/api/v1/admin/products/${id}/approve`).send({})).status).toBe(200);
  const units = await a.post('/api/v1/vendor/inventory').send({ product: id, count: p.units, prefix: p.prefix });
  expect(units.status).toBe(201);
  return { id: id as string, slug: created.body.data.slug as string };
}

async function placePaidOrder(c: { agent: TestAgent; addressId: string }, items: Array<{ productId: string; tenureMonths: number; quantity?: number }>, date = deliveryDate()) {
  for (const it of items) expect((await c.agent.post('/api/v1/cart/items').send({ quantity: 1, ...it })).status).toBe(200);
  const slotId = await firstSlot(date);
  const placed = await c.agent.post('/api/v1/orders').send({ addressId: c.addressId, deliveryDate: date, slotId, acceptTerms: true });
  expect(placed.status, JSON.stringify(placed.body)).toBe(201);
  const paid = await c.agent.post(`/api/v1/payments/${placed.body.data.payment.id}/mock/confirm`).send({ outcome: 'success' });
  expect(paid.status, JSON.stringify(paid.body)).toBe(200);
  return paid.body.data.order;
}

beforeAll(async () => {
  app = await setupTestApp();
  ahmedabad = await cityId();
  await createUser('admin', 'admin@book.test');
  admin = await loginAgent(app, 'admin@book.test');
  vendor = await makeVendor('v@book.test', 'Shanti Rentals', '9811100001');
  otherVendor = await makeVendor('o@book.test', 'Other Rentals', '9811100002');
  const cat = await admin.post('/api/v1/categories').send({ name: 'Furniture Test', group: 'furniture' });
  const bed = await makeProduct(vendor, cat.body.data._id, { name: 'King Bed', deposit: 300000, delivery: 49900, installation: 29900, plans: [[3, 129900], [6, 109900], [12, 89900]], units: 2, prefix: 'BED' });
  bedId = bed.id;
  bedSlug = bed.slug;
  const washer = await makeProduct(vendor, cat.body.data._id, { name: 'Front Load Washer', deposit: 200000, delivery: 0, plans: [[3, 99900], [6, 89900]], units: 1, prefix: 'WM' });
  washerId = washer.id;
  washerSlug = washer.slug;
  sofaId = (await makeProduct(vendor, cat.body.data._id, { name: 'Sofa Set', deposit: 250000, delivery: 39900, plans: [[6, 119900]], units: 3, prefix: 'SF' })).id;
});
afterAll(teardownTestApp);

describe('inventory', () => {
  it('counts stock and rejects duplicate serials', async () => {
    const s = await vendor.get(`/api/v1/vendor/inventory/summary?product=${bedId}`);
    expect(s.body.data).toMatchObject({ total: 2, available: 2, reserved: 0, rented: 0, maintenance: 0, damaged: 0 });
    expect((await vendor.post('/api/v1/vendor/inventory').send({ product: bedId, serialNumbers: ['BED-0001'] })).status).toBe(409);
    expect((await otherVendor.post('/api/v1/vendor/inventory').send({ product: bedId, count: 1, prefix: 'XX' })).status).toBe(404);
  });
});

describe('pricing', () => {
  it('computes rent, deposit, delivery, installation and GST in integer paise', async () => {
    const r = await request(app).post('/api/v1/pricing/quote').send({ productId: bedId, tenureMonths: 12, installation: true });
    expect(r.status).toBe(200);
    const q = r.body.data[0];
    // taxable = 89900 + 49900 + 29900 = 169700; GST 18% = 30546
    expect(q).toMatchObject({ monthlyRentPaise: 89900, totalRentPaise: 89900 * 12, depositPaise: 300000, deliveryPaise: 49900, installationPaise: 29900, taxPaise: 30546, payableNowPaise: 169700 + 30546 + 300000 });
  });

  it('compares all plans when no tenure is given', async () => {
    const r = await request(app).post('/api/v1/pricing/quote').send({ productId: bedId });
    expect(r.body.data.map((q: { tenureMonths: number }) => q.tenureMonths)).toEqual([3, 6, 12]);
  });

  it('reports availability for a period', async () => {
    const r = await request(app).get(`/api/v1/products/${bedSlug}/availability?tenure=12&start=${deliveryDate()}`);
    expect(r.body.data).toMatchObject({ freeUnits: 2, available: true });
  });
});

describe('Workflow 1: cart → checkout → payment → rental', () => {
  let c: { agent: TestAgent; addressId: string };
  let orderId: string;
  let paymentId: string;
  const date = deliveryDate();

  beforeAll(async () => {
    c = await newCustomer('riya@book.test');
    await Coupon.create({ code: 'SAVE10', type: 'percent', valueBps: 1000, maxDiscountPaise: 5000, minOrderPaise: 50000, validFrom: addDays(new Date(), -1), validTo: addDays(new Date(), 30), usageLimit: 100 });
  });

  it('builds a server-priced cart', async () => {
    expect((await c.agent.post('/api/v1/cart/items').send({ productId: bedId, tenureMonths: 9 })).status).toBe(400); // no 9-month plan
    const r = await c.agent.post('/api/v1/cart/items').send({ productId: bedId, tenureMonths: 12, installation: true });
    expect(r.status).toBe(200);
    expect(r.body.data.totals).toMatchObject({ rentPaise: 89900, depositPaise: 300000, deliveryPaise: 49900, installationPaise: 29900 });
    expect(r.body.data.hasErrors).toBe(false);
  });

  it('applies valid coupons only', async () => {
    expect((await c.agent.post('/api/v1/cart/coupon').send({ code: 'NOPE123' })).status).toBe(422);
    const r = await c.agent.post('/api/v1/cart/coupon').send({ code: 'save10' });
    expect(r.status).toBe(200);
    expect(r.body.data.totals.discountPaise).toBe(5000); // 10% of 89900 capped at ₹50
    // taxable = 89900 − 5000 + 49900 + 29900 = 164700 → GST 29646
    expect(r.body.data.totals.taxPaise).toBe(29646);
    expect(r.body.data.totals.payableNowPaise).toBe(164700 + 29646 + 300000);
  });

  it('previews checkout and requires accepted terms', async () => {
    const slotId = await firstSlot(date);
    const p = await c.agent.post('/api/v1/checkout/preview').send({ addressId: c.addressId, deliveryDate: date, slotId });
    expect(p.status).toBe(200);
    expect(p.body.data.canPlaceOrder).toBe(true);
    expect(p.body.data.payment).toEqual({ gateway: 'mock', isSimulated: true });
    expect((await c.agent.post('/api/v1/orders').send({ addressId: c.addressId, deliveryDate: date, slotId })).status).toBe(400);
    const tooSoon = await c.agent.post('/api/v1/checkout/preview').send({ addressId: c.addressId, deliveryDate: formatDateOnly(todayIST()), slotId });
    expect(tooSoon.status).toBe(400);
  });

  it('places an order, ignoring any client-sent prices, and holds stock', async () => {
    const slotId = await firstSlot(date);
    const r = await c.agent.post('/api/v1/orders').send({ addressId: c.addressId, deliveryDate: date, slotId, acceptTerms: true, payableNowPaise: 1, totals: { payableNowPaise: 1 } });
    expect(r.status).toBe(201);
    orderId = r.body.data.order._id;
    paymentId = r.body.data.payment.id;
    expect(r.body.data.order).toMatchObject({ status: 'pending_payment', pricing: { payableNowPaise: 494346, discountPaise: 5000 } });
    expect(r.body.data.payment).toMatchObject({ amountPaise: 494346, isSimulated: true, status: 'pending' });
    expect(r.body.data.nextAction.type).toBe('mock_confirm');

    const avail = await request(app).get(`/api/v1/products/${bedSlug}/availability?tenure=12&start=${date}`);
    expect(avail.body.data.freeUnits).toBe(1);
    expect((await c.agent.get('/api/v1/cart')).body.data.lines).toHaveLength(0);
    expect((await Coupon.findOne({ code: 'SAVE10' }).lean())!.usedCount).toBe(1);
  });

  it('handles a failed simulated payment, then a successful retry', async () => {
    const fail = await c.agent.post(`/api/v1/payments/${paymentId}/mock/confirm`).send({ outcome: 'failure' });
    expect(fail.status).toBe(200);
    expect(fail.body.data).toMatchObject({ simulated: true, payment: { status: 'failed' }, order: { status: 'pending_payment', paymentStatus: 'failed' } });

    const retry = await c.agent.post(`/api/v1/orders/${orderId}/pay`);
    expect(retry.status).toBe(200);
    const ok = await c.agent.post(`/api/v1/payments/${retry.body.data.payment.id}/mock/confirm`).send({ outcome: 'success' });
    expect(ok.status).toBe(200);
    expect(ok.body.data.order).toMatchObject({ status: 'placed', paymentStatus: 'successful' });
    expect(ok.body.data.notice).toMatch(/Simulated/);

    const again = await c.agent.post(`/api/v1/payments/${retry.body.data.payment.id}/mock/confirm`).send({ outcome: 'success' });
    expect(again.status).toBe(409);
  });

  it('creates a pending rental, converts the hold and records commission', async () => {
    const items = await OrderItem.find({ order: orderId }).lean();
    expect(items).toHaveLength(1);
    const rental = await Rental.findOne({ orderItem: items[0]._id }).lean();
    expect(rental).toMatchObject({ status: 'pending', monthlyRentPaise: 89900, depositPaise: 300000, depositStatus: 'held', tenureMonths: 12 });
    expect(formatDateOnly(rental!.endDate)).toBe(formatDateOnly(addMonths(new Date(`${date}T00:00:00Z`), 12)));
    const res = await Reservation.findById(items[0].reservation).lean();
    expect(res).toMatchObject({ kind: 'rental', status: 'active' });
    const comm = await Commission.findOne({ orderItem: items[0]._id }).lean();
    // commission 15% on rent after discount (89900 − 5000) = 12735
    expect(comm).toMatchObject({ commissionBps: 1500, commissionPaise: 12735, grossPaise: 84900 + 49900 + 29900, netVendorPaise: 84900 + 49900 + 29900 - 12735 });
    const customer = await User.findOne({ email: 'riya@book.test' }).lean();
    expect(await Notification.exists({ user: customer!._id, type: 'order_confirmation' })).toBeTruthy();
  });

  it('lets only the owning vendor confirm the booking', async () => {
    const list = await vendor.get('/api/v1/vendor/bookings?status=pending');
    const booking = list.body.data.find((b: { order: { _id: string } }) => b.order._id === orderId);
    expect(booking.customer.name).toBeDefined();
    expect((await otherVendor.post(`/api/v1/vendor/bookings/${booking._id}/confirm`)).status).toBe(404);
    expect((await c.agent.post(`/api/v1/vendor/bookings/${booking._id}/confirm`)).status).toBe(403);
    const ok = await vendor.post(`/api/v1/vendor/bookings/${booking._id}/confirm`);
    expect(ok.status).toBe(200);
    expect(ok.body.data.rental.status).toBe('confirmed');
    expect((await Order.findById(orderId).lean())!.status).toBe('confirmed');
  });

  it('cancels free of charge before the cutoff and refunds everything', async () => {
    const quote = await c.agent.get(`/api/v1/orders/${orderId}/cancellation`);
    expect(quote.body.data).toMatchObject({ allowed: true, feePaise: 0, refundPaise: 494346 });
    const r = await c.agent.post(`/api/v1/orders/${orderId}/cancel`).send({ reason: 'Moving plans changed' });
    expect(r.status).toBe(200);
    expect(r.body.data).toMatchObject({ status: 'cancelled', paymentStatus: 'refunded' });
    expect(r.body.data.refunds[0]).toMatchObject({ amountPaise: 494346, isSimulated: true, status: 'processed' });
    expect((await request(app).get(`/api/v1/products/${bedSlug}/availability?tenure=12&start=${date}`)).body.data.freeUnits).toBe(2);
    expect((await Rental.findOne({ order: orderId }).lean())!.status).toBe('cancelled');
    expect(await Commission.countDocuments({ orderItem: (await OrderItem.findOne({ order: orderId }).lean())!._id })).toBe(0);
  });
});

describe('double-booking protection', () => {
  it('lets exactly one of two simultaneous orders take the last unit', async () => {
    const a = await newCustomer('race-a@book.test');
    const b = await newCustomer('race-b@book.test');
    const date = deliveryDate(5);
    for (const x of [a, b]) await x.agent.post('/api/v1/cart/items').send({ productId: washerId, tenureMonths: 3 });
    const slotId = await firstSlot(date);
    const [r1, r2] = await Promise.all([a, b].map((x) => x.agent.post('/api/v1/orders').send({ addressId: x.addressId, deliveryDate: date, slotId, acceptTerms: true })));
    const statuses = [r1.status, r2.status].sort();
    expect(statuses[0]).toBe(201);
    expect([409, 422]).toContain(statuses[1]);
    expect(await Reservation.countDocuments({ product: washerId, status: 'active' })).toBe(1);
    // The loser's cart is untouched (the transaction rolled back) and the slot place was returned.
    const loser = r1.status === 201 ? b : a;
    expect((await loser.agent.get('/api/v1/cart')).body.data.lines).toHaveLength(1);
  });

  it('allows the same unit for a later, non-overlapping period', async () => {
    const c = await newCustomer('later@book.test');
    // First booking: deliveryDate(5) + 3 months; turnaround 2 days.
    const later = formatDateOnly(addDays(addMonths(new Date(`${deliveryDate(5)}T00:00:00Z`), 3), 3));
    const r = await request(app).get(`/api/v1/products/${washerSlug}/availability?tenure=3&start=${deliveryDate(5)}`);
    expect(r.body.data.freeUnits).toBe(0);
    // Later dates are beyond the 30-day booking window, so check the engine directly.
    const { countFree } = await import('../src/modules/inventory/reservation.service');
    expect(await countFree(washerId, new Date(`${later}T00:00:00Z`), addMonths(new Date(`${later}T00:00:00Z`), 3))).toBe(1);
    const tooClose = formatDateOnly(addDays(addMonths(new Date(`${deliveryDate(5)}T00:00:00Z`), 3), 1));
    expect(await countFree(washerId, new Date(`${tooClose}T00:00:00Z`), addMonths(new Date(`${tooClose}T00:00:00Z`), 3))).toBe(0);
    expect(c).toBeDefined();
  });

  it('blocks maintenance periods', async () => {
    const units = await vendor.get(`/api/v1/vendor/inventory?product=${bedId}`);
    const unitId = units.body.data[0]._id;
    const start = deliveryDate(10);
    const end = formatDateOnly(addDays(new Date(`${start}T00:00:00Z`), 5));
    const b = await vendor.post(`/api/v1/vendor/inventory/${unitId}/blocks`).send({ start, end, note: 'Polish and repair' });
    expect(b.status).toBe(201);
    expect((await request(app).get(`/api/v1/products/${bedSlug}/availability?tenure=3&start=${start}`)).body.data.freeUnits).toBe(1);
    const cal = await request(app).get(`/api/v1/products/${bedSlug}/calendar?from=${start}&days=3`);
    expect(cal.body.data[0]).toMatchObject({ total: 2, available: 1 });
    expect((await vendor.delete(`/api/v1/vendor/inventory/${unitId}/blocks/${b.body.data._id}`)).status).toBe(200);
    expect((await request(app).get(`/api/v1/products/${bedSlug}/availability?tenure=3&start=${start}`)).body.data.freeUnits).toBe(2);
  });
});

describe('vendor rejection and partial refunds', () => {
  it('refunds only the rejected unit and keeps the rest of the order', async () => {
    const c = await newCustomer('two-sofas@book.test');
    const order = await placePaidOrder(c, [{ productId: sofaId, tenureMonths: 6, quantity: 2 }]);
    const items = await OrderItem.find({ order: order._id }).lean();
    expect(items).toHaveLength(2);
    expect(new Set(items.map((i) => String(i.unit))).size).toBe(2); // two different physical units
    expect(items[0].payableNowPaise + items[1].payableNowPaise).toBe(order.pricing.payableNowPaise);

    expect((await vendor.post(`/api/v1/vendor/bookings/${items[0]._id}/reject`).send({})).status).toBe(400);
    const rej = await vendor.post(`/api/v1/vendor/bookings/${items[0]._id}/reject`).send({ reason: 'Unit failed quality check' });
    expect(rej.status).toBe(200);
    const refund = await Refund.findOne({ order: order._id }).lean();
    expect(refund!.amountPaise).toBe(items[0].payableNowPaise);
    expect((await Payment.findOne({ order: order._id, status: { $ne: 'failed' } }).lean())!.status).toBe('partially_refunded');
    expect((await Order.findById(order._id).lean())!.status).toBe('placed');

    await vendor.post(`/api/v1/vendor/bookings/${items[1]._id}/confirm`);
    expect((await Order.findById(order._id).lean())!.status).toBe('confirmed');
  });
});

describe('unpaid order expiry and slot capacity', () => {
  it('releases holds, coupon use and slot place when payment never completes', async () => {
    const c = await newCustomer('slow@book.test');
    await Coupon.create({ code: 'FLAT100', type: 'fixed', valuePaise: 10000, validFrom: addDays(new Date(), -1), validTo: addDays(new Date(), 10) });
    await c.agent.post('/api/v1/cart/items').send({ productId: bedId, tenureMonths: 3 });
    await c.agent.post('/api/v1/cart/coupon').send({ code: 'FLAT100' });
    const date = deliveryDate(6);
    const slotId = await firstSlot(date);
    const placed = await c.agent.post('/api/v1/orders').send({ addressId: c.addressId, deliveryDate: date, slotId, acceptTerms: true });
    expect(placed.status).toBe(201);
    const id = placed.body.data.order._id;
    const slotKey = `slot:${slotId}:${date}`;
    const usedBefore = (await Counter.findById(slotKey).lean())!.seq;

    // createdAt is immutable in Mongoose; age the order with the raw driver.
    await Order.collection.updateOne({ _id: new Types.ObjectId(id) }, { $set: { createdAt: new Date(Date.now() - 3_600_000) } });
    await Reservation.updateMany({ orderItem: { $in: await OrderItem.find({ order: id }).distinct('_id') } }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await expireUnpaidOrders()).toBeGreaterThanOrEqual(1);

    expect((await Order.findById(id).lean())!.status).toBe('cancelled');
    expect((await Coupon.findOne({ code: 'FLAT100' }).lean())!.usedCount).toBe(0);
    expect((await Counter.findById(slotKey).lean())!.seq).toBe(usedBefore - 1);
    expect(await Reservation.countDocuments({ orderItem: { $in: await OrderItem.find({ order: id }).distinct('_id') }, status: 'active' })).toBe(0);
  });

  it('refuses orders once a delivery slot is full', async () => {
    const date = deliveryDate(7);
    const slotId = await firstSlot(date);
    await TimeSlot.updateOne({ _id: slotId }, { $set: { capacity: 1 } });
    const a = await newCustomer('slot-a@book.test');
    const b = await newCustomer('slot-b@book.test');
    for (const x of [a, b]) await x.agent.post('/api/v1/cart/items').send({ productId: sofaId, tenureMonths: 6 });
    expect((await a.agent.post('/api/v1/orders').send({ addressId: a.addressId, deliveryDate: date, slotId, acceptTerms: true })).status).toBe(201);
    const second = await b.agent.post('/api/v1/orders').send({ addressId: b.addressId, deliveryDate: date, slotId, acceptTerms: true });
    expect(second.status).toBe(409);
    expect(second.body.error.message).toMatch(/slot/i);
    await TimeSlot.updateOne({ _id: slotId }, { $set: { capacity: 8 } });
  });
});

describe('referrals', () => {
  it('gives the referee a welcome coupon and rewards the referrer after the first paid order', async () => {
    await createUser('customer', 'referrer@book.test');
    const referrer = await User.findOneAndUpdate({ email: 'referrer@book.test' }, { $set: { referralCode: 'RIYA12345' } }, { returnDocument: 'after' }).lean();
    const signup = request.agent(app);
    const r = await signup.post('/api/v1/auth/register').send({ name: 'Kabir', email: 'kabir@book.test', password: 'Kabir2026', referralCode: 'RIYA12345' });
    expect(r.status).toBe(201);
    const mine = await signup.get('/api/v1/coupons');
    const welcome = mine.body.data.find((x: { code: string }) => x.code.startsWith('WELCOME-'));
    expect(welcome).toMatchObject({ type: 'fixed', valuePaise: 50000 });

    const addr = await signup.post('/api/v1/addresses').send({ fullName: 'Kabir', phone: '9876500099', line1: 'B-4 Riverfront', city: ahmedabad, postalCode: '380009' });
    await signup.post('/api/v1/cart/items').send({ productId: sofaId, tenureMonths: 6 });
    expect((await signup.post('/api/v1/cart/coupon').send({ code: welcome.code })).body.data.totals.discountPaise).toBe(50000);
    await placePaidOrder({ agent: signup, addressId: addr.body.data._id }, []);

    const ref = await Referral.findOne({ referrer: referrer!._id }).lean();
    expect(ref!.status).toBe('rewarded');
    expect(await Coupon.exists({ allowedUsers: referrer!._id, code: /^THANKS-/ })).toBeTruthy();
  });
});

describe('admin orders', () => {
  it('lists and searches orders; customers cannot', async () => {
    const r = await admin.get('/api/v1/admin/orders?search=RE-');
    expect(r.status).toBe(200);
    expect(r.body.meta.total).toBeGreaterThan(0);
    const anyCustomer = await loginAgent(app, 'riya@book.test');
    expect((await anyCustomer.get('/api/v1/admin/orders')).status).toBe(403);
  });
});
