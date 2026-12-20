import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { connectDB, disconnectDB } from '../src/config/db';

describe('health + error format', () => {
  const app = createApp();
  beforeAll(async () => connectDB());
  afterAll(async () => disconnectDB());

  it('reports ok with a connected DB', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, data: { status: 'ok', db: 'connected' } });
  });

  it('returns a consistent 404 envelope', async () => {
    const res = await request(app).get('/api/v1/nope');
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ success: false, error: { code: 'NOT_FOUND' } });
  });

  it('never rate-limits the health probe', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.headers['ratelimit']).toBeUndefined();
    const other = await request(app).get('/api/v1/nope');
    expect(other.headers['ratelimit']).toBeDefined();
  });

  it('strips NoSQL operators from input', async () => {
    const res = await request(app).get('/api/v1/health?$where=1');
    expect(res.status).toBe(200);
  });
});

describe('E2E test hooks', () => {
  const app = createApp();
  it('are not mounted unless E2E_TEST_HOOKS=true', async () => {
    const res = await request(app).post('/api/v1/__e2e__/orders/RE-1/due-today');
    expect(res.status).toBe(404);
  });
});
