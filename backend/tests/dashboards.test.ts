import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import type TestAgent from 'supertest/lib/agent';
import { loginAgent, setupTestApp, teardownTestApp } from './helpers';
import { ensureDevAccounts } from '../src/scripts/dev-accounts';
import { DEMO_PASSWORDS, seedDemoData } from '../src/scripts/seed';
import { AuditLog } from '../src/modules/platform/platform.models';
import { User } from '../src/modules/users/user.models';

let app: Express;
let admin: TestAgent;
let vendor: TestAgent;
let staff: TestAgent;
let customer: TestAgent;

beforeAll(async () => {
  app = await setupTestApp();
  await ensureDevAccounts();
  await seedDemoData();
  admin = await loginAgent(app, 'admin@rentease.dev', 'DevAdmin@123');
  vendor = await loginAgent(app, 'shanti@vendor.rentease.dev', DEMO_PASSWORDS.vendor);
  staff = await loginAgent(app, 'ravi@staff.rentease.dev', DEMO_PASSWORDS.staff);
  customer = await loginAgent(app, 'riya@customer.rentease.dev', DEMO_PASSWORDS.customer);
}, 240_000);
afterAll(teardownTestApp);

describe('role dashboards', () => {
  it('admin overview has KPIs, 6-month series and actionable alerts', async () => {
    const r = await admin.get('/api/v1/admin/dashboard');
    expect(r.status).toBe(200);
    const { kpis, charts, alerts, pendingApprovals } = r.body.data;
    expect(kpis).toMatchObject({ totalCustomers: 5, activeVendors: 4, pendingVendorApprovals: 1 });
    expect(kpis.activeRentals).toBeGreaterThanOrEqual(7);
    expect(kpis.mrrPaise).toBeGreaterThan(0);
    expect(charts.revenue).toHaveLength(6);
    expect(charts.revenue.at(-1).gross).toBeGreaterThan(0);
    expect(charts.ordersByCategory.length).toBeGreaterThan(3);
    expect(charts.utilization.rented).toBeGreaterThan(0);
    expect(charts.cityDistribution[0].city).toBe('Ahmedabad');
    expect(alerts.some((a: { text: string }) => /damage claim/.test(a.text))).toBe(true);
    expect(pendingApprovals.vendors[0].businessName).toBe('Sabarmati Decor Co.');
  });

  it('vendor, staff and customer dashboards are scoped to the caller', async () => {
    const v = await vendor.get('/api/v1/vendor/dashboard');
    expect(v.body.data.kpis).toMatchObject({ totalProducts: 7 });
    expect(v.body.data.kpis.activeRentals).toBe(2); // Riya's bed + mattress (the dining set is still scheduled)
    expect(v.body.data.charts.revenue).toHaveLength(6);

    const s = await staff.get('/api/v1/delivery/dashboard');
    expect(s.body.data.kpis.upcomingDeliveries).toBeGreaterThanOrEqual(1);

    const c = await customer.get('/api/v1/customer/dashboard');
    expect(c.body.data.kpis).toMatchObject({ activeRentals: 2, pendingPayments: 1 });
    expect(c.body.data.nextBill.amountPaise).toBeGreaterThan(0);

    expect((await customer.get('/api/v1/admin/dashboard')).status).toBe(403);
    expect((await vendor.get('/api/v1/customer/dashboard')).status).toBe(403);
  });
});

