import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import type TestAgent from 'supertest/lib/agent';
import { cityId, createUser, loginAgent, setupTestApp, teardownTestApp } from './helpers';
import { addDays, addMonths, formatDateOnly, todayIST } from '../src/utils/dates';
import { percentOf } from '../src/utils/money';
import { Order, OrderItem } from '../src/modules/commerce/commerce.models';
import { Delivery, Pickup, DamageClaim, Dispute } from '../src/modules/operations/operations.models';
import { InventoryUnit, Reservation } from '../src/modules/inventory/inventory.models';
import { Rental, RentalEvent } from '../src/modules/rentals/rental.models';
import { Commission, Payment, Refund, VendorSettlement } from '../src/modules/payments/payment.models';
import { Notification } from '../src/modules/engagement/engagement.models';
import { generateMonthlyBills } from '../src/modules/payments/billing.service';

let app: Express;
let admin: TestAgent;
let vendor: TestAgent;
let otherVendor: TestAgent;
let staff: TestAgent;
let otherStaff: TestAgent;
let staffUserId: string;
let otherStaffUserId: string;
let ahmedabad: string;
let bedId: string;
let washerId: string;
let customer: { agent: TestAgent; addressId: string };

const PNG = Buffer.from(
  '89504E470D0A1A0A0000000D49484452000000010000000108060000001F15C4890000000D4944415478DA6364F8CF000000040001FD4B0E1A0000000049454E44AE426082',
  'hex',
);
const today = () => todayIST();

function deliveryDate(offset = 4) {
  let d = addDays(todayIST(), offset);
  if (d.getUTCDay() === 0) d = addDays(d, 1);
  return formatDateOnly(d);
}

async function photo(a: TestAgent, purpose = 'deliveries') {
  const r = await a.post('/api/v1/uploads/images').field('purpose', purpose).attach('images', PNG, { filename: 'p.png', contentType: 'image/png' });
  return r.body.data[0];
}

async function makeVendor(email: string, name: string, phone: string) {
  const a = request.agent(app);
  await a.post('/api/v1/auth/vendor-register').send({ name, email, phone, password: 'Vendor2026', business: { businessType: 'both', businessName: name, address: { line1: 'Ashram Road', city: ahmedabad, postalCode: '380009' }, serviceAreas: [ahmedabad] } });
  const me = await a.get('/api/v1/auth/me');
  await admin.post(`/api/v1/admin/vendors/${me.body.data.vendor.id}/approve`).send({});
  return a;
}

async function makeProduct(a: TestAgent, category: string, p: { name: string; deposit: number; plans: Array<[number, number]>; prefix: string; units?: number; earlyReturn?: { allowed: boolean; minMonthsBeforeReturn: number; feeBps: number; noticeDays: number } }) {
  const img = await photo(a, 'products');
  const c = await a.post('/api/v1/vendor/products').send({
    name: p.name, description: `${p.name}, cleaned and checked before every delivery.`, category, depositPaise: p.deposit, deliveryChargePaise: 0, images: [img], minTenureMonths: 3, maxTenureMonths: 24,
    ...(p.earlyReturn ? { earlyReturnPolicy: p.earlyReturn } : {}),
    extensionPolicy: { allowed: true, maxExtensionMonths: 6 },
  });
  const id = c.body.data._id;
  await a.put(`/api/v1/vendor/products/${id}/plans`).send({ plans: p.plans.map(([t, rent]) => ({ tenureMonths: t, monthlyRentPaise: rent })) });
  await a.post(`/api/v1/vendor/products/${id}/submit`);
  await admin.post(`/api/v1/admin/products/${id}/approve`).send({});
  await a.post('/api/v1/vendor/inventory').send({ product: id, count: p.units ?? 2, prefix: p.prefix });
  return id as string;
}

