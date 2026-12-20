import { Schema, model, type InferSchemaType, type HydratedDocument } from 'mongoose';
import { baseOptions } from '../../utils/schema';

export const ROLES = ['customer', 'vendor', 'delivery', 'admin'] as const;
export type Role = (typeof ROLES)[number];
export const USER_STATUSES = ['active', 'suspended', 'pending'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, trim: true, unique: true, sparse: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, required: true, index: true },
    status: { type: String, enum: USER_STATUSES, default: 'active', index: true },
    avatarUrl: String,
    emailVerifiedAt: Date,
    referralCode: { type: String, unique: true, sparse: true, uppercase: true },
    referredBy: { type: Schema.Types.ObjectId, ref: 'User' },
    preferredCity: { type: Schema.Types.ObjectId, ref: 'ServiceArea' },
    lastLoginAt: Date,
    passwordChangedAt: Date,
    notificationPrefs: {
      email: { type: Boolean, default: true },
      inApp: { type: Boolean, default: true },
    },
  },
  baseOptions,
);
userSchema.index({ role: 1, createdAt: -1 });
userSchema.index({ name: 'text', email: 'text' });

export type UserDoc = InferSchemaType<typeof userSchema>;
export type UserHydrated = HydratedDocument<UserDoc>;
export const User = model('User', userSchema);

/** Fields safe to send to clients. */
export function toPublicUser(u: { _id: unknown } & Partial<UserDoc>) {
  return {
    id: String(u._id),
    name: u.name,
    email: u.email,
    phone: u.phone ?? null,
    role: u.role,
    status: u.status,
    avatarUrl: u.avatarUrl ?? null,
    referralCode: u.referralCode ?? null,
    preferredCity: u.preferredCity ? String(u.preferredCity) : null,
    emailVerified: Boolean(u.emailVerifiedAt),
    notificationPrefs: u.notificationPrefs,
    createdAt: (u as { createdAt?: Date }).createdAt,
  };
}

/* ---------- Session: hashed, rotating refresh tokens ---------- */
const sessionSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    /** All rotations of one login share a family; reuse of a rotated token revokes the family. */
    family: { type: String, required: true, index: true },
    expiresAt: { type: Date, required: true },
    revokedAt: Date,
    replacedBy: String,
    userAgent: String,
    ip: String,
  },
  baseOptions,
);
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const Session = model('Session', sessionSchema);

/* ---------- Address ---------- */
const addressSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    label: { type: String, default: 'Home', trim: true, maxlength: 30 },
    fullName: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    line1: { type: String, required: true, trim: true },
    line2: { type: String, trim: true },
    landmark: { type: String, trim: true },
    area: { type: Schema.Types.ObjectId, ref: 'ServiceArea' },
    city: { type: Schema.Types.ObjectId, ref: 'ServiceArea', required: true },
    postalCode: { type: String, required: true, trim: true },
    isDefault: { type: Boolean, default: false },
  },
  baseOptions,
);
export type AddressDoc = InferSchemaType<typeof addressSchema>;
export const Address = model('Address', addressSchema);

/* ---------- BrowsingEvent: feeds rule-based recommendations ---------- */
const browsingEventSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    category: { type: Schema.Types.ObjectId, ref: 'Category' },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);
browsingEventSchema.index({ user: 1, createdAt: -1 });
browsingEventSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 90 });
export const BrowsingEvent = model('BrowsingEvent', browsingEventSchema);

/* ---------- PasswordReset: single-use, hashed, short-lived ---------- */
const passwordResetSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    usedAt: Date,
  },
  baseOptions,
);
passwordResetSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const PasswordReset = model('PasswordReset', passwordResetSchema);

/* ---------- EmailVerification: single-use, hashed, expires after a day ---------- */
const emailVerificationSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    usedAt: Date,
  },
  baseOptions,
);
emailVerificationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const EmailVerification = model('EmailVerification', emailVerificationSchema);