describe('reports', () => {
  it('returns JSON with totals and a downloadable CSV in rupees', async () => {
    const j = await admin.get('/api/v1/admin/reports/rentals');
    expect(j.status).toBe(200);
    expect(j.body.data.rows.length).toBeGreaterThan(5);
    expect(j.body.data.totals.monthly).toBeGreaterThan(0);

    const csv = await admin.get('/api/v1/admin/reports/orders?format=csv');
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    expect(csv.headers['content-disposition']).toMatch(/attachment; filename="rentease-orders-/);
    const lines = csv.text.replace(/^﻿/, '').trim().split('\r\n');
    expect(lines[0]).toContain('Paid at checkout (INR)');
    expect(lines[1]).toMatch(/,\d+\.\d{2},/); // money as rupees with 2 decimals
  });

  it('applies date filters and validates them', async () => {
    const future = await admin.get('/api/v1/admin/reports/rentals?from=2030-01-01&to=2030-01-31');
    expect(future.body.data.rows).toHaveLength(0);
    expect((await admin.get('/api/v1/admin/reports/rentals?from=2026-12-31&to=2026-01-01')).status).toBe(400);
    expect((await admin.get('/api/v1/admin/reports/nonsense')).status).toBe(400);
  });

  it('scopes vendor reports to their own data and hides platform-wide ones', async () => {
    const r = await vendor.get('/api/v1/vendor/reports/rentals');
    expect(r.status).toBe(200);
    expect(r.body.data.rows.every((x: { vendor: string }) => x.vendor === 'Shanti Furnishings')).toBe(true);
    expect((await vendor.get('/api/v1/vendor/reports/customers')).status).toBe(400);
    expect((await customer.get('/api/v1/admin/reports/revenue')).status).toBe(403);
  });
});

describe('admin tools', () => {
  it('lists customers and suspends/activates them, ending their sessions', async () => {
    const list = await admin.get('/api/v1/admin/customers?search=aarav');
    expect(list.body.data).toHaveLength(1);
    const id = list.body.data[0]._id;
    expect(list.body.data[0].activeRentals).toBeGreaterThan(0);
    const detail = await admin.get(`/api/v1/admin/customers/${id}`);
    expect(detail.body.data.rentals.length).toBeGreaterThan(0);
    expect(detail.body.data.user).not.toHaveProperty('passwordHash');

    const aarav = await loginAgent(app, 'aarav@customer.rentease.dev', DEMO_PASSWORDS.customer);
    expect((await admin.post(`/api/v1/admin/users/${id}/suspend`).send({})).status).toBe(400);
    expect((await admin.post(`/api/v1/admin/users/${id}/suspend`).send({ reason: 'Fraud check' })).status).toBe(200);
    expect((await aarav.get('/api/v1/auth/me')).status).toBe(403);
    expect((await aarav.post('/api/v1/auth/refresh')).status).toBe(401);
    expect((await admin.post(`/api/v1/admin/users/${id}/activate`).send({})).status).toBe(200);
    const adminUser = await User.findOne({ email: 'admin@rentease.dev' }).lean();
    expect((await admin.post(`/api/v1/admin/users/${adminUser!._id}/suspend`).send({ reason: 'oops' })).status).toBe(422);
  });

  it('shows audit logs and updates settings partially', async () => {
    const logs = await admin.get('/api/v1/admin/audit-logs?action=user.');
    expect(logs.body.data.map((l: { action: string }) => l.action)).toEqual(expect.arrayContaining(['user.suspend', 'user.activate']));

    const s = await admin.patch('/api/v1/admin/settings').send({ lateFee: { graceDays: 5 } });
    expect(s.status).toBe(200);
    expect(s.body.data.lateFee).toMatchObject({ graceDays: 5, perDayBps: 500 }); // other field kept
    expect((await admin.patch('/api/v1/admin/settings').send({ taxBps: 99999 })).status).toBe(400);
    expect(await AuditLog.exists({ action: 'settings.updated' })).toBeTruthy();
    expect((await vendor.patch('/api/v1/admin/settings').send({ taxBps: 0 })).status).toBe(403);
  });

  it('lists payments, refunds, commissions and inventory for finance views', async () => {
    expect((await admin.get('/api/v1/admin/payments?purpose=monthly_rent')).body.meta.total).toBeGreaterThan(5);
    expect((await admin.get('/api/v1/admin/refunds?kind=deposit')).body.data).toHaveLength(1);
    const c = await admin.get('/api/v1/admin/commissions');
    expect(c.body.data.totals.grossPaise).toBe(c.body.data.totals.commissionPaise + c.body.data.totals.netPaise);
    expect((await admin.get('/api/v1/admin/inventory?status=damaged')).body.data).toHaveLength(1);
    expect((await request(app).get('/api/v1/admin/payments')).status).toBe(401);
  });
});

describe('retention and repair-time KPIs', () => {
  it('reports customer retention for the platform and per vendor', async () => {
    const { kpis } = (await admin.get('/api/v1/admin/dashboard')).body.data;
    expect(kpis.rentingCustomers).toBe(5);
    expect(kpis.retainedCustomers).toBeGreaterThan(0);
    expect(kpis.retainedCustomers).toBeLessThanOrEqual(kpis.rentingCustomers);
    expect(kpis.retentionPct).toBe(Math.round((kpis.retainedCustomers / kpis.rentingCustomers) * 100));

    const v = (await vendor.get('/api/v1/vendor/dashboard')).body.data.kpis;
    expect(v.rentingCustomers).toBeGreaterThan(0);
    expect(v.rentingCustomers).toBeLessThanOrEqual(kpis.rentingCustomers);
  });

  it('averages maintenance resolution time over tickets resolved in the last 90 days', async () => {
    const { MaintenanceTicket } = await import('../src/modules/operations/operations.models');
    const before = (await admin.get('/api/v1/admin/dashboard')).body.data.kpis;
    expect(before).toMatchObject({ resolvedTickets90d: 0, avgResolutionHours: null });

    // Riya's ticket (Shanti's bed) resolved 10 hours after it was raised.
    const t = await MaintenanceTicket.findOne({ description: /storage hinges/ });
    await MaintenanceTicket.updateOne({ _id: t!._id }, { $set: { status: 'resolved', resolvedAt: new Date(t!.createdAt!.getTime() + 10 * 3_600_000) } });

    expect((await admin.get('/api/v1/admin/dashboard')).body.data.kpis).toMatchObject({ resolvedTickets90d: 1, avgResolutionHours: 10 });
    expect((await vendor.get('/api/v1/vendor/dashboard')).body.data.kpis).toMatchObject({ resolvedTickets90d: 1, avgResolutionHours: 10 });
  });
});
