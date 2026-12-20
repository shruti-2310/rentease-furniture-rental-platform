import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { Router } from 'express';
import { agent, cityId, cookieValue, createUser, loginAgent, setupTestApp, teardownTestApp } from './helpers';
import { Session, User } from '../src/modules/users/user.models';
import { Vendor } from '../src/modules/vendors/vendor.models';
import { Referral } from '../src/modules/commerce/commerce.models';
import { AuditLog } from '../src/modules/platform/platform.models';
import { authenticate, authorize } from '../src/middleware/auth';
import { apiRouter } from '../src/routes';
import { sentMailForTests } from '../src/utils/mailer';

let app: Express;

beforeAll(async () => {
  // A probe route to verify RBAC behaviour independent of feature modules.
  const probe = Router();
  probe.get('/admin-only', authenticate, authorize('admin'), (_req, res) => res.json({ success: true, data: 'ok' }));
  apiRouter.use('/__probe', probe);
  app = await setupTestApp();
});
afterAll(teardownTestApp);

describe('customer registration + login', () => {
  it('registers, sets httpOnly cookies and never returns the password hash', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'Riya Shah', email: 'Riya@Example.com', phone: '9876543210', password: 'Rent2026ok' });
    expect(res.status).toBe(201);
    expect(res.body.data.user).toMatchObject({ email: 'riya@example.com', role: 'customer' });
    expect(JSON.stringify(res.body)).not.toContain('passwordHash');
    const cookies = res.headers['set-cookie'] as unknown as string[];
    expect(cookies.some((c) => c.startsWith('re_access=') && c.includes('HttpOnly'))).toBe(true);
    expect(cookies.some((c) => c.startsWith('re_refresh=') && c.includes('Path=/api/v1/auth'))).toBe(true);
  });

  it('rejects weak passwords and duplicate emails', async () => {
    const weak = await request(app).post('/api/v1/auth/register').send({ name: 'X', email: 'x@example.com', password: 'short' });
    expect(weak.status).toBe(400);
    expect(weak.body.error.details.password).toBeDefined();
    const dup = await request(app).post('/api/v1/auth/register').send({ name: 'R', email: 'riya@example.com', password: 'Another1pass' });
    expect(dup.status).toBe(409);
  });

  it('ignores a client-supplied role (cannot self-register as admin)', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({ name: 'Eve', email: 'eve@example.com', password: 'Sneaky123', role: 'admin' });
    expect(res.status).toBe(201);
    expect(res.body.data.user.role).toBe('customer');
  });

  it('records a referral when a valid code is used', async () => {
    const referrer = await User.findOne({ email: 'riya@example.com' }).lean();
    const res = await request(app).post('/api/v1/auth/register').send({ name: 'Kunal', email: 'kunal@example.com', password: 'Kunal12345', referralCode: referrer!.referralCode });
    expect(res.status).toBe(201);
    expect(await Referral.countDocuments({ referrer: referrer!._id })).toBe(1);
    const bad = await request(app).post('/api/v1/auth/register').send({ name: 'Z', email: 'z@example.com', password: 'Zzzz12345', referralCode: 'NOPE0000' });
    expect(bad.status).toBe(400);
  });

  it('logs in with correct credentials only, with a generic error', async () => {
    const wrong = await request(app).post('/api/v1/auth/login').send({ email: 'riya@example.com', password: 'WrongPass1' });
    const missing = await request(app).post('/api/v1/auth/login').send({ email: 'nobody@example.com', password: 'WrongPass1' });
    expect(wrong.status).toBe(401);
    expect(missing.status).toBe(401);
    expect(wrong.body.error.message).toBe(missing.body.error.message);

    const a = await loginAgent(app, 'riya@example.com', 'Rent2026ok');
    const me = await a.get('/api/v1/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.data.user.email).toBe('riya@example.com');
  });

  it('blocks NoSQL operator injection in login', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({ email: { $ne: null }, password: { $ne: null } });
    expect(res.status).toBe(400);
  });

  it('blocks suspended accounts', async () => {
    await createUser('customer', 'suspended@example.com');
    const a = await loginAgent(app, 'suspended@example.com');
    await User.updateOne({ email: 'suspended@example.com' }, { status: 'suspended' });
    expect((await a.get('/api/v1/auth/me')).status).toBe(403);
    expect((await request(app).post('/api/v1/auth/login').send({ email: 'suspended@example.com', password: 'Passw0rd!' })).status).toBe(403);
  });
});

