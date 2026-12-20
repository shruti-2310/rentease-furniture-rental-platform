import { Schema, model, type InferSchemaType } from 'mongoose';
import { baseOptions } from '../../utils/schema';

/* ---------- Review ---------- */
export const REVIEW_STATUSES = ['pending', 'published', 'hidden'] as const;

const reviewSchema = new Schema(
  {
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    vendor: { type: Schema.Types.ObjectId, ref: 'Vendor', required: true, index: true },
    customer: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    /** Present when the review is backed by a rental of this product. */
    rental: { type: Schema.Types.ObjectId, ref: 'Rental' },
    isVerified: { type: Boolean, default: false },
    rating: { type: Number, required: true, min: 1, max: 5, validate: Number.isInteger },
    title: { type: String, trim: true, maxlength: 120 },
    body: { type: String, trim: true, maxlength: 2000 },
    status: { type: String, enum: REVIEW_STATUSES, default: 'published', index: true },
    moderationNote: String,
  },
  baseOptions,
);
reviewSchema.index({ customer: 1, product: 1 }, { unique: true });
reviewSchema.index({ product: 1, status: 1, createdAt: -1 });
export type ReviewDoc = InferSchemaType<typeof reviewSchema>;
export const Review = model('Review', reviewSchema);

/* ---------- Notification ---------- */
export const NOTIFICATION_TYPES = [
  'order_confirmation',
  'order_update',
  'delivery_update',
  'rental_activated',
  'rental_expiry',
  'payment_reminder',
  'payment_update',
  'extension_update',
  'return_update',
  'pickup_update',
  'maintenance_update',
  'refund_update',
  'damage_claim',
  'dispute_update',
  'vendor_status',
  'product_status',
  'task_assigned',
  'announcement',
  'system',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

const notificationSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    title: { type: String, required: true },
    body: { type: String, default: '' },
    link: String,
    readAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);
notificationSchema.index({ user: 1, readAt: 1, createdAt: -1 });
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 180 });
export type NotificationDoc = InferSchemaType<typeof notificationSchema>;
export const Notification = model('Notification', notificationSchema);
