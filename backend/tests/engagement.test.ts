import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { Types } from 'mongoose';
import type { Express } from 'express';
import type TestAgent from 'supertest/lib/agent';
import { cityId, createUser, loginAgent, setupTestApp, teardownTestApp } from './helpers';
import { addDays, addMonths, todayIST } from '../src/utils/dates';
import { percentOf } from '../src/utils/money';
import { sentMailForTests } from '../src/utils/mailer';
import { InventoryUnit } from '../src/modules/inventory/inventory.models';
import { Rental } from '../src/modules/rentals/rental.models';
import { Product } from '../src/modules/catalog/catalog.models';
import { Notification } from '../src/modules/engagement/engagement.models';
import { User } from '../src/modules/users/user.models';

let app: Express;
let admin: TestAgent;
let vendor: TestAgent;
let vendorId: string;
let staff: TestAgent;
let staffUserId: string;
let renter: TestAgent; // has an active rental
let stranger: TestAgent; // no rentals
let renterId: string;
let ahmedabad: string;
let category: string;
const products: Record<string, { id: string; slug: string }> = {};
let rentalId: string;

const PNG = Buffer.from(
  '89504E470D0A1A0A0000000D49484452000000010000000108060000001F15C4890000000D4944415478DA6364F8CF000000040001FD4B0E1A0000000049454E44AE426082',
  'hex',
);

async function makeProduct(name: string, rent: number) {
  const img = (await vendor.post('/api/v1/uploads/images').field('purpose', 'products').attach('images', PNG, { filename: 'p.png', contentType: 'image/png' })).body.data[0];
  const c = await vendor.post('/api/v1/vendor/products').send({ name, description: `${name}: quality checked before every delivery.`, category, depositPaise: 100000, images: [img] });
  const id = c.body.data._id;
  await vendor.put(`/api/v1/vendor/products/${id}/plans`).send({ plans: [{ tenureMonths: 6, monthlyRentPaise: rent }, { tenureMonths: 12, monthlyRentPaise: rent - 10000 }] });
  await vendor.post(`/api/v1/vendor/products/${id}/submit`);
  await admin.post(`/api/v1/admin/products/${id}/approve`).send({});
  await vendor.post('/api/v1/vendor/inventory').send({ product: id, count: 3, prefix: name.replace(/[^A-Z]/gi, '').slice(0, 6).toUpperCase() });
  products[name] = { id, slug: c.body.data.slug };
  return id;
}

beforeAll(async () => {
  app = await setupTestApp();
  ahmedabad = await cityId();
  await createUser('admin', 'admin@eng.test');
  admin = await loginAgent(app, 'admin@eng.test');

  vendor = request.agent(app);
  await vendor.post('/api/v1/auth/vendor-register').send({ name: 'Vee', email: 'v@eng.test', phone: '9844400001', password: 'Vendor2026', business: { businessType: 'both', businessName: 'Comfy Homes', address: { line1: 'X', city: ahmedabad, postalCode: '380009' }, serviceAreas: [ahmedabad] } });
  vendorId = (await vendor.get('/api/v1/auth/me')).body.data.vendor.id;
  await admin.post(`/api/v1/admin/vendors/${vendorId}/approve`).send({});
  category = (await admin.post('/api/v1/categories').send({ name: 'Eng Cat', group: 'furniture' })).body.data._id;
  await makeProduct('Oak Bed', 99900);
  await makeProduct('Memory Mattress', 49900);
  await makeProduct('Sofa Bed', 89900);

  const st = await vendor.post('/api/v1/vendor/staff').send({ name: 'Tech Tara', email: 'tech@eng.test', phone: '9844400009', password: 'Staff2026ok' });
  staffUserId = st.body.data.user._id;
  staff = await loginAgent(app, 'tech@eng.test', 'Staff2026ok');

  await createUser('customer', 'renter@eng.test');
  renter = await loginAgent(app, 'renter@eng.test');
  renterId = String((await User.findOne({ email: 'renter@eng.test' }).lean())!._id);
  await createUser('customer', 'stranger@eng.test');
  stranger = await loginAgent(app, 'stranger@eng.test');

  // An active rental of the Oak Bed for the renter (the order flow itself is covered by booking/lifecycle tests).
  const unit = await InventoryUnit.findOne({ product: products['Oak Bed'].id }).lean();
  await InventoryUnit.updateOne({ _id: unit!._id }, { $set: { status: 'rented' } });
  const r = await Rental.create({
    rentalNumber: 'RN-TEST-000001', order: new Types.ObjectId(), orderItem: new Types.ObjectId(), customer: renterId, vendor: vendorId, product: products['Oak Bed'].id,
    unit: unit!._id, reservation: new Types.ObjectId(), status: 'active', tenureMonths: 6, startDate: todayIST(), endDate: addMonths(todayIST(), 6), monthlyRentPaise: 99900, depositPaise: 100000, depositStatus: 'held',
  });
  rentalId = String(r._id);
});
afterAll(teardownTestApp);

