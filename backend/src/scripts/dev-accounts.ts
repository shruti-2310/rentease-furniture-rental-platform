import { env } from '../config/env';
import { logger } from '../config/logger';
import { User } from '../modules/users/user.models';
import { hashPassword } from '../modules/auth/auth.service';

/**
 * DEVELOPMENT ONLY. Creates a super admin in the throwaway in-memory database so
 * admin flows can be tried locally. Never runs in production (guarded here and in server.ts).
 * The full demo data set (vendors, customers, delivery staff, products…) comes from the seed script.
 */
export const DEV_ADMIN = { email: 'admin@rentease.dev', password: 'DevAdmin@123', name: 'Dev Admin' } as const;

export async function ensureDevAccounts() {
  if (env.isProd) throw new Error('Refusing to create dev accounts in production');
  if (!(await User.exists({ email: DEV_ADMIN.email }))) {
    await User.create({ name: DEV_ADMIN.name, email: DEV_ADMIN.email, passwordHash: await hashPassword(DEV_ADMIN.password), role: 'admin', status: 'active', emailVerifiedAt: new Date() });
  }
  logger.warn(`[dev] Super admin available: ${DEV_ADMIN.email} / ${DEV_ADMIN.password} (in-memory DB only)`);
}