describe('RBAC', () => {
  it('returns 401 without a session and 403 for the wrong role', async () => {
    expect((await request(app).get('/api/v1/__probe/admin-only')).status).toBe(401);
    await createUser('customer', 'cust-rbac@example.com');
    const cust = await loginAgent(app, 'cust-rbac@example.com');
    expect((await cust.get('/api/v1/__probe/admin-only')).status).toBe(403);
    await createUser('admin', 'admin-rbac@example.com');
    const admin = await loginAgent(app, 'admin-rbac@example.com');
    expect((await admin.get('/api/v1/__probe/admin-only')).status).toBe(200);
  });

  it('rejects forged tokens', async () => {
    const res = await request(app).get('/api/v1/auth/me').set('Cookie', 're_access=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4Iiwicm9sZSI6ImFkbWluIn0.bad');
    expect(res.status).toBe(401);
  });
});

describe('refresh token rotation', () => {
  it('rotates on refresh and revokes the family when an old token is replayed', async () => {
    await createUser('customer', 'rotate@example.com');
    const login = await request(app).post('/api/v1/auth/login').send({ email: 'rotate@example.com', password: 'Passw0rd!' });
    const r1 = cookieValue(login.headers['set-cookie'] as unknown as string[], 're_refresh')!;

    const first = await request(app).post('/api/v1/auth/refresh').set('Cookie', `re_refresh=${r1}`);
    expect(first.status).toBe(200);
    const r2 = cookieValue(first.headers['set-cookie'] as unknown as string[], 're_refresh')!;
    expect(r2).not.toBe(r1);

    // Push the rotation outside the parallel-tab grace window, then replay r1.
    await Session.updateMany({ revokedAt: { $ne: null } }, { $set: { revokedAt: new Date(Date.now() - 60_000) } });
    const replay = await request(app).post('/api/v1/auth/refresh').set('Cookie', `re_refresh=${r1}`);
    expect(replay.status).toBe(401);

    // r2 belonged to the same family, so it is now revoked too.
    const afterTheft = await request(app).post('/api/v1/auth/refresh').set('Cookie', `re_refresh=${r2}`);
    expect(afterTheft.status).toBe(401);
  });

  it('logout revokes the refresh token', async () => {
    await createUser('customer', 'logout@example.com');
    const a = agent(app);
    await a.post('/api/v1/auth/login').send({ email: 'logout@example.com', password: 'Passw0rd!' });
    expect((await a.post('/api/v1/auth/logout')).status).toBe(200);
    expect((await a.post('/api/v1/auth/refresh')).status).toBe(401);
    expect((await a.get('/api/v1/auth/me')).status).toBe(401);
  });

  it('changing password invalidates other sessions', async () => {
    await createUser('customer', 'pw@example.com');
    const deviceA = await loginAgent(app, 'pw@example.com');
    const deviceB = await loginAgent(app, 'pw@example.com');
    const res = await deviceA.post('/api/v1/auth/change-password').send({ currentPassword: 'Passw0rd!', newPassword: 'NewPassw0rd' });
    expect(res.status).toBe(200);
    await new Promise((r) => setTimeout(r, 1100));
    expect((await deviceB.post('/api/v1/auth/refresh')).status).toBe(401);
    expect((await deviceA.get('/api/v1/auth/me')).status).toBe(200);
  });
});

describe('vendor application', () => {
  it('creates a pending vendor, notifies admins and blocks nothing it should not', async () => {
    const city = await cityId();
    const res = await request(app)
      .post('/api/v1/auth/vendor-register')
      .send({
        name: 'Amit Patel',
        email: 'amit@homecomfort.in',
        phone: '9898989898',
        password: 'Vendor2026',
        business: {
          businessName: 'Home Comfort Rentals',
          businessType: 'furniture',
          servicesOffered: ['assembly', 'relocation'],
          gstin: '24ABCDE1234F1Z5',
          address: { line1: 'CG Road', city, postalCode: '380009' },
          serviceAreas: [city],
        },
      });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ user: { role: 'vendor' }, vendorStatus: 'pending' });
    const vendor = await Vendor.findOne({ businessName: 'Home Comfort Rentals' }).lean();
    expect(vendor?.status).toBe('pending');
    expect(vendor?.slug).toBe('home-comfort-rentals');
    expect(vendor).toMatchObject({ businessType: 'furniture', servicesOffered: ['assembly', 'relocation'] });
    expect(await AuditLog.countDocuments({ action: 'vendor.applied', entityId: vendor!._id })).toBe(1);

    const a = await loginAgent(app, 'amit@homecomfort.in', 'Vendor2026');
    const me = await a.get('/api/v1/auth/me');
    expect(me.body.data.vendor).toMatchObject({ status: 'pending', businessName: 'Home Comfort Rentals' });
  });

  it('rejects unknown cities, bad GSTIN and unknown business types or services', async () => {
    const res = await request(app)
      .post('/api/v1/auth/vendor-register')
      .send({
        name: 'B', email: 'b@biz.in', phone: '9811111111', password: 'Vendor2026',
        business: { businessName: 'B', businessType: 'cars', servicesOffered: ['valet'], gstin: 'BAD', address: { line1: 'x', city: '507f1f77bcf86cd799439011', postalCode: '380009' }, serviceAreas: ['507f1f77bcf86cd799439011'] },
      });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.details)).toEqual(expect.arrayContaining(['business.gstin', 'business.businessType', 'business.servicesOffered.0']));
  });
});