describe('Workflow 5: maintenance ticket', () => {
  let ticketId: string;

  it('lets only the renter raise a ticket on a rental they have', async () => {
    expect((await stranger.post('/api/v1/maintenance').send({ rentalId, category: 'not_working', description: 'Something is broken here' })).status).toBe(404);
    expect((await renter.post('/api/v1/maintenance').send({ rentalId, category: 'broken', description: 'Something is broken here' })).status).toBe(400);
    const r = await renter.post('/api/v1/maintenance').send({ rentalId, category: 'damage', description: 'One slat of the bed frame has cracked', preferredDate: undefined });
    expect(r.status).toBe(201);
    expect(r.body.data).toMatchObject({ status: 'open', ticketNumber: expect.stringMatching(/^MT-/) });
    ticketId = r.body.data._id;
    const vendorUser = await User.findOne({ email: 'v@eng.test' }).lean();
    expect(await Notification.exists({ user: vendorUser!._id, type: 'maintenance_update' })).toBeTruthy();
  });

  it('vendor assigns a technician; the technician sees only assigned tickets', async () => {
    expect((await staff.get(`/api/v1/delivery/maintenance/${ticketId}`)).status).toBe(404);
    expect((await vendor.post(`/api/v1/vendor/maintenance/${ticketId}/status`).send({ status: 'assigned' })).status).toBe(400);
    const a = await vendor.post(`/api/v1/vendor/maintenance/${ticketId}/status`).send({ status: 'assigned', assigneeUserId: staffUserId, message: 'Tara will visit tomorrow' });
    expect(a.status).toBe(200);
    const mine = await staff.get('/api/v1/delivery/maintenance');
    expect(mine.body.data).toHaveLength(1);
    const detail = await staff.get(`/api/v1/delivery/maintenance/${ticketId}`);
    expect(detail.status).toBe(200);
    expect((await staff.post(`/api/v1/delivery/maintenance/${ticketId}/status`).send({ status: 'rejected', message: 'no' })).status).toBe(403);
  });

  it('moves through work, a customer question and resolution', async () => {
    expect((await staff.post(`/api/v1/delivery/maintenance/${ticketId}/status`).send({ status: 'resolved', resolution: 'Fixed it already' })).status).toBe(422); // must start work first
    expect((await staff.post(`/api/v1/delivery/maintenance/${ticketId}/status`).send({ status: 'in_progress' })).status).toBe(200);
    expect((await staff.post(`/api/v1/delivery/maintenance/${ticketId}/status`).send({ status: 'waiting_for_customer' })).status).toBe(400);
    expect((await staff.post(`/api/v1/delivery/maintenance/${ticketId}/status`).send({ status: 'waiting_for_customer', message: 'Is the crack on the left or right side?' })).status).toBe(200);
    const reply = await renter.post(`/api/v1/maintenance/${ticketId}/responses`).send({ message: 'Left side, near the headboard' });
    expect(reply.body.data.status).toBe('in_progress');
    const done = await staff.post(`/api/v1/delivery/maintenance/${ticketId}/status`).send({ status: 'resolved', resolution: 'Replaced the cracked slat' });
    expect(done.status).toBe(200);
    expect(await Notification.exists({ user: renterId, type: 'maintenance_update', title: /resolved/ })).toBeTruthy();
  });

  it('the customer confirms the fix and the ticket closes', async () => {
    const c = await renter.post(`/api/v1/maintenance/${ticketId}/close`).send({ satisfied: true });
    expect(c.body.data.status).toBe('closed');
    const t = await renter.get(`/api/v1/maintenance/${ticketId}`);
    expect(t.body.data.responses.length).toBeGreaterThanOrEqual(5);
    expect((await renter.post(`/api/v1/maintenance/${ticketId}/responses`).send({ message: 'thanks' })).status).toBe(422);
  });
});

