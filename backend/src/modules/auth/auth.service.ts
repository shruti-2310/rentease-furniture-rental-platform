import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import mongoose from 'mongoose';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { ApiError } from '../../utils/ApiError';
import { Session, User, toPublicUser, type Role } from '../users/user.models';
import { Vendor } from '../vendors/vendor.models';
import { Referral } from '../commerce/commerce.models';
import { ServiceArea } from '../service-areas/service-area.model';
import { audit } from '../platform/audit.service';
import { notify } from '../notifications/notification.service';
import { createRefereeCoupon } from '../coupons/coupons.service';
import { hashToken, newRefreshToken, signAccessToken } from './tokens';
import type { RegisterInput, VendorRegisterInput } from './auth.validators';

const BCRYPT_COST = env.isTest ? 4 : 12;
// Used to keep login timing constant when the email doesn't exist.
const DUMMY_HASH = bcrypt.hashSync('timing-safe-dummy-password', BCRYPT_COST);

export interface ClientInfo {
  ip?: string;
  userAgent?: string;
}

export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
  role: Role;
}

export function hashPassword(plain: string) {
  return bcrypt.hash(plain, BCRYPT_COST);
}

function slugify(s: string) {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

async function uniqueReferralCode(name: string): Promise<string> {
  const base = (name.replace(/[^A-Za-z]/g, '').slice(0, 4) || 'RENT').toUpperCase();
  for (let i = 0; i < 10; i++) {
    const code = `${base}${crypto.randomInt(1000, 99999)}`;
    if (!(await User.exists({ referralCode: code }))) return code;
  }
  return `RE${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

async function issueSession(userId: string, role: Role, client: ClientInfo, family?: string): Promise<IssuedTokens> {
  const refreshToken = newRefreshToken();
  await Session.create({
    user: userId,
    tokenHash: hashToken(refreshToken),
    family: family ?? crypto.randomUUID(),
    expiresAt: new Date(Date.now() + env.JWT_REFRESH_TTL_DAYS * 86_400_000),
    ip: client.ip,
    userAgent: client.userAgent?.slice(0, 300),
  });
  return { accessToken: signAccessToken({ sub: userId, role }), refreshToken, role };
}

export async function registerCustomer(input: RegisterInput, client: ClientInfo) {
  if (await User.exists({ email: input.email })) throw ApiError.conflict('An account with this email already exists');
  if (input.phone && (await User.exists({ phone: input.phone }))) throw ApiError.conflict('An account with this phone number already exists');

  let referrer = null;
  if (input.referralCode) {
    referrer = await User.findOne({ referralCode: input.referralCode, status: 'active' }, { _id: 1 }).lean();
    if (!referrer) throw ApiError.badRequest('Invalid referral code', { referralCode: ['This referral code does not exist'] });
  }

  const user = await User.create({
    name: input.name,
    email: input.email,
    phone: input.phone,
    passwordHash: await hashPassword(input.password),
    role: 'customer',
    status: 'active',
    referralCode: await uniqueReferralCode(input.name),
    referredBy: referrer?._id,
  });
  if (referrer) {
    await Referral.create({ referrer: referrer._id, referee: user._id });
    const welcome = await createRefereeCoupon(user._id);
    if (welcome) await notify({ user: user._id, type: 'system', title: 'Your referral welcome coupon', body: `Use ${welcome.code} for ₹${welcome.valuePaise / 100} off your first month's rent.`, link: '/products' });
  }

  await notify({ user: user._id, type: 'system', title: 'Welcome to RentEase', body: 'Your account is ready. Start exploring rentals near you.', link: '/products' });
  await sendVerificationEmail(String(user._id));
  const tokens = await issueSession(String(user._id), 'customer', client);
  return { user: toPublicUser(user.toObject()), tokens };
}

