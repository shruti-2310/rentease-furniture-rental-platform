import { Schema, model, type InferSchemaType, type ClientSession } from 'mongoose';
import { baseOptions, bps, intField, paise } from '../../utils/schema';

/* ---------- Counter: atomic human-readable sequences ---------- */
const counterSchema = new Schema({ _id: { type: String, required: true }, seq: { type: Number, default: 0 } }, { versionKey: false });
export const Counter = model('Counter', counterSchema);

export async function nextSequence(name: string, session?: ClientSession): Promise<number> {
  const doc = await Counter.findOneAndUpdate({ _id: name }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after', session });
  return doc!.seq;
}

/** e.g. formatNumber('RE', 123) -> RE-2611-000123 (YYMM of creation) */
export function formatNumber(prefix: string, seq: number, date = new Date()): string {
  const yymm = `${String(date.getUTCFullYear()).slice(2)}${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
  return `${prefix}-${yymm}-${String(seq).padStart(6, '0')}`;
}

/* ---------- AuditLog: append-only ---------- */
const auditLogSchema = new Schema(
  {
    actor: { type: Schema.Types.ObjectId, ref: 'User' },
    actorRole: String,
    action: { type: String, required: true, index: true },
    entityType: { type: String, required: true },
    entityId: { type: Schema.Types.ObjectId, required: true },
    before: Schema.Types.Mixed,
    after: Schema.Types.Mixed,
    note: String,
    ip: String,
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);
auditLogSchema.index({ entityType: 1, entityId: 1, createdAt: -1 });
auditLogSchema.index({ createdAt: -1 });
export const AuditLog = model('AuditLog', auditLogSchema);
export type AuditLogDoc = InferSchemaType<typeof auditLogSchema>;

/* ---------- PlatformSetting: single document key='platform' ---------- */
const platformSettingSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, default: 'platform' },
    currency: { type: String, default: 'INR' },
    taxBps: bps({ default: 1800 }),
    defaultCommissionBps: bps({ default: 1500 }),
    holdMinutes: intField({ default: 15, min: 1 }),
    /** Days a unit needs between two rentals (pickup, inspection, cleaning, delivery). */
    turnaroundDays: intField({ default: 2 }),
    /** Earliest delivery is today + minLeadDays; latest is today + maxAdvanceDays. */
    minLeadDays: intField({ default: 1 }),
    maxAdvanceDays: intField({ default: 30, min: 1 }),
    lateFee: {
      perDayBps: bps({ default: 500 }), // % of monthly rent per late day
      graceDays: intField({ default: 3 }),
    },
    cancellationPolicy: {
      freeBeforeHours: intField({ default: 24 }),
      feeBps: bps({ default: 1000 }),
    },
    referral: {
      referrerRewardPaise: paise({ default: 50000 }),
      refereeDiscountPaise: paise({ default: 50000 }),
    },
    supportEmail: { type: String, default: 'support@rentease.local' },
    supportPhone: { type: String, default: '' },
  },
  baseOptions,
);
export const PlatformSetting = model('PlatformSetting', platformSettingSchema);
export type PlatformSettingDoc = InferSchemaType<typeof platformSettingSchema>;

/* ---------- CMS: banners, FAQs, testimonials, page copy ---------- */
export const CMS_KINDS = ['faq', 'testimonial', 'banner', 'page'] as const;
const cmsBlockSchema = new Schema(
  {
    kind: { type: String, enum: CMS_KINDS, required: true, index: true },
    key: { type: String, required: true },
    title: String,
    body: String,
    meta: Schema.Types.Mixed,
    displayOrder: intField({ default: 0 }),
    isPublished: { type: Boolean, default: true },
  },
  baseOptions,
);
cmsBlockSchema.index({ kind: 1, key: 1 }, { unique: true });
export const CmsBlock = model('CmsBlock', cmsBlockSchema);

/* ---------- Announcement ---------- */
export const ANNOUNCEMENT_AUDIENCES = ['all', 'customer', 'vendor', 'delivery'] as const;
const announcementSchema = new Schema(
  {
    title: { type: String, required: true },
    body: { type: String, required: true },
    audience: { type: String, enum: ANNOUNCEMENT_AUDIENCES, default: 'all' },
    startsAt: { type: Date, default: Date.now },
    endsAt: Date,
    isActive: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  baseOptions,
);
announcementSchema.index({ isActive: 1, audience: 1, startsAt: -1 });
export const Announcement = model('Announcement', announcementSchema);