describe('password reset', () => {
  it('emails a single-use link and never reveals whether the email exists', async () => {
    const unknown = await request(app).post('/api/v1/auth/forgot-password').send({ email: 'nobody@eng.test' });
    const known = await request(app).post('/api/v1/auth/forgot-password').send({ email: 'renter@eng.test' });
    expect(unknown.status).toBe(200);
    expect(known.body).toEqual(unknown.body);
    const mail = sentMailForTests.filter((m) => m.to === 'renter@eng.test').pop()!;
    const token = decodeURIComponent(mail.text.match(/token=([^\s]+)/)![1]);

    expect((await request(app).post('/api/v1/auth/reset-password').send({ token, password: 'weak' })).status).toBe(400);
    expect((await request(app).post('/api/v1/auth/reset-password').send({ token, password: 'BrandNew2026' })).status).toBe(200);
    expect((await request(app).post('/api/v1/auth/reset-password').send({ token, password: 'Another2026x' })).status).toBe(400); // used
    expect((await request(app).post('/api/v1/auth/login').send({ email: 'renter@eng.test', password: 'BrandNew2026' })).status).toBe(200);
    expect((await renter.post('/api/v1/auth/refresh')).status).toBe(401); // old sessions revoked
    renter = await loginAgent(app, 'renter@eng.test', 'BrandNew2026');
  });
});

describe('reviews', () => {
  it('publishes verified-rental reviews immediately and updates ratings', async () => {
    const e = await renter.get(`/api/v1/reviews/eligibility/${products['Oak Bed'].id}`);
    expect(e.body.data).toMatchObject({ canReview: true, verified: true });
    const r = await renter.post('/api/v1/reviews').send({ productId: products['Oak Bed'].id, rating: 5, title: 'Sturdy and comfortable', body: 'Delivery was on time.' });
    expect(r.status).toBe(201);
    expect(r.body.data).toMatchObject({ isVerified: true, status: 'published' });
    expect((await renter.post('/api/v1/reviews').send({ productId: products['Oak Bed'].id, rating: 4 })).status).toBe(409);
    expect((await Product.findById(products['Oak Bed'].id).lean())).toMatchObject({ ratingAvg: 5, ratingCount: 1 });
  });

  it('holds unverified reviews for moderation', async () => {
    const r = await stranger.post('/api/v1/reviews').send({ productId: products['Oak Bed'].id, rating: 1, title: 'Never rented, just angry' });
    expect(r.body.data).toMatchObject({ isVerified: false, status: 'pending' });
    let pub = await request(app).get(`/api/v1/reviews/product/${products['Oak Bed'].slug}`);
    expect(pub.body.data.items).toHaveLength(1);
    expect(pub.body.data.summary).toMatchObject({ average: 5, count: 1 });

    const queue = await admin.get('/api/v1/admin/reviews?status=pending');
    expect(queue.body.data).toHaveLength(1);
    await admin.post(`/api/v1/admin/reviews/${r.body.data._id}/publish`).send({});
    pub = await request(app).get(`/api/v1/reviews/product/${products['Oak Bed'].slug}`);
    expect(pub.body.data.summary).toMatchObject({ average: 3, count: 2, breakdown: { 5: 1, 1: 1 } });
    expect(pub.body.data.items.every((i: { customer: { name: string } }) => /^\S+( \S\.)?$/.test(i.customer.name))).toBe(true); // first name + initial only

    await admin.post(`/api/v1/admin/reviews/${r.body.data._id}/hide`).send({ note: 'Not a renter' });
    expect((await Product.findById(products['Oak Bed'].id).lean())!.ratingCount).toBe(1);
    expect((await stranger.post('/api/v1/admin/reviews/x/publish')).status).toBe(403);
  });
});

