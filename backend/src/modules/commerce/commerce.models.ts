import { Schema, model, type InferSchemaType } from 'mongoose';
import { addressSnapshotSchema, baseOptions, bps, intField, paise } from '../../utils/schema';
import { TENURE_VALUES } from '../catalog/catalog.models';

/* ---------- Cart (one per user, bounded items) ---------- */
const cartItemSchema = new Schema({
  product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
  tenureMonths: { type: Number, enum: TENURE_VALUES, required: true },
  quantity: intField({ default: 1, min: 1, max: 10 }),
  // The rental start date is the delivery date chosen at checkout, not stored per line.
  installation: { type: Boolean, default: false },
  /** Set when the line was added as part of a package. */
  package: { type: Schema.Types.ObjectId, ref: 'RoomPackage' },
});

const cartSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    items: {
      type: [cartItemSchema],
      default: [],
      validate: { validator: (v: unknown[]) => v.length <= 30, message: 'Cart can hold at most 30 items' },
    },
    couponCode: { type: String, uppercase: true, trim: true },
    city: { type: Schema.Types.ObjectId, ref: 'ServiceArea' },
  },
  baseOptions,
);
export type CartDoc = InferSchemaType<typeof cartSchema>;
export const Cart = model('Cart', cartSchema);

/* ---------- Wishlist ---------- */
const wishlistSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
  },
  baseOptions,
);
wishlistSchema.index({ user: 1, product: 1 }, { unique: true });
wishlistSchema.index({ user: 1, createdAt: -1 });
export const Wishlist = model('Wishlist', wishlistSchema);

/* ---------- Coupon ---------- */
export const COUPON_TYPES = ['fixed', 'percent'] as const;

const couponSchema = new Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    description: String,
    type: { type: String, enum: COUPON_TYPES, required: true },
    valuePaise: paise({ default: 0 }), // for fixed
    valueBps: bps({ default: 0 }), // for percent
    maxDiscountPaise: { ...paise({ required: false }), default: null },
    minOrderPaise: paise({ default: 0 }),
    usageLimit: { ...intField(), default: null }, // null = unlimited
    perUserLimit: intField({ default: 1, min: 1 }),
    usedCount: intField({ default: 0 }),
    validFrom: { type: Date, required: true },
    validTo: { type: Date, required: true },
    allowedUsers: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], default: [] },
    /** null = platform-wide coupon; set = only applies to that vendor's items. */
    vendor: { type: Schema.Types.ObjectId, ref: 'Vendor', default: null, index: true },
    source: { type: String, enum: ['promo', 'referral'], default: 'promo' },
    isActive: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  baseOptions,
);
couponSchema.index({ isActive: 1, validTo: 1 });
export type CouponDoc = InferSchemaType<typeof couponSchema>;
export const Coupon = model('Coupon', couponSchema);

