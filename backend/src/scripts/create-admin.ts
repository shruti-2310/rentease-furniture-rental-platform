/**
 * Creates (or promotes) a super admin account.
 *   npm run create-admin -- --email admin@example.com --name "Ops Admin" --password "S3cure-pass"
 * Credentials come only from the command line; nothing is hard-coded.
 */
import { connectDB, disconnectDB } from '../config/db';
import { User } from '../modules/users/user.models';
import { hashPassword } from '../modules/auth/auth.service';
import { password as passwordRule, email as emailRule } from '../validators/common';

function arg(name: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const email = emailRule.parse(arg('email'));
  const pwd = passwordRule.parse(arg('password'));
  const name = arg('name') ?? 'Administrator';
  if (!process.env.MONGODB_URI) throw new Error('Set MONGODB_URI: an admin in the in-memory DB would vanish on exit');

  await connectDB();
  const existing = await User.findOne({ email });
  if (existing) {
    existing.role = 'admin';
    existing.status = 'active';
    existing.passwordHash = await hashPassword(pwd);
    existing.passwordChangedAt = new Date();
    await existing.save();
    console.log(`Updated ${email} to admin.`);
  } else {
    await User.create({ name, email, passwordHash: await hashPassword(pwd), role: 'admin', status: 'active', emailVerifiedAt: new Date() });
    console.log(`Created admin ${email}.`);
  }
  await disconnectDB();
}

main().catch(async (err) => {
  console.error(err instanceof Error ? err.message : err);
  await disconnectDB().catch(() => undefined);
  process.exit(1);
});