async function placePaidOrder(productId: string, tenureMonths: number) {
  await customer.agent.post('/api/v1/cart/items').send({ productId, tenureMonths });
  const date = deliveryDate();
  const slots = await request(app).get(`/api/v1/time-slots?city=${ahmedabad}&date=${date}`);
  const placed = await customer.agent.post('/api/v1/orders').send({ addressId: customer.addressId, deliveryDate: date, slotId: slots.body.data.slots[0]._id, acceptTerms: true });
  expect(placed.status, JSON.stringify(placed.body)).toBe(201);
  const paid = await customer.agent.post(`/api/v1/payments/${placed.body.data.payment.id}/mock/confirm`).send({ outcome: 'success' });
  expect(paid.status).toBe(200);
  const item = await OrderItem.findOne({ order: placed.body.data.order._id }).lean();
  return { orderId: placed.body.data.order._id as string, itemId: String(item!._id) };
}

/** Confirm → assign → (delivery day arrives) → staff completes delivery. Returns the rental id. */
async function deliver(itemId: string) {
  expect((await vendor.post(`/api/v1/vendor/bookings/${itemId}/confirm`)).status).toBe(200);
  const d = await Delivery.findOne({ orderItem: itemId }).lean();
  expect((await vendor.post(`/api/v1/vendor/deliveries/${d!._id}/assign`).send({ staffUserId })).status).toBe(200);
  await Delivery.updateOne({ _id: d!._id }, { $set: { scheduledDate: today() } });
  for (const status of ['accepted', 'on_the_way', 'arrived']) expect((await staff.post(`/api/v1/delivery/deliveries/${d!._id}/status`).send({ status })).status).toBe(200);
  const done = await staff.post(`/api/v1/delivery/deliveries/${d!._id}/status`).send({ status: 'delivered', photos: [await photo(staff)], customerName: 'Riya Shah' });
  expect(done.status, JSON.stringify(done.body)).toBe(200);
  return String(d!.rental);
}

/** Return request → vendor confirms → pickup scheduled → pickup day → staff collects. Returns the pickup id. */
async function collect(rentalId: string, pickupDate = deliveryDate(2)) {
  const rr = await customer.agent.post(`/api/v1/rentals/${rentalId}/returns`).send({ preferredPickupDate: pickupDate, reason: 'Moving out' });
  expect(rr.status, JSON.stringify(rr.body)).toBe(201);
  expect((await vendor.post(`/api/v1/vendor/returns/${rr.body.data._id}/confirm`)).status).toBe(200);
  const p = await Pickup.findOne({ rental: rentalId }).lean();
  expect((await vendor.post(`/api/v1/vendor/pickups/${p!._id}/schedule`).send({ staffUserId })).status).toBe(200);
  await Pickup.updateOne({ _id: p!._id }, { $set: { scheduledDate: today() } });
  const picked = await staff.post(`/api/v1/delivery/pickups/${p!._id}/picked-up`).send({ photos: [await photo(staff, 'pickups')] });
  expect(picked.status, JSON.stringify(picked.body)).toBe(200);
  return String(p!._id);
}

const CHECKLIST = [
  { item: 'Frame and structure', ok: true },
  { item: 'Surface and finish', ok: true },
];

beforeAll(async () => {
  app = await setupTestApp();
  ahmedabad = await cityId();
  await createUser('admin', 'admin@life.test');
  admin = await loginAgent(app, 'admin@life.test');
  vendor = await makeVendor('v@life.test', 'Nest Rentals', '9822200001');
  otherVendor = await makeVendor('o@life.test', 'Other Co', '9822200002');
  const cat = await admin.post('/api/v1/categories').send({ name: 'Lifecycle Cat', group: 'furniture' });
  bedId = await makeProduct(vendor, cat.body.data._id, { name: 'Queen Bed', deposit: 300000, plans: [[3, 129900], [6, 109900], [12, 89900]], prefix: 'QB' });
  washerId = await makeProduct(vendor, cat.body.data._id, { name: 'Top Load Washer', deposit: 200000, plans: [[3, 89900], [6, 79900]], prefix: 'TW', earlyReturn: { allowed: true, minMonthsBeforeReturn: 0, feeBps: 5000, noticeDays: 0 } });

  await createUser('customer', 'riya@life.test');
  const a = await loginAgent(app, 'riya@life.test');
  const addr = await a.post('/api/v1/addresses').send({ fullName: 'Riya Shah', phone: '9876543210', line1: '7 Lake View', city: ahmedabad, postalCode: '380015' });
  customer = { agent: a, addressId: addr.body.data._id };
});
afterAll(teardownTestApp);