export async function registerVendor(input: VendorRegisterInput, client: ClientInfo) {
  if (await User.exists({ email: input.email })) throw ApiError.conflict('An account with this email already exists');
  if (await User.exists({ phone: input.phone })) throw ApiError.conflict('An account with this phone number already exists');

  const b = input.business;
  const cityIds = [...new Set([b.address.city, ...b.serviceAreas])];
  const validCities = await ServiceArea.countDocuments({ _id: { $in: cityIds }, type: 'city', isActive: true });
  if (validCities !== cityIds.length) throw ApiError.badRequest('Validation failed', { serviceAreas: ['Select cities from the list'] });

  const session = await mongoose.startSession();
  try {
    let result!: { userId: string; vendorId: string };
    await session.withTransaction(async () => {
      const [user] = await User.create(
        [
          {
            name: input.name,
            email: input.email,
            phone: input.phone,
            passwordHash: await hashPassword(input.password),
            role: 'vendor',
            status: 'active',
          },
        ],
        { session },
      );
      let slug = slugify(b.businessName) || 'vendor';
      if (await Vendor.exists({ slug }).session(session)) slug = `${slug}-${crypto.randomInt(1000, 9999)}`;
      const [vendor] = await Vendor.create(
        [
          {
            user: user._id,
            businessName: b.businessName,
            businessType: b.businessType,
            servicesOffered: b.servicesOffered,
            slug,
            legalName: b.legalName,
            gstin: b.gstin,
            pan: b.pan,
            description: b.description,
            contactEmail: b.contactEmail ?? input.email,
            contactPhone: b.contactPhone ?? input.phone,
            address: b.address,
            serviceAreas: b.serviceAreas,
            status: 'pending',
          },
        ],
        { session },
      );
      await audit({ action: 'vendor.applied', entityType: 'Vendor', entityId: vendor._id, after: { status: 'pending' }, ip: client.ip }, session);
      result = { userId: String(user._id), vendorId: String(vendor._id) };
    });

    const admins = await User.find({ role: 'admin', status: 'active' }, { _id: 1 }).lean();
    await notify([
      { user: result.userId, type: 'vendor_status', title: 'Application received', body: 'We are reviewing your business details. You will be notified once approved.', link: '/vendor', email: true },
      ...admins.map((a) => ({ user: a._id, type: 'vendor_status' as const, title: 'New vendor application', body: `${b.businessName} applied to sell on RentEase.`, link: '/admin/vendor-approvals' })),
    ]);

    await sendVerificationEmail(result.userId);
    const user = await User.findById(result.userId).lean();
    const tokens = await issueSession(result.userId, 'vendor', client);
    return { user: toPublicUser(user!), tokens };
  } finally {
    await session.endSession();
  }
}

export async function login(emailAddr: string, plainPassword: string, client: ClientInfo) {
  const user = await User.findOne({ email: emailAddr }).select('+passwordHash');
  const ok = await bcrypt.compare(plainPassword, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) throw ApiError.unauthorized('Incorrect email or password');
  if (user.status === 'suspended') throw ApiError.forbidden('Your account has been suspended. Contact support.');

  user.lastLoginAt = new Date();
  await user.save();
  const tokens = await issueSession(String(user._id), user.role as Role, client);
  return { user: toPublicUser(user.toObject()), tokens };
}

/**
 * Rotates a refresh token. Presenting an already-rotated token means it was
 * stolen or replayed, so every session in that family is revoked.
 */
export async function refresh(refreshToken: string | undefined, client: ClientInfo): Promise<IssuedTokens> {
  if (!refreshToken) throw ApiError.unauthorized('No session');
  const tokenHash = hashToken(refreshToken);

  // Atomically claim the token so two parallel refreshes can't both rotate it.
  const now = new Date();
  const claimed = await Session.findOneAndUpdate(
    { tokenHash, revokedAt: null, expiresAt: { $gt: now } },
    { $set: { revokedAt: now } },
    { returnDocument: 'after' },
  );

  if (!claimed) {
    const existing = await Session.findOne({ tokenHash }).lean();
    // A token rotated in the last few seconds is most likely a parallel refresh from another tab, not theft.
    const withinGrace = existing?.revokedAt && existing.replacedBy && now.getTime() - existing.revokedAt.getTime() < 10_000;
    if (existing?.revokedAt && !withinGrace) {
      await Session.updateMany({ family: existing.family, revokedAt: null }, { $set: { revokedAt: now } });
      logger.warn({ user: String(existing.user), family: existing.family }, 'Refresh token reuse detected; session family revoked');
    }
    throw ApiError.unauthorized('Session expired, please sign in again');
  }

  const user = await User.findById(claimed.user, { role: 1, status: 1 }).lean();
  if (!user || user.status === 'suspended') throw ApiError.unauthorized('Session expired, please sign in again');

  const tokens = await issueSession(String(user._id), user.role as Role, client, claimed.family);
  claimed.replacedBy = hashToken(tokens.refreshToken);
  await claimed.save();
  return tokens;
}

export async function logout(refreshToken: string | undefined) {
  if (!refreshToken) return;
  await Session.updateOne({ tokenHash: hashToken(refreshToken), revokedAt: null }, { $set: { revokedAt: new Date() } });
}

