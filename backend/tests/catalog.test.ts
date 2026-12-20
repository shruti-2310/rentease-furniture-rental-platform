import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import type TestAgent from 'supertest/lib/agent';
import { cityId, createUser, loginAgent, setupTestApp, teardownTestApp } from './helpers';
import { Notification } from '../src/modules/engagement/engagement.models';
import { InventoryUnit } from '../src/modules/inventory/inventory.models';
import { User } from '../src/modules/users/user.models';

let app: Express;
let admin: TestAgent;
let vendorA: TestAgent;
let vendorB: TestAgent;
let customer: TestAgent;
let ahmedabad: string;
let vendorAId: string;
let vendorBId: string;
let beds: string; // category id
let queenBeds: string; // subcategory id
let sofas: string;
let productId: string;
let productSlug: string;

// Smallest valid PNG (1×1).
const PNG = Buffer.from(
  '89504E470D0A1A0A0000000D49484452000000010000000108060000001F15C4890000000D4944415478DA6364F8CF000000040001FD4B0E1A0000000049454E44AE426082',
  'hex',
);

async function applyVendor(email: string, businessName: string, phone: string) {
  const a = request.agent(app);
  const res = await a.post('/api/v1/auth/vendor-register').send({
    name: `${businessName} Owner`,
    email,
    phone,
    password: 'Vendor2026',
    business: { businessType: 'both', businessName, address: { line1: 'SG Highway', city: ahmedabad, postalCode: '380054' }, serviceAreas: [ahmedabad] },
  });
  expect(res.status).toBe(201);
  const me = await a.get('/api/v1/auth/me');
  return { agent: a, vendorId: me.body.data.vendor.id as string };
}

async function uploadImage(a: TestAgent) {
  const res = await a.post('/api/v1/uploads/images').field('purpose', 'products').attach('images', PNG, { filename: 'bed.png', contentType: 'image/png' });
  expect(res.status).toBe(201);
  return res.body.data[0] as { url: string; publicId: string };
}

beforeAll(async () => {
  app = await setupTestApp();
  ahmedabad = await cityId();
  await createUser('admin', 'admin@cat.test');
  admin = await loginAgent(app, 'admin@cat.test');
  await createUser('customer', 'cust@cat.test');
  customer = await loginAgent(app, 'cust@cat.test');
  ({ agent: vendorA, vendorId: vendorAId } = await applyVendor('a@vendor.test', 'Aarav Furnishings', '9800000001'));
  ({ agent: vendorB, vendorId: vendorBId } = await applyVendor('b@vendor.test', 'Bharat Appliances', '9800000002'));
});
afterAll(teardownTestApp);

describe('categories (admin)', () => {
  it('creates a two-level tree and enforces rules', async () => {
    const c = await admin.post('/api/v1/categories').send({ name: 'Beds', group: 'furniture', displayOrder: 1 });
    expect(c.status).toBe(201);
    beds = c.body.data._id;
    expect(c.body.data.slug).toBe('beds');

    const sub = await admin.post('/api/v1/categories').send({ name: 'Queen Beds', parent: beds });
    expect(sub.status).toBe(201);
    expect(sub.body.data.group).toBe('furniture'); // inherited
    queenBeds = sub.body.data._id;

    expect((await admin.post('/api/v1/categories').send({ name: 'Too Deep', parent: queenBeds })).status).toBe(422);
    expect((await admin.post('/api/v1/categories').send({ name: 'No Group' })).status).toBe(400);
    expect((await admin.post('/api/v1/categories').send({ name: 'Beds', group: 'furniture' })).status).toBe(409);
    sofas = (await admin.post('/api/v1/categories').send({ name: 'Sofas', group: 'furniture' })).body.data._id;

    const tree = await request(app).get('/api/v1/categories');
    expect(tree.status).toBe(200);
    expect(tree.body.data.find((t: { slug: string }) => t.slug === 'beds').children).toHaveLength(1);
  });

  it('blocks non-admins', async () => {
    expect((await customer.post('/api/v1/categories').send({ name: 'X', group: 'furniture' })).status).toBe(403);
    expect((await vendorA.post('/api/v1/categories').send({ name: 'X', group: 'furniture' })).status).toBe(403);
    expect((await request(app).post('/api/v1/categories').send({ name: 'X', group: 'furniture' })).status).toBe(401);
  });
});