describe('delivery staff accounts', () => {
  it('vendors create their own staff; customers cannot', async () => {
    const r = await vendor.post('/api/v1/vendor/staff').send({ name: 'Ravi Kumar', email: 'ravi@life.test', phone: '9833300001', password: 'Staff2026ok', vehicleNumber: 'gj01ab1234' });
    expect(r.status).toBe(201);
    staffUserId = r.body.data.user._id;
    expect(r.body.data.vehicleNumber).toBe('GJ01AB1234');
    staff = await loginAgent(app, 'ravi@life.test', 'Staff2026ok');
    expect((await staff.get('/api/v1/auth/me')).body.data.user.role).toBe('delivery');

    const o = await otherVendor.post('/api/v1/vendor/staff').send({ name: 'Other Staff', email: 'os@life.test', phone: '9833300002', password: 'Staff2026ok' });
    otherStaffUserId = o.body.data.user._id;
    otherStaff = await loginAgent(app, 'os@life.test', 'Staff2026ok');
    expect((await customer.agent.post('/api/v1/vendor/staff').send({ name: 'X', email: 'x@life.test', phone: '9833300003', password: 'Staff2026ok' })).status).toBe(403);
  });
});

describe('Workflow 1 (end): confirmation → delivery → active rental', () => {
  let orderId: string;
  let itemId: string;
  let deliveryId: string;
  let rentalId: string;

  it('creates an unassigned delivery when the vendor confirms', async () => {
    ({ orderId, itemId } = await placePaidOrder(bedId, 12));
    await vendor.post(`/api/v1/vendor/bookings/${itemId}/confirm`);
    const d = await Delivery.findOne({ orderItem: itemId }).lean();
    expect(d).toMatchObject({ status: null, installation: false });
    deliveryId = String(d!._id);
    rentalId = String(d!.rental);
    const list = await vendor.get('/api/v1/vendor/deliveries?status=unassigned');
    expect(list.body.data.some((x: { _id: string }) => x._id === deliveryId)).toBe(true);
  });

  it('only lets the vendor assign their own (or platform) staff', async () => {
    expect((await vendor.post(`/api/v1/vendor/deliveries/${deliveryId}/assign`).send({ staffUserId: otherStaffUserId })).status).toBe(400);
    expect((await otherVendor.post(`/api/v1/vendor/deliveries/${deliveryId}/assign`).send({ staffUserId: otherStaffUserId })).status).toBe(404);
    const ok = await vendor.post(`/api/v1/vendor/deliveries/${deliveryId}/assign`).send({ staffUserId });
    expect(ok.status).toBe(200);
    expect((await Order.findById(orderId).lean())!.status).toBe('scheduled');
    expect((await Rental.findById(rentalId).lean())!.status).toBe('scheduled');
  });

  it('shows staff only their tasks, without prices', async () => {
    await Delivery.updateOne({ _id: deliveryId }, { $set: { scheduledDate: today() } });
    const t = await staff.get('/api/v1/delivery/tasks?scope=today');
    expect(t.body.data.deliveries).toHaveLength(1);
    const task = JSON.stringify(t.body.data.deliveries[0]);
    expect(task).toContain('Riya Shah');
    expect(task).not.toMatch(/Paise|payable|commission/i);
    expect((await otherStaff.get(`/api/v1/delivery/deliveries/${deliveryId}`)).status).toBe(404);
    expect((await otherStaff.post(`/api/v1/delivery/deliveries/${deliveryId}/status`).send({ status: 'accepted' })).status).toBe(404);
  });

  it('enforces the delivery status order and proof of delivery', async () => {
    expect((await staff.post(`/api/v1/delivery/deliveries/${deliveryId}/status`).send({ status: 'delivered' })).status).toBe(422);
    for (const status of ['accepted', 'on_the_way', 'arrived']) expect((await staff.post(`/api/v1/delivery/deliveries/${deliveryId}/status`).send({ status })).status).toBe(200);
    expect((await staff.post(`/api/v1/delivery/deliveries/${deliveryId}/status`).send({ status: 'delivered', customerName: 'Riya' })).status).toBe(400); // no photo
    const done = await staff.post(`/api/v1/delivery/deliveries/${deliveryId}/status`).send({ status: 'delivered', photos: [await photo(staff)], customerName: 'Riya Shah' });
    expect(done.status).toBe(200);
  });

  it('activates the rental from the actual delivery date', async () => {
    const r = await Rental.findById(rentalId).lean();
    expect(r!.status).toBe('active');
    expect(formatDateOnly(r!.startDate)).toBe(formatDateOnly(today()));
    expect(formatDateOnly(r!.endDate)).toBe(formatDateOnly(addMonths(today(), 12)));
    expect((await InventoryUnit.findById(r!.unit).lean())!.status).toBe('rented');
    expect((await Order.findById(orderId).lean())!.status).toBe('delivered');
    expect(await Notification.exists({ type: 'rental_activated', user: r!.customer })).toBeTruthy();

    const detail = await customer.agent.get(`/api/v1/rentals/${rentalId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.timeline.map((e: { toStatus: string }) => e.toStatus)).toEqual(['pending', 'confirmed', 'scheduled', 'active']);
    expect(detail.body.data.delivery.customerConfirmation.name).toBe('Riya Shah');
    expect((await otherVendor.get(`/api/v1/vendor/rentals/${rentalId}`)).status).toBe(404);
  });

  it('Workflow 3: extension request → vendor approval → new end date', async () => {
    const q = await customer.agent.get(`/api/v1/rentals/${rentalId}/extension-quote?months=3`);
    expect(q.status).toBe(200);
    expect(q.body.data).toMatchObject({ monthlyRentPaise: 89900, additionalRentPaise: 89900 * 3 }); // 15-month total → 12-month plan rate
    expect((await customer.agent.get(`/api/v1/rentals/${rentalId}/extension-quote?months=7`)).status).toBe(422); // over the 6-month cap

    const req = await customer.agent.post(`/api/v1/rentals/${rentalId}/extensions`).send({ months: 3 });
    expect(req.status).toBe(201);
    expect((await customer.agent.post(`/api/v1/rentals/${rentalId}/extensions`).send({ months: 1 })).status).toBe(409); // one pending request at a time
    expect((await Rental.findById(rentalId).lean())!.status).toBe('extension_requested');
    expect((await vendor.post(`/api/v1/vendor/extensions/${req.body.data._id}/reject`).send({})).status).toBe(400);
    const ok = await vendor.post(`/api/v1/vendor/extensions/${req.body.data._id}/approve`);
    expect(ok.status).toBe(200);

    const r = await Rental.findById(rentalId).lean();
    expect(r).toMatchObject({ status: 'active', tenureMonths: 15, extendedMonths: 3 });
    expect(formatDateOnly(r!.endDate)).toBe(formatDateOnly(addMonths(addMonths(today(), 12), 3)));
    expect(formatDateOnly((await Reservation.findById(r!.reservation).lean())!.end)).toBe(formatDateOnly(r!.endDate));
  });

  it('refuses an extension when the unit is booked right after', async () => {
    const r = await Rental.findById(rentalId).lean();
    await Reservation.create({ unit: r!.unit, product: r!.product, kind: 'rental', start: addDays(r!.endDate, 5), end: addDays(r!.endDate, 95), status: 'active' });
    const q = await customer.agent.post(`/api/v1/rentals/${rentalId}/extensions`).send({ months: 1 });
    expect(q.status).toBe(409);
    await Reservation.deleteOne({ unit: r!.unit, start: addDays(r!.endDate, 5) });
  });

  it('bills month 2 and records commission when it is paid', async () => {
    // Fast-forward: month 2 starts in two days.
    await Rental.updateOne({ _id: rentalId }, { $set: { startDate: addDays(addMonths(today(), -1), 2) } });
    expect(await generateMonthlyBills()).toBe(1);
    expect(await generateMonthlyBills()).toBe(0); // idempotent
    const bill = await Payment.findOne({ rental: rentalId, purpose: 'monthly_rent' }).lean();
    expect(bill).toMatchObject({ billingMonth: 2, amountPaise: 89900 + percentOf(89900, 1800), taxPaise: percentOf(89900, 1800), status: 'pending' });
    const paid = await customer.agent.post(`/api/v1/payments/${bill!._id}/mock/confirm`).send({ outcome: 'success' });
    expect(paid.status).toBe(200);
    expect(paid.body.data.simulated).toBe(true);
    expect(await Commission.findOne({ payment: bill!._id }).lean()).toMatchObject({ grossPaise: 89900, commissionPaise: percentOf(89900, 1500) });
    await Rental.updateOne({ _id: rentalId }, { $set: { startDate: today() } });
  });

  it('Workflow 4: late return → pickup → clean inspection → deposit refund minus late fee', async () => {
    // The rental ended 10 days ago and is returned late.
    const r0 = await Rental.findById(rentalId).lean();
    const pastEnd = addDays(today(), -10);
    await Rental.updateOne({ _id: rentalId }, { $set: { endDate: pastEnd } });
    await Reservation.updateOne({ _id: r0!.reservation }, { $set: { end: pastEnd } });

    const pickupId = await collect(rentalId);
    expect((await Rental.findById(rentalId).lean())!.status).toBe('inspection_pending');
    expect((await InventoryUnit.findById(r0!.unit).lean())!.status).toBe('inspection');

    const insp = await staff.post(`/api/v1/delivery/pickups/${pickupId}/inspection`).send({ checklist: CHECKLIST, conditionGrade: 'good', damageFound: false });
    expect(insp.status, JSON.stringify(insp.body)).toBe(200);
    // late days = 10 − 3 grace = 7; fee/day = 5% of ₹899 = ₹44.95
    const lateFee = 7 * percentOf(89900, 500);
    expect(insp.body.data.settlement).toMatchObject({ refundPaise: 300000 - lateFee, depositStatus: 'partially_refunded', balanceDuePaise: 0 });

    const r = await Rental.findById(rentalId).lean();
    expect(r).toMatchObject({ status: 'completed', depositStatus: 'partially_refunded', depositRefundedPaise: 300000 - lateFee });
    expect(r!.settlement).toMatchObject({ lateDays: 7, lateFeePaise: lateFee });
    expect((await InventoryUnit.findById(r!.unit).lean())!.status).toBe('available');
    expect((await Reservation.findById(r!.reservation).lean())!.status).toBe('completed');
    expect((await Order.findById(orderId).lean())!.status).toBe('completed');
    const refund = await Refund.findOne({ rental: rentalId, kind: 'deposit' }).lean();
    expect(refund!.deductions).toEqual([expect.objectContaining({ reason: 'Late return (7 days)', amountPaise: lateFee })]);
  });
});

describe('damage claim → dispute → authorised deduction', () => {
  let rentalId: string;
  let pickupId: string;
  let claimId: string;

  it('opens a claim at inspection without touching the deposit', async () => {
    const { itemId } = await placePaidOrder(washerId, 6);
    rentalId = await deliver(itemId);
    pickupId = await collect(rentalId); // early return (ends in 6 months), fee 50% of ₹799
    expect((await vendor.post(`/api/v1/vendor/pickups/${pickupId}/inspection`).send({ checklist: CHECKLIST, conditionGrade: 'damaged', damageFound: true })).status).toBe(400); // photos + estimate required
    const r = await vendor.post(`/api/v1/vendor/pickups/${pickupId}/inspection`).send({
      checklist: [{ item: 'Drum', ok: false, note: 'Dent on the drum' }],
      conditionGrade: 'damaged',
      damageFound: true,
      notes: 'Drum dented',
      photos: [await photo(vendor, 'damage')],
      estimatedDamagePaise: 200000,
    });
    expect(r.status).toBe(200);
    expect(r.body.data.settled).toBe(false);
    claimId = r.body.data.damageClaim._id;
    const rental = await Rental.findById(rentalId).lean();
    expect(rental!.status).toBe('inspection_pending');
    expect(rental!.depositStatus).toBe('held');
    expect((await InventoryUnit.findById(rental!.unit).lean())!.status).toBe('damaged');
    expect(await Refund.exists({ rental: rentalId, kind: 'deposit' })).toBeNull();
  });

  it('an admin decision alone deducts nothing', async () => {
    expect((await customer.agent.post(`/api/v1/damage-claims/${claimId}/accept`)).status).toBe(422); // not reviewed yet
    expect((await admin.post(`/api/v1/admin/damage-claims/${claimId}/decide`).send({ approvedPaise: 250000, note: 'too much' })).status).toBe(400);
    const d = await admin.post(`/api/v1/admin/damage-claims/${claimId}/decide`).send({ approvedPaise: 150000, note: 'Repair quote verified' });
    expect(d.status).toBe(200);
    expect(d.body.data.claim.status).toBe('partially_approved');
    expect(d.body.data.settlement).toBeNull();
    expect((await DamageClaim.findById(claimId).lean())!.deductionAuthorizedAt).toBeUndefined();
    expect(await Refund.exists({ rental: rentalId, kind: 'deposit' })).toBeNull();
  });

  it('the customer disputes; the admin resolution authorises the final amount', async () => {
    const disp = await customer.agent.post(`/api/v1/damage-claims/${claimId}/dispute`).send({ subject: 'Dent was there at delivery', description: 'The dent is visible in my delivery photos from day one.' });
    expect(disp.status).toBe(201);
    expect((await Rental.findById(rentalId).lean())!.status).toBe('disputed');
    const disputeId = disp.body.data.dispute._id;
    expect((await admin.post(`/api/v1/admin/disputes/${disputeId}/resolve`).send({ resolution: 'Partly pre-existing' })).status).toBe(400); // amount required

    const res = await admin.post(`/api/v1/admin/disputes/${disputeId}/resolve`).send({ resolution: 'Partly pre-existing; customer pays half of the repair', decidedPaise: 100000 });
    expect(res.status).toBe(200);
    const earlyFee = percentOf(79900, 5000);
    expect(res.body.data.settlement).toMatchObject({ refundPaise: 200000 - earlyFee - 100000, depositStatus: 'partially_refunded' });
    const claim = await DamageClaim.findById(claimId).lean();
    expect(claim).toMatchObject({ status: 'settled', approvedPaise: 100000, deductionAuthorizedBy: 'dispute_resolution' });
    expect((await Dispute.findById(disputeId).lean())!.status).toBe('resolved');
    const r = await Rental.findById(rentalId).lean();
    expect(r!.status).toBe('completed');
    expect((await InventoryUnit.findById(r!.unit).lean())!.status).toBe('damaged'); // stays out of stock until repaired
    const events = await RentalEvent.find({ rental: rentalId }).sort({ createdAt: 1 }).lean();
    expect(events.map((e) => e.type)).toEqual(expect.arrayContaining(['damage_reported', 'disputed', 'dispute_resolved', 'settled']));
  });
});

describe('vendor settlements', () => {
  it('generates a monthly settlement from commissions and retained fees, then locks it once paid', async () => {
    const period = new Date().toISOString().slice(0, 7);
    const gen = await admin.post('/api/v1/admin/settlements/generate').send({ period });
    expect(gen.status).toBe(200);
    const s = gen.body.data.find((x: { vendor: string }) => x.vendor);
    const comm = await Commission.find({ vendor: s.vendor, period }).lean();
    const fees = (await Refund.find({ kind: 'deposit' }).lean()).flatMap((r) => r.deductions).reduce((a, d) => a + d.amountPaise, 0);
    expect(s.netPayablePaise).toBe(comm.reduce((a, c) => a + c.netVendorPaise, 0) + fees);
    expect(s.commissionPaise).toBe(comm.reduce((a, c) => a + c.commissionPaise, 0));

    // Re-running while pending gives the same numbers (no double counting).
    const again = await admin.post('/api/v1/admin/settlements/generate').send({ period });
    expect(again.body.data.find((x: { _id: string }) => x._id === s._id).netPayablePaise).toBe(s.netPayablePaise);

    expect((await admin.post(`/api/v1/admin/settlements/${s._id}/mark-paid`).send({ reference: 'NEFT-123456' })).status).toBe(200);
    expect((await VendorSettlement.findById(s._id).lean())!.status).toBe('paid');
    expect((await vendor.get('/api/v1/vendor/settlements')).body.data[0]).toMatchObject({ status: 'paid', reference: 'NEFT-123456' });
    expect((await vendor.post(`/api/v1/admin/settlements/${s._id}/mark-paid`).send({ reference: 'x' })).status).toBe(403);
  });

  it('reports vendor revenue for the month', async () => {
    const r = await vendor.get('/api/v1/vendor/revenue');
    expect(r.status).toBe(200);
    expect(r.body.data.grossPaise).toBeGreaterThan(0);
    expect(r.body.data.netPaise).toBe(r.body.data.grossPaise - r.body.data.commissionPaise);
  });
});

describe('delivery reschedule', () => {
  it('moves the delivery to a new date and slot, freeing the old slot place', async () => {
    const { itemId } = await placePaidOrder(bedId, 6);
    expect((await vendor.post(`/api/v1/vendor/bookings/${itemId}/confirm`)).status).toBe(200);
    const d0 = await Delivery.findOne({ orderItem: itemId }).lean();
    expect((await vendor.post(`/api/v1/vendor/deliveries/${d0!._id}/assign`).send({ staffUserId })).status).toBe(200);

    const oldDate = formatDateOnly(d0!.scheduledDate);
    const remaining = async (date: string, slotId: string) =>
      (await request(app).get(`/api/v1/time-slots?city=${ahmedabad}&date=${date}`)).body.data.slots.find((s: { _id: string }) => s._id === slotId).remaining as number;
    const oldBefore = await remaining(oldDate, String(d0!.slot));

    const newDate = deliveryDate(8);
    const slots = (await request(app).get(`/api/v1/time-slots?city=${ahmedabad}&date=${newDate}`)).body.data.slots;
    const newSlot = slots[1];
    const newBefore = await remaining(newDate, newSlot._id);

    expect((await otherVendor.post(`/api/v1/vendor/deliveries/${d0!._id}/reschedule`).send({ date: newDate, slotId: newSlot._id })).status).toBe(404);
    expect((await vendor.post(`/api/v1/vendor/deliveries/${d0!._id}/reschedule`).send({ date: formatDateOnly(addDays(today(), -1)), slotId: newSlot._id })).status).toBeGreaterThanOrEqual(400);

    const r = await vendor.post(`/api/v1/vendor/deliveries/${d0!._id}/reschedule`).send({ date: newDate, slotId: newSlot._id });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const d = await Delivery.findById(d0!._id).lean();
    expect(formatDateOnly(d!.scheduledDate)).toBe(newDate);
    expect(d).toMatchObject({ status: 'assigned', slotLabel: newSlot.label });
    expect(d!.history.at(-1)).toMatchObject({ status: 'rescheduled', note: `${oldDate} → ${newDate}` });
    expect(await remaining(oldDate, String(d0!.slot))).toBe(oldBefore + 1);
    expect(await remaining(newDate, newSlot._id)).toBe(newBefore - 1);
    expect(await Notification.exists({ user: d!.customer, title: 'Delivery rescheduled' })).toBeTruthy();

    // Once the driver is on the way it can no longer be moved.
    await Delivery.updateOne({ _id: d0!._id }, { $set: { scheduledDate: today() } });
    for (const status of ['accepted', 'on_the_way']) expect((await staff.post(`/api/v1/delivery/deliveries/${d0!._id}/status`).send({ status })).status).toBe(200);
    expect((await vendor.post(`/api/v1/vendor/deliveries/${d0!._id}/reschedule`).send({ date: newDate, slotId: newSlot._id })).status).toBe(422);
  });
});

describe('customer accepts a damage claim larger than the deposit', () => {
  it('deducts with consent, refunds nothing and bills the balance', async () => {
    const { itemId } = await placePaidOrder(washerId, 6);
    const rentalId = await deliver(itemId);
    const pickupId = await collect(rentalId); // early return: fee 50% of ₹799
    const insp = await vendor.post(`/api/v1/vendor/pickups/${pickupId}/inspection`).send({
      checklist: [{ item: 'Drum', ok: false, note: 'Drum cracked' }],
      conditionGrade: 'damaged',
      damageFound: true,
      notes: 'Drum cracked, motor noisy',
      photos: [await photo(vendor, 'damage')],
      estimatedDamagePaise: 300000,
    });
    expect(insp.status, JSON.stringify(insp.body)).toBe(200);
    const claimId = insp.body.data.damageClaim._id;

    // Other customers cannot act on this claim.
    await createUser('customer', 'other@life.test');
    const other = await loginAgent(app, 'other@life.test');
    expect((await other.post(`/api/v1/damage-claims/${claimId}/accept`)).status).toBe(404);

    expect((await admin.post(`/api/v1/admin/damage-claims/${claimId}/decide`).send({ approvedPaise: 250000, note: 'Drum replacement quote' })).status).toBe(200);
    const acc = await customer.agent.post(`/api/v1/damage-claims/${claimId}/accept`);
    expect(acc.status, JSON.stringify(acc.body)).toBe(200);

    const earlyFee = percentOf(79900, 5000);
    const balance = earlyFee + 250000 - 200000;
    expect(acc.body.data.settlement).toMatchObject({ refundPaise: 0, balanceDuePaise: balance, depositStatus: 'forfeited' });
    expect(await DamageClaim.findById(claimId).lean()).toMatchObject({ status: 'settled', deductionAuthorizedBy: 'customer_consent' });
    expect((await customer.agent.post(`/api/v1/damage-claims/${claimId}/accept`)).status).toBe(422); // already settled

    const r = await Rental.findById(rentalId).lean();
    expect(r).toMatchObject({ status: 'completed', depositStatus: 'forfeited', depositRefundedPaise: 0 });
    expect((await InventoryUnit.findById(r!.unit).lean())!.status).toBe('damaged');
    const refund = await Refund.findOne({ rental: rentalId, kind: 'deposit' }).lean();
    expect(refund).toMatchObject({ amountPaise: 0, grossPaise: 200000 });

    const bill = await Payment.findOne({ rental: rentalId, purpose: 'damage' }).lean();
    expect(bill).toMatchObject({ amountPaise: balance, status: 'pending', isSimulated: true });
    const paid = await customer.agent.post(`/api/v1/payments/${bill!._id}/mock/confirm`).send({ outcome: 'success' });
    expect(paid.status, JSON.stringify(paid.body)).toBe(200);
    expect((await Payment.findById(bill!._id).lean())!.status).toBe('successful');
  });
});