describe('addresses (ownership)', () => {
  it('lets a user manage only their own addresses', async () => {
    const city = await cityId();
    await createUser('customer', 'addr1@example.com');
    await createUser('customer', 'addr2@example.com');
    const u1 = await loginAgent(app, 'addr1@example.com');
    const u2 = await loginAgent(app, 'addr2@example.com');

    const created = await u1.post('/api/v1/addresses').send({ fullName: 'A One', phone: '9876500000', line1: '12 Sky Towers', city, postalCode: '380015' });
    expect(created.status).toBe(201);
    expect(created.body.data.isDefault).toBe(true); // first address becomes default
    const id = created.body.data._id;

    expect((await u2.patch(`/api/v1/addresses/${id}`).send({ label: 'Hacked' })).status).toBe(404);
    expect((await u2.delete(`/api/v1/addresses/${id}`)).status).toBe(404);
    expect((await u1.patch(`/api/v1/addresses/${id}`).send({ label: 'Office' })).body.data.label).toBe('Office');

    const second = await u1.post('/api/v1/addresses').send({ fullName: 'A One', phone: '9876500000', line1: 'Flat 4', city, postalCode: '380015', isDefault: true });
    const list = await u1.get('/api/v1/addresses');
    expect(list.body.data.filter((a: { isDefault: boolean }) => a.isDefault)).toHaveLength(1);
    expect(list.body.data[0]._id).toBe(second.body.data._id);
  });

  it('rejects an area that is not inside the chosen city', async () => {
    const gandhinagar = await cityId('Gandhinagar');
    const { ServiceArea } = await import('../src/modules/service-areas/service-area.model');
    const bopal = await ServiceArea.findOne({ name: 'Bopal' }).lean();
    await createUser('customer', 'addr3@example.com');
    const u = await loginAgent(app, 'addr3@example.com');
    const res = await u.post('/api/v1/addresses').send({ fullName: 'X', phone: '9876500001', line1: 'x', city: gandhinagar, area: String(bopal!._id), postalCode: '382021' });
    expect(res.status).toBe(400);
  });
});

describe('service areas', () => {
  it('lists launch cities publicly', async () => {
    const res = await request(app).get('/api/v1/service-areas/cities');
    expect(res.status).toBe(200);
    expect(res.body.data.map((c: { name: string }) => c.name)).toEqual(expect.arrayContaining(['Ahmedabad', 'Gandhinagar']));
  });
});

describe('email verification', () => {
  const linkToken = (to: string) => {
    const mail = sentMailForTests.filter((m) => m.to === to && m.subject.includes('Confirm')).pop()!;
    return decodeURIComponent(mail.text.match(/token=([^\s]+)/)![1]);
  };

  it('emails a link on signup; the link verifies once and older links stop working', async () => {
    const a = agent(app);
    const reg = await a.post('/api/v1/auth/register').send({ name: 'Verify Me', email: 'verify@example.com', password: 'Rent2026ok' });
    expect(reg.body.data.user.emailVerified).toBe(false);
    const first = linkToken('verify@example.com');

    // A resend replaces the first link.
    expect((await a.post('/api/v1/auth/resend-verification')).status).toBe(200);
    const second = linkToken('verify@example.com');
    expect(second).not.toBe(first);
    expect((await request(app).post('/api/v1/auth/verify-email').send({ token: first })).status).toBe(400);

    // The link works signed out (opened on another device).
    const ok = await request(app).post('/api/v1/auth/verify-email').send({ token: second });
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ verified: true, email: 'verify@example.com' });
    expect((await request(app).post('/api/v1/auth/verify-email').send({ token: second })).status).toBe(400);
    expect((await a.get('/api/v1/auth/me')).body.data.user.emailVerified).toBe(true);
    expect(await AuditLog.exists({ action: 'user.email_verified' })).toBeTruthy();

    // Nothing left to resend.
    expect((await a.post('/api/v1/auth/resend-verification')).status).toBe(422);
  });

  it('requires sign-in to resend and rejects made-up tokens', async () => {
    expect((await request(app).post('/api/v1/auth/resend-verification')).status).toBe(401);
    expect((await request(app).post('/api/v1/auth/verify-email').send({ token: 'x'.repeat(40) })).status).toBe(400);
  });
});
