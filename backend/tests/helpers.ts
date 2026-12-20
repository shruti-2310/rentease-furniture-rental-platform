import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../src/app';
import { connectDB, disconnectDB } from '../src/config/db';
import { ensureBaseData } from '../src/scripts/bootstrap';
import { User } from '../src/modules/users/user.models';
import { hashPassword } from '../src/modules/auth/auth.service';
import { ServiceArea } from '../src/modules/service-areas/service-area.model';

export async function setupTestApp(): Promise<Express> {
  await connectDB();
  await ensureBaseData();
  return createApp();
}

export const teardownTestApp = () => disconnectDB();

/** A supertest agent keeps cookies between requests, like a browser. */
export function agent(app: Express) {
  return request.agent(app);
}

export async function createUser(role: 'customer' | 'vendor' | 'delivery' | 'admin', email: string, password = 'Passw0rd!') {
  return User.create({ name: `${role} user`, email, passwordHash: await hashPassword(password), role, status: 'active' });
}

export async function loginAgent(app: Express, email: string, password = 'Passw0rd!') {
  const a = agent(app);
  const res = await a.post('/api/v1/auth/login').send({ email, password });
  if (res.status !== 200) throw new Error(`login failed: ${res.status} ${JSON.stringify(res.body)}`);
  return a;
}

export async function cityId(name = 'Ahmedabad') {
  const c = await ServiceArea.findOne({ type: 'city', name }).lean();
  return String(c!._id);
}

/** Extracts a cookie value from a Set-Cookie header. */
export function cookieValue(setCookie: string[] | string | undefined, name: string): string | undefined {
  const list = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  const hit = list.find((c) => c.startsWith(`${name}=`));
  return hit?.split(';')[0].slice(name.length + 1);
}