describe('wishlist and recommendations', () => {
  it('saves and removes products', async () => {
    expect((await stranger.post('/api/v1/wishlist').send({ productId: new Types.ObjectId().toString() })).status).toBe(404);
    expect((await stranger.post('/api/v1/wishlist').send({ productId: products['Sofa Bed'].id })).status).toBe(201);
    expect((await stranger.post('/api/v1/wishlist').send({ productId: products['Sofa Bed'].id })).status).toBe(201); // idempotent
    expect((await stranger.get('/api/v1/wishlist/ids')).body.data).toEqual([products['Sofa Bed'].id]);
    const list = await stranger.get('/api/v1/wishlist');
    expect(list.body.data[0]).toMatchObject({ available: true, product: { name: 'Sofa Bed' } });
  });

  it('recommends from the same category, excluding what is already saved', async () => {
    const anon = await request(app).get('/api/v1/recommendations');
    expect(anon.body.data.basis).toBe('popular');
    const mine = await stranger.get('/api/v1/recommendations');
    expect(mine.body.data.basis).toBe('personal');
    const names = mine.body.data.items.map((p: { name: string }) => p.name);
    expect(names).not.toContain('Sofa Bed');
    expect(names).toEqual(expect.arrayContaining(['Oak Bed', 'Memory Mattress']));
    await stranger.delete(`/api/v1/wishlist/${products['Sofa Bed'].id}`);
    expect((await stranger.get('/api/v1/wishlist/ids')).body.data).toEqual([]);
  });
});