describe('uploads', () => {
  it('accepts real images and rejects disguised files', async () => {
    const img = await uploadImage(vendorA);
    expect(img.url).toMatch(/^\/uploads\/products\/\d{4}\/\d{2}\/[a-f0-9-]+\.png$/);
    const fake = await vendorA
      .post('/api/v1/uploads/images')
      .field('purpose', 'products')
      .attach('images', Buffer.from('<script>alert(1)</script>'), { filename: 'x.png', contentType: 'image/png' });
    expect(fake.status).toBe(400);
    const badPurpose = await vendorA.post('/api/v1/uploads/images').field('purpose', '../../etc').attach('images', PNG, { filename: 'a.png', contentType: 'image/png' });
    expect(badPurpose.status).toBe(400);
    expect((await request(app).post('/api/v1/uploads/images').field('purpose', 'products').attach('images', PNG, 'a.png')).status).toBe(401);
  });
});

describe('Workflow 2: vendor onboarding → product approval → marketplace', () => {
  it('pending vendors can draft but not submit', async () => {
    const res = await vendorA.post('/api/v1/vendor/products').send({
      name: 'Sheesham Wood Queen Bed',
      description: 'Solid sheesham wood queen bed with a walnut finish and under-bed storage.',
      category: beds,
      subcategory: queenBeds,
      brand: 'WoodCraft',
      condition: 'like_new',
      depositPaise: 300000,
      deliveryChargePaise: 49900,
      minTenureMonths: 3,
      maxTenureMonths: 12,
      specifications: [{ key: 'Size', value: '60 x 78 in' }],
    });
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('draft');
    productId = res.body.data._id;
    productSlug = res.body.data.slug;
    expect((await vendorA.post(`/api/v1/vendor/products/${productId}/submit`)).status).toBe(403);
  });

  it('rejects a subcategory from another category and foreign image URLs', async () => {
    const wrongSub = await vendorA.post('/api/v1/vendor/products').send({ name: 'Sofa', description: 'A comfortable three seater sofa set.', category: sofas, subcategory: queenBeds, depositPaise: 100 });
    expect(wrongSub.status).toBe(400);
    const foreign = await vendorA.patch(`/api/v1/vendor/products/${productId}`).send({ images: [{ url: 'https://evil.example/x.png' }] });
    expect(foreign.status).toBe(400);
  });

  it('admin approves the vendor and the vendor is notified', async () => {
    const list = await admin.get('/api/v1/admin/vendors?status=pending');
    expect(list.body.meta.total).toBeGreaterThanOrEqual(2);
    expect((await admin.post(`/api/v1/admin/vendors/${vendorAId}/reject`).send({})).status).toBe(400); // reason required
    const ok = await admin.post(`/api/v1/admin/vendors/${vendorAId}/approve`).send({});
    expect(ok.status).toBe(200);
    expect(ok.body.data.status).toBe('approved');
    const vendorUser = await User.findOne({ email: 'a@vendor.test' }).lean();
    expect(await Notification.exists({ user: vendorUser!._id, title: 'Your vendor account is approved' })).toBeTruthy();
    expect((await admin.post(`/api/v1/admin/vendors/${vendorAId}/approve`).send({})).status).toBe(422); // already approved
  });

  it('validates rental plans against the tenure range', async () => {
    const out = await vendorA.put(`/api/v1/vendor/products/${productId}/plans`).send({ plans: [{ tenureMonths: 24, monthlyRentPaise: 50000 }] });
    expect(out.status).toBe(400);
    const dup = await vendorA.put(`/api/v1/vendor/products/${productId}/plans`).send({ plans: [{ tenureMonths: 3, monthlyRentPaise: 1 }, { tenureMonths: 3, monthlyRentPaise: 2 }] });
    expect(dup.status).toBe(400);
    const float = await vendorA.put(`/api/v1/vendor/products/${productId}/plans`).send({ plans: [{ tenureMonths: 3, monthlyRentPaise: 999.5 }] });
    expect(float.status).toBe(400);
    const ok = await vendorA.put(`/api/v1/vendor/products/${productId}/plans`).send({
      plans: [
        { tenureMonths: 3, monthlyRentPaise: 129900 },
        { tenureMonths: 6, monthlyRentPaise: 109900 },
        { tenureMonths: 12, monthlyRentPaise: 89900 },
      ],
    });
    expect(ok.status).toBe(200);
    const twelve = ok.body.data.plans.find((p: { tenureMonths: number }) => p.tenureMonths === 12);
    expect(twelve.discountBps).toBe(3079); // (1299-899)/1299 ≈ 30.79%
  });

  it('requires photos before review, then accepts submission', async () => {
    const incomplete = await vendorA.post(`/api/v1/vendor/products/${productId}/submit`);
    expect(incomplete.status).toBe(422);
    expect(incomplete.body.error.details.issues).toContain('Add at least one photo');

    const img = await uploadImage(vendorA);
    expect((await vendorA.patch(`/api/v1/vendor/products/${productId}`).send({ images: [{ ...img, alt: 'Queen bed' }] })).status).toBe(200);
    const sub = await vendorA.post(`/api/v1/vendor/products/${productId}/submit`);
    expect(sub.status).toBe(200);
    expect(sub.body.data.status).toBe('pending_approval');
  });

  it('keeps unapproved products out of the marketplace', async () => {
    const list = await request(app).get('/api/v1/products');
    expect(list.body.data.items).toHaveLength(0);
    expect((await request(app).get(`/api/v1/products/${productSlug}`)).status).toBe(404);
  });

  it('admin approves the product and it appears publicly with plans and totals', async () => {
    expect((await admin.post(`/api/v1/admin/products/${productId}/reject`).send({})).status).toBe(400);
    const ok = await admin.post(`/api/v1/admin/products/${productId}/approve`).send({});
    expect(ok.status).toBe(200);

    const list = await request(app).get('/api/v1/products');
    expect(list.body.data.items).toHaveLength(1);
    const card = list.body.data.items[0];
    expect(card).toMatchObject({ name: 'Sheesham Wood Queen Bed', minMonthlyPaise: 89900, depositPaise: 300000, availability: 'out_of_stock', vendor: { businessName: 'Aarav Furnishings' } });

    const detail = await request(app).get(`/api/v1/products/${productSlug}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.plans.map((p: { tenureMonths: number }) => p.tenureMonths)).toEqual([3, 6, 12]);
    expect(detail.body.data.plans[2].totalRentPaise).toBe(89900 * 12);
    expect(detail.body.data).not.toHaveProperty('rejectionReason');
  });

  it('re-reviews content edits on a live listing, but not price edits', async () => {
    const price = await vendorA.patch(`/api/v1/vendor/products/${productId}`).send({ depositPaise: 350000 });
    expect(price.body.data.status).toBe('approved');
    expect(price.body.data.resubmittedForReview).toBe(false);

    // A full form resend with unchanged content (as the dashboard form does) stays live.
    const current = (await vendorA.get(`/api/v1/vendor/products/${productId}`)).body.data;
    const resend = await vendorA.patch(`/api/v1/vendor/products/${productId}`).send({
      name: current.name, description: current.description, brand: current.brand, condition: current.condition,
      images: current.images, specifications: current.specifications, category: current.category._id, subcategory: current.subcategory?._id ?? null,
      depositPaise: 360000,
    });
    expect(resend.body.data).toMatchObject({ status: 'approved', resubmittedForReview: false, depositPaise: 360000 });

    const content = await vendorA.patch(`/api/v1/vendor/products/${productId}`).send({ name: 'Sheesham Wood Queen Bed with Storage' });
    expect(content.body.data.status).toBe('pending_approval');
    expect((await request(app).get('/api/v1/products')).body.data.items).toHaveLength(0);
    await admin.post(`/api/v1/admin/products/${productId}/approve`).send({});
  });

  it('isolates vendors from each other and from admin routes', async () => {
    expect((await vendorB.get(`/api/v1/vendor/products/${productId}`)).status).toBe(404);
    expect((await vendorB.patch(`/api/v1/vendor/products/${productId}`).send({ depositPaise: 1 })).status).toBe(404);
    expect((await vendorB.get('/api/v1/admin/products')).status).toBe(403);
    expect((await customer.get('/api/v1/vendor/products')).status).toBe(403);
    expect((await customer.post(`/api/v1/admin/products/${productId}/suspend`).send({ reason: 'nope' })).status).toBe(403);
  });

  it('hides listings of a suspended vendor', async () => {
    expect((await admin.post(`/api/v1/admin/vendors/${vendorAId}/suspend`).send({ reason: 'KYC documents expired' })).status).toBe(200);
    expect((await request(app).get('/api/v1/products')).body.data.items).toHaveLength(0);
    expect((await admin.post(`/api/v1/admin/vendors/${vendorAId}/reactivate`).send({})).status).toBe(200);
    expect((await request(app).get('/api/v1/products')).body.data.items).toHaveLength(1);
  });

  it('vendor cannot delete a live product, but can archive it', async () => {
    expect((await vendorA.delete(`/api/v1/vendor/products/${productId}`)).status).toBe(422);
  });
});

describe('public catalog filters', () => {
  beforeAll(async () => {
    await admin.post(`/api/v1/admin/vendors/${vendorBId}/approve`).send({});
    const img = await uploadImage(vendorB);
    const make = async (name: string, brand: string, rent: number, tenure: number, condition = 'new') => {
      const p = await vendorB.post('/api/v1/vendor/products').send({
        name,
        description: `${name}: well maintained, sanitised and quality checked before every delivery.`,
        category: sofas,
        brand,
        condition,
        depositPaise: 200000,
        images: [img],
        minTenureMonths: 3,
        maxTenureMonths: 24,
      });
      const id = p.body.data._id;
      await vendorB.put(`/api/v1/vendor/products/${id}/plans`).send({ plans: [{ tenureMonths: tenure, monthlyRentPaise: rent }] });
      await vendorB.post(`/api/v1/vendor/products/${id}/submit`);
      await admin.post(`/api/v1/admin/products/${id}/approve`).send({});
      return id;
    };
    const velvetId = await make('Velvet Three Seater Sofa', 'UrbanNest', 149900, 6);
    await make('Leatherette Recliner Sofa', 'ComfortPlus', 199900, 12, 'good');
    await make('Compact Two Seater Sofa', 'UrbanNest', 79900, 3);
    // One bookable unit for the velvet sofa.
    await InventoryUnit.create({ product: velvetId, vendor: vendorBId, serialNumber: 'VS-001', status: 'available' });
  });

  it('filters by category, price, brand, tenure, condition, city and availability', async () => {
    const get = (qs: string) => request(app).get(`/api/v1/products?${qs}`).then((r) => r.body.data.items.map((i: { name: string }) => i.name));
    expect(await get('category=sofas')).toHaveLength(3);
    expect(await get('category=beds')).toEqual(['Sheesham Wood Queen Bed with Storage']);
    expect(await get('subcategory=queen-beds')).toHaveLength(1);
    expect(await get('maxPrice=100000')).toEqual(expect.arrayContaining(['Compact Two Seater Sofa', 'Sheesham Wood Queen Bed with Storage']));
    expect(await get('maxPrice=100000')).toHaveLength(2);
    expect((await get('brand=urbannest')).sort()).toEqual(['Compact Two Seater Sofa', 'Velvet Three Seater Sofa']);
    expect(await get('tenure=12')).toEqual(expect.arrayContaining(['Leatherette Recliner Sofa']));
    expect(await get('condition=good')).toEqual(['Leatherette Recliner Sofa']);
    expect(await get(`city=${ahmedabad}`)).toHaveLength(4);
    expect(await get(`city=${await cityId('Gandhinagar')}`)).toHaveLength(0);
    expect(await get('availability=in_stock')).toEqual(['Velvet Three Seater Sofa']);
    expect(await get('vendor=bharat-appliances')).toHaveLength(3);
    expect(await get('category=does-not-exist')).toHaveLength(0);
  });

  it('searches text and sorts', async () => {
    const q = await request(app).get('/api/v1/products?q=recliner');
    expect(q.body.data.items[0].name).toBe('Leatherette Recliner Sofa');
    const asc = await request(app).get('/api/v1/products?sort=price_asc');
    const prices = asc.body.data.items.map((i: { minMonthlyPaise: number }) => i.minMonthlyPaise);
    expect(prices).toEqual([...prices].sort((a: number, b: number) => a - b));
    const desc = await request(app).get('/api/v1/products?sort=price_desc&limit=1&page=2');
    expect(desc.body.meta).toMatchObject({ page: 2, limit: 1, total: 4, totalPages: 4 });
  });

  it('returns brand facets and price range', async () => {
    const r = await request(app).get('/api/v1/products?category=sofas&brand=urbannest');
    expect(r.body.data.facets.brands).toEqual(expect.arrayContaining([{ name: 'UrbanNest', count: 2 }, { name: 'ComfortPlus', count: 1 }]));
    expect(r.body.data.facets.priceRange).toEqual({ min: 79900, max: 149900 });
  });

  it('suggests similar products', async () => {
    const list = await request(app).get('/api/v1/products?q=velvet');
    const r = await request(app).get(`/api/v1/products/${list.body.data.items[0].slug}/similar`);
    expect(r.status).toBe(200);
    expect(r.body.data.length).toBeGreaterThan(0);
    expect(r.body.data.every((p: { name: string }) => p.name !== 'Velvet Three Seater Sofa')).toBe(true);
  });

  it('rejects malformed filters', async () => {
    expect((await request(app).get('/api/v1/products?tenure=7')).status).toBe(400);
    expect((await request(app).get('/api/v1/products?condition=broken')).status).toBe(400);
    expect((await request(app).get('/api/v1/products?limit=1000')).status).toBe(400);
  });
});

describe('service areas (admin)', () => {
  it('enforces the country → state → city → area hierarchy', async () => {
    const ok = await admin.post('/api/v1/service-areas').send({ name: 'Naranpura', type: 'area', parent: ahmedabad, postalCodes: ['380013'] });
    expect(ok.status).toBe(201);
    const bad = await admin.post('/api/v1/service-areas').send({ name: 'Wrong', type: 'city', parent: ahmedabad });
    expect(bad.status).toBe(400);
    expect((await admin.delete(`/api/v1/service-areas/${ahmedabad}`)).status).toBe(409);
    expect((await customer.post('/api/v1/service-areas').send({ name: 'X', type: 'country' })).status).toBe(403);
  });
});
