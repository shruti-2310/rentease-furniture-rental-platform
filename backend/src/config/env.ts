import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  /** Public URL of the web app, used in email links. */
  APP_URL: z.string().url().default('http://localhost:3000'),
  MONGODB_URI: z.string().optional().default(''),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL_DAYS: z.coerce.number().int().positive().default(7),
  COOKIE_DOMAIN: z.string().optional().default(''),
  STORAGE_DRIVER: z.enum(['local', 'cloudinary']).default('local'),
  UPLOAD_DIR: z.string().default('uploads'),
  CLOUDINARY_CLOUD_NAME: z.string().optional().default(''),
  CLOUDINARY_API_KEY: z.string().optional().default(''),
  CLOUDINARY_API_SECRET: z.string().optional().default(''),
  MAIL_DRIVER: z.enum(['console', 'smtp']).default('console'),
  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().int().default(587),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  MAIL_FROM: z.string().default('RentEase <no-reply@rentease.local>'),
  PAYMENT_DRIVER: z.enum(['mock']).default('mock'),
  /** In-memory dev mode only: load demo data at boot. */
  SEED_DEMO: z.enum(['true', 'false']).default('true'),
  /** End-to-end test runs only: exposes /__e2e__ time-travel helpers. Refused in production. */
  E2E_TEST_HOOKS: z.enum(['true', 'false']).default('false'),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', z.flattenError(parsed.error).fieldErrors);
  process.exit(1);
}

const data = parsed.data;

if (data.NODE_ENV === 'production') {
  if (!data.MONGODB_URI) throw new Error('MONGODB_URI is required in production');
  if (data.E2E_TEST_HOOKS === 'true') throw new Error('E2E_TEST_HOOKS must never be enabled in production');
  if (data.JWT_ACCESS_SECRET.startsWith('change-me') || data.JWT_REFRESH_SECRET.startsWith('change-me')) {
    throw new Error('Default JWT secrets must not be used in production');
  }
}

export const env = {
  ...data,
  isProd: data.NODE_ENV === 'production',
  isTest: data.NODE_ENV === 'test',
  /** Automated test runs (unit tests or the E2E suite, never production) get high rate limits. */
  relaxedLimits: data.NODE_ENV === 'test' || data.E2E_TEST_HOOKS === 'true',
  corsOrigins: data.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean),
};