export async function changePassword(userId: string, currentPassword: string, newPassword: string, client: ClientInfo) {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user) throw ApiError.unauthorized();
  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
    throw ApiError.badRequest('Validation failed', { currentPassword: ['Current password is incorrect'] });
  }
  user.passwordHash = await hashPassword(newPassword);
  user.passwordChangedAt = new Date();
  await user.save();
  // Sign out everywhere, then start a fresh session for this device.
  await Session.updateMany({ user: user._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
  await audit({ actor: { id: userId, role: user.role as Role, name: user.name, email: user.email }, action: 'user.password_changed', entityType: 'User', entityId: user._id, ip: client.ip });
  return issueSession(userId, user.role as Role, client);
}

/* ---------- Password reset ---------- */
const RESET_TTL_MS = 30 * 60 * 1000;

/** Always resolves the same way whether or not the email exists (no account enumeration). */
export async function requestPasswordReset(emailAddr: string) {
  const { PasswordReset } = await import('../users/user.models');
  const { sendMail } = await import('../../utils/mailer');
  const user = await User.findOne({ email: emailAddr, status: 'active' }, { name: 1, email: 1 }).lean();
  if (!user) return;
  // One live link per user: older unused links stop working.
  await PasswordReset.updateMany({ user: user._id, usedAt: null }, { $set: { usedAt: new Date() } });
  const token = newRefreshToken();
  await PasswordReset.create({ user: user._id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + RESET_TTL_MS) });
  const link = `${env.APP_URL}/reset-password?token=${encodeURIComponent(token)}`;
  await sendMail({
    to: user.email,
    subject: 'Reset your RentEase password',
    text: `Hi ${user.name},\n\nUse this link within 30 minutes to set a new password:\n${link}\n\nIf you didn't ask for this, you can ignore this email.\n\n— RentEase`,
  });
}

export async function resetPassword(token: string, newPassword: string) {
  const { PasswordReset } = await import('../users/user.models');
  const now = new Date();
  const reset = await PasswordReset.findOneAndUpdate({ tokenHash: hashToken(token), usedAt: null, expiresAt: { $gt: now } }, { $set: { usedAt: now } }, { returnDocument: 'after' });
  if (!reset) throw ApiError.badRequest('This reset link is invalid or has expired');
  const user = await User.findById(reset.user);
  if (!user || user.status === 'suspended') throw ApiError.badRequest('This reset link is invalid or has expired');
  user.passwordHash = await hashPassword(newPassword);
  user.passwordChangedAt = now;
  await user.save();
  await Session.updateMany({ user: user._id, revokedAt: null }, { $set: { revokedAt: now } });
  await audit({ actor: { id: String(user._id), role: user.role as Role, name: user.name, email: user.email }, action: 'user.password_reset', entityType: 'User', entityId: user._id });
}

/* ---------- Email verification ---------- */
const VERIFY_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Emails a single-use verification link. Older unused links stop working. Mail failures are
 * logged by the mailer and never fail the caller (signup must not break because SMTP is down).
 */
export async function sendVerificationEmail(userId: string) {
  const { EmailVerification } = await import('../users/user.models');
  const { sendMail } = await import('../../utils/mailer');
  const user = await User.findById(userId, { name: 1, email: 1, emailVerifiedAt: 1 }).lean();
  if (!user) throw ApiError.notFound('User not found');
  if (user.emailVerifiedAt) throw ApiError.unprocessable('Your email is already verified');
  await EmailVerification.updateMany({ user: user._id, usedAt: null }, { $set: { usedAt: new Date() } });
  const token = newRefreshToken();
  await EmailVerification.create({ user: user._id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + VERIFY_TTL_MS) });
  const link = `${env.APP_URL}/verify-email?token=${encodeURIComponent(token)}`;
  await sendMail({
    to: user.email,
    subject: 'Confirm your RentEase email',
    text: `Hi ${user.name},\n\nPlease confirm your email address within 24 hours:\n${link}\n\nIf you didn't create a RentEase account, you can ignore this email.\n\n— RentEase`,
  });
}

export async function verifyEmail(token: string) {
  const { EmailVerification } = await import('../users/user.models');
  const now = new Date();
  const v = await EmailVerification.findOneAndUpdate({ tokenHash: hashToken(token), usedAt: null, expiresAt: { $gt: now } }, { $set: { usedAt: now } }, { returnDocument: 'after' });
  if (!v) throw ApiError.badRequest('This verification link is invalid or has expired');
  const user = await User.findById(v.user);
  if (!user) throw ApiError.badRequest('This verification link is invalid or has expired');
  if (!user.emailVerifiedAt) {
    user.emailVerifiedAt = now;
    await user.save();
    await audit({ actor: { id: String(user._id), role: user.role as Role, name: user.name, email: user.email }, action: 'user.email_verified', entityType: 'User', entityId: user._id });
  }
  return { email: user.email };
}