describe('room packages', () => {
  let pkgId: string;
  let pkgSlug: string;

  it('admin builds a bedroom package with a bundle discount', async () => {
    expect((await admin.post('/api/v1/admin/packages').send({ name: 'One', kind: 'room', items: [{ product: products['Oak Bed'].id }] })).status).toBe(400); // needs 2+
    const r = await admin.post('/api/v1/admin/packages').send({
      name: 'Cosy Bedroom', kind: 'room', audience: 'professional', bundleDiscountBps: 1000,
      items: [{ product: products['Oak Bed'].id }, { product: products['Memory Mattress'].id }],
    });
    expect(r.status).toBe(201);
    pkgId = r.body.data._id;
    pkgSlug = r.body.data.slug;
  });

  it('prices the package per tenure and lists it publicly', async () => {
    const d = await request(app).get(`/api/v1/packages/${pkgSlug}`);
    expect(d.status).toBe(200);
    const six = d.body.data.options.find((o: { tenureMonths: number }) => o.tenureMonths === 6);
    const list = 99900 + 49900;
    const discounted = 99900 - percentOf(99900, 1000) + (49900 - percentOf(49900, 1000));
    expect(six).toMatchObject({ listMonthlyPaise: list, monthlyRentPaise: discounted, bundleSavingsPaise: list - discounted });
    const all = await request(app).get('/api/v1/packages?kind=room');
    expect(all.body.data[0]).toMatchObject({ name: 'Cosy Bedroom', fromMonthlyPaise: 89900 - percentOf(89900, 1000) + (39900 - percentOf(39900, 1000)) });
  });

  it('adds the whole package to the cart and drops the discount if an item is removed', async () => {
    const c = await stranger.post(`/api/v1/packages/${pkgId}/add-to-cart`).send({ tenureMonths: 6 });
    expect(c.status).toBe(200);
    expect(c.body.data.lines).toHaveLength(2);
    const bed = c.body.data.lines.find((l: { name: string }) => l.name === 'Oak Bed');
    expect(bed).toMatchObject({ packageName: 'Cosy Bedroom', monthlyRentPaise: 99900, effectiveMonthlyRentPaise: 99900 - percentOf(99900, 1000) });
    const again = await stranger.post(`/api/v1/packages/${pkgId}/add-to-cart`).send({ tenureMonths: 6 });
    expect(again.status, JSON.stringify(again.body)).toBe(200);
    expect(again.body.data.lines).toHaveLength(2); // no duplicates

    const mattress = again.body.data.lines.find((l: { name: string }) => l.name === 'Memory Mattress');
    const after = await stranger.delete(`/api/v1/cart/items/${mattress.key}`);
    const lone = after.body.data.lines[0];
    expect(lone.effectiveMonthlyRentPaise).toBe(99900);
    expect(lone.warnings[0]).toMatch(/bundle discount/);
    expect((await stranger.post(`/api/v1/packages/${pkgId}/add-to-cart`).send({ tenureMonths: 9 })).status).toBe(400);
  });

  it('carries the bundle price into the order and the rental', async () => {
    await stranger.delete('/api/v1/cart');
    await stranger.post(`/api/v1/packages/${pkgId}/add-to-cart`).send({ tenureMonths: 6 });
    const addr = await stranger.post('/api/v1/addresses').send({ fullName: 'S', phone: '9876500321', line1: '1 Park', city: ahmedabad, postalCode: '380015' });
    let d = addDays(todayIST(), 4);
    if (d.getUTCDay() === 0) d = addDays(d, 1);
    const date = d.toISOString().slice(0, 10);
    const slots = await request(app).get(`/api/v1/time-slots?city=${ahmedabad}&date=${date}`);
    const placed = await stranger.post('/api/v1/orders').send({ addressId: addr.body.data._id, deliveryDate: date, slotId: slots.body.data.slots[0]._id, acceptTerms: true });
    expect(placed.status, JSON.stringify(placed.body)).toBe(201);
    const discounted = 99900 - percentOf(99900, 1000) + (49900 - percentOf(49900, 1000));
    expect(placed.body.data.order.pricing.rentPaise).toBe(discounted);
    await stranger.post(`/api/v1/payments/${placed.body.data.payment.id}/mock/confirm`).send({ outcome: 'success' });
    const { OrderItem } = await import('../src/modules/commerce/commerce.models');
    const items = await OrderItem.find({ order: placed.body.data.order._id }).lean();
    expect(items.every((i) => String(i.package) === pkgId)).toBe(true);
    const bedItem = items.find((i) => i.monthlyRentPaise === 99900)!;
    expect(bedItem.effectiveMonthlyRentPaise).toBe(99900 - percentOf(99900, 1000));
    expect((await Rental.findOne({ orderItem: bedItem._id }).lean())!.monthlyRentPaise).toBe(99900 - percentOf(99900, 1000));
  });
});

describe('site content and announcements', () => {
  it('serves published FAQs and audience-targeted announcements', async () => {
    expect((await admin.post('/api/v1/admin/content/cms').send({ kind: 'faq', key: 'deposit-refund', title: 'When is my deposit refunded?', body: 'After pickup and inspection.' })).status).toBe(201);
    const faqs = await request(app).get('/api/v1/content/cms/faq');
    expect(faqs.body.data[0]).toMatchObject({ key: 'deposit-refund' });

    await admin.post('/api/v1/admin/content/announcements').send({ title: 'Vendor payout schedule', body: 'Payouts move to the 5th of each month.', audience: 'vendor', notifyUsers: true });
    expect((await renter.get('/api/v1/content/announcements')).body.data).toHaveLength(0);
    expect((await vendor.get('/api/v1/content/announcements')).body.data[0].title).toBe('Vendor payout schedule');
    const vendorUser = await User.findOne({ email: 'v@eng.test' }).lean();
    expect(await Notification.exists({ user: vendorUser!._id, type: 'announcement' })).toBeTruthy();
    expect((await renter.post('/api/v1/admin/content/cms').send({ kind: 'faq', key: 'x', title: 'x' })).status).toBe(403);
  });
});
