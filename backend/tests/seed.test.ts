import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { setupTestApp, teardownTestApp, loginAgent } from './helpers';
import { ensureDevAccounts } from '../src/scripts/dev-accounts';
import { DEMO_PASSWORDS, seedDemoData } from '../src/scripts/seed';
import { Category, Product, RoomPackage } from '../src/modules/catalog/catalog.models';
import { Order } from '../src/modules/commerce/commerce.models';
import { Rental } from '../src/modules/rentals/rental.models';
import { DamageClaim, MaintenanceTicket } from '../src/modules/operations/operations.models';
import { Payment, Refund } from '../src/modules/payments/payment.models';
import { Vendor } from '../src/modules/vendors/vendor.models';

let app: Express;

beforeAll(async () => {
  app = await setupTestApp();
  await ensureDevAccounts();
  await seedDemoData();
}, 240_000);
afterAll(teardownTestApp);

describe('demo seed', () => {
  it('creates the catalog required by the brief', async () => {
    expect(await Category.countDocuments({ parent: null })).toBeGreaterThanOrEqual(8);
    expect(await Product.countDocuments({ status: 'approved' })).toBeGreaterThanOrEqual(30);
    expect(await RoomPackage.countDocuments({ kind: 'move_in' })).toBe(4);
    expect(await Vendor.countDocuments({ status: 'pending' })).toBe(1);
    const list = await request(app).get('/api/v1/products?limit=48');
    expect(list.body.meta.total).toBeGreaterThanOrEqual(30);
    expect(list.body.data.items[0].images[0].url).toMatch(/^\/uploads\/seed\/.+\.svg$/);
  });

  it('gzips large API responses', async () => {
    const res = await request(app).get('/api/v1/products?limit=48').set('Accept-Encoding', 'gzip');
    expect(res.headers['content-encoding']).toBe('gzip');
    expect(res.body.data.items.length).toBeGreaterThan(0);
  });

  it('creates rentals in every interesting state, through the real workflows', async () => {
    const byStatus = Object.fromEntries((await Rental.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }])).map((r) => [r._id, r.n]));
    expect(byStatus.active).toBeGreaterThanOrEqual(5);
    expect(byStatus.completed).toBe(1);
    expect(byStatus.inspection_pending).toBe(1);
    expect(byStatus.extension_requested).toBe(1);
    expect(byStatus.return_requested).toBe(1);
    expect(await Order.countDocuments({ status: 'placed' })).toBe(2);
    expect(await Order.countDocuments({ status: 'scheduled' })).toBeGreaterThanOrEqual(1);
    expect(await DamageClaim.countDocuments({ status: 'submitted' })).toBe(1);
    expect(await MaintenanceTicket.countDocuments()).toBe(2);
    expect(await Payment.countDocuments({ purpose: 'monthly_rent', status: 'successful' })).toBeGreaterThan(5);
    expect(await Payment.countDocuments({ purpose: 'monthly_rent', status: 'pending' })).toBe(2);
    expect(await Refund.countDocuments({ kind: 'deposit' })).toBe(1);
  });

  it('is idempotent', async () => {
    const before = await Product.countDocuments();
    await seedDemoData();
    expect(await Product.countDocuments()).toBe(before);
  });

  it('documented demo accounts can sign in', async () => {
    for (const [email, pwd] of [
      ['riya@customer.rentease.dev', DEMO_PASSWORDS.customer],
      ['shanti@vendor.rentease.dev', DEMO_PASSWORDS.vendor],
      ['ravi@staff.rentease.dev', DEMO_PASSWORDS.staff],
      ['admin@rentease.dev', 'DevAdmin@123'],
    ]) {
      const a = await loginAgent(app, email, pwd);
      expect((await a.get('/api/v1/auth/me')).status).toBe(200);
    }
    const staff = await loginAgent(app, 'ravi@staff.rentease.dev', DEMO_PASSWORDS.staff);
    const tasks = await staff.get('/api/v1/delivery/tasks?scope=upcoming');
    expect(tasks.body.data.counts.deliveries).toBeGreaterThanOrEqual(1);
  });
});