const couponRedemptionSchema = new Schema(
  {
    coupon: { type: Schema.Types.ObjectId, ref: 'Coupon', required: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    order: { type: Schema.Types.ObjectId, ref: 'Order', required: true, unique: true },
    discountPaise: paise(),
  },
  baseOptions,
);
couponRedemptionSchema.index({ coupon: 1, user: 1 });
export const CouponRedemption = model('CouponRedemption', couponRedemptionSchema);

/* ---------- Referral ---------- */
const referralSchema = new Schema(
  {
    referrer: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    referee: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    status: { type: String, enum: ['pending', 'rewarded'], default: 'pending' },
    rewardCoupon: { type: Schema.Types.ObjectId, ref: 'Coupon' },
    rewardedAt: Date,
  },
  baseOptions,
);
export const Referral = model('Referral', referralSchema);

/* ---------- TimeSlot (per city delivery windows) ---------- */
const timeSlotSchema = new Schema(
  {
    city: { type: Schema.Types.ObjectId, ref: 'ServiceArea', required: true, index: true },
    label: { type: String, required: true },
    startMinutes: intField({ required: true, max: 1440 }),
    endMinutes: intField({ required: true, max: 1440 }),
    capacity: intField({ default: 10, min: 1 }),
    /** 0 = Sunday … 6 = Saturday */
    daysOfWeek: { type: [Number], default: [1, 2, 3, 4, 5, 6] },
    isActive: { type: Boolean, default: true },
  },
  baseOptions,
);
export type TimeSlotDoc = InferSchemaType<typeof timeSlotSchema>;
export const TimeSlot = model('TimeSlot', timeSlotSchema);

/* ---------- Order ---------- */
export const ORDER_STATUSES = [
  'pending_payment',
  'placed',
  'confirmed',
  'partially_confirmed',
  'scheduled',
  'delivered',
  'completed',
  'cancelled',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const PAYMENT_STATUSES = ['pending', 'processing', 'successful', 'failed', 'refunded', 'partially_refunded'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

const pricingSchema = new Schema(
  {
    rentPaise: paise({ default: 0 }), // first month's rent across items
    depositPaise: paise({ default: 0 }), // refundable
    deliveryPaise: paise({ default: 0 }),
    installationPaise: paise({ default: 0 }),
    discountPaise: paise({ default: 0 }),
    taxPaise: paise({ default: 0 }),
    payableNowPaise: paise({ default: 0 }),
    contractValuePaise: paise({ default: 0 }), // monthly rent × tenure, all items
    taxBps: bps({ default: 0 }),
  },
  { _id: false },
);

const orderSchema = new Schema(
  {
    orderNumber: { type: String, required: true, unique: true },
    customer: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    address: { type: addressSnapshotSchema, required: true },
    city: { type: Schema.Types.ObjectId, ref: 'ServiceArea', required: true, index: true },
    deliveryDate: { type: Date, required: true },
    deliverySlot: { type: Schema.Types.ObjectId, ref: 'TimeSlot', required: true },
    deliverySlotLabel: String,
    status: { type: String, enum: ORDER_STATUSES, default: 'pending_payment', index: true },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, default: 'pending', index: true },
    pricing: { type: pricingSchema, required: true },
    coupon: { code: String, discountPaise: paise({ default: 0 }) },
    vendors: { type: [{ type: Schema.Types.ObjectId, ref: 'Vendor' }], index: true },
    termsAcceptedAt: { type: Date, required: true },
    termsVersion: { type: String, default: '2026-11' },
    cancellationReason: String,
    cancelledAt: Date,
    notes: { type: String, maxlength: 500 },
  },
  baseOptions,
);
orderSchema.index({ createdAt: -1 });
orderSchema.index({ customer: 1, createdAt: -1 });
export type OrderDoc = InferSchemaType<typeof orderSchema>;
export const Order = model('Order', orderSchema);

/* ---------- OrderItem (one per unit booked) ---------- */
export const ORDER_ITEM_STATUSES = ['pending', 'confirmed', 'rejected', 'cancelled', 'delivered'] as const;
export type OrderItemStatus = (typeof ORDER_ITEM_STATUSES)[number];

const orderItemSchema = new Schema(
  {
    order: { type: Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    customer: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    vendor: { type: Schema.Types.ObjectId, ref: 'Vendor', required: true, index: true },
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    unit: { type: Schema.Types.ObjectId, ref: 'InventoryUnit', required: true },
    reservation: { type: Schema.Types.ObjectId, ref: 'Reservation', required: true },
    package: { type: Schema.Types.ObjectId, ref: 'RoomPackage' },
    productSnapshot: { name: String, image: String, brand: String, slug: String },
    tenureMonths: { type: Number, enum: TENURE_VALUES, required: true },
    monthlyRentPaise: paise(),
    /** Monthly rent after bundle discount, if any. */
    effectiveMonthlyRentPaise: paise(),
    depositPaise: paise(),
    deliveryPaise: paise({ default: 0 }),
    installation: { type: Boolean, default: false },
    installationPaise: paise({ default: 0 }),
    discountPaise: paise({ default: 0 }),
    /** GST on this item's first payment (rent − discount + delivery + installation). */
    taxPaise: paise({ default: 0 }),
    /** This item's share of the order's payable-now amount, deposit included. */
    payableNowPaise: paise({ default: 0 }),
    refundedPaise: paise({ default: 0 }),
    commissionBps: bps({ required: true }),
    status: { type: String, enum: ORDER_ITEM_STATUSES, default: 'pending', index: true },
    rejectionReason: String,
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    decidedAt: Date,
  },
  baseOptions,
);
orderItemSchema.index({ vendor: 1, status: 1, createdAt: -1 });
export type OrderItemDoc = InferSchemaType<typeof orderItemSchema>;
export const OrderItem = model('OrderItem', orderItemSchema);
