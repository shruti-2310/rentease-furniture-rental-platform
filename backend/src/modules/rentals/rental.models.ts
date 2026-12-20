import { Schema, model, type InferSchemaType } from 'mongoose';
import { baseOptions, intField, paise } from '../../utils/schema';

export const RENTAL_STATUSES = [
  'pending',
  'confirmed',
  'scheduled',
  'active',
  'extension_requested',
  'return_requested',
  'pickup_scheduled',
  'inspection_pending',
  'completed',
  'cancelled',
  'disputed',
] as const;
export type RentalStatus = (typeof RENTAL_STATUSES)[number];
export const DEPOSIT_STATUSES = ['pending', 'held', 'partially_refunded', 'refunded', 'forfeited'] as const;

const rentalSchema = new Schema(
  {
    rentalNumber: { type: String, required: true, unique: true },
    order: { type: Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    orderItem: { type: Schema.Types.ObjectId, ref: 'OrderItem', required: true, unique: true },
    customer: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    vendor: { type: Schema.Types.ObjectId, ref: 'Vendor', required: true, index: true },
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    unit: { type: Schema.Types.ObjectId, ref: 'InventoryUnit', required: true },
    reservation: { type: Schema.Types.ObjectId, ref: 'Reservation', required: true },
    city: { type: Schema.Types.ObjectId, ref: 'ServiceArea', index: true },
    status: { type: String, enum: RENTAL_STATUSES, default: 'pending', index: true },
    tenureMonths: intField({ required: true, min: 1 }),
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true, index: true },
    monthlyRentPaise: paise(),
    depositPaise: paise(),
    depositStatus: { type: String, enum: DEPOSIT_STATUSES, default: 'pending' },
    depositRefundedPaise: paise({ default: 0 }),
    agreement: {
      version: { type: String, default: '2026-11' },
      terms: String,
      acceptedAt: Date,
    },
    activatedAt: Date,
    completedAt: Date,
    cancelledAt: Date,
    /** Last month for which rent has been billed (1-based). */
    billedMonths: intField({ default: 0 }),
    extendedMonths: intField({ default: 0 }),
    /** Date the unit was actually collected (set at pickup). */
    returnedAt: Date,
    expiryReminderSentAt: Date,
    /** Deposit settlement breakdown, filled when the deposit is settled. */
    settlement: {
      depositPaise: paise({ required: false }),
      earlyReturnFeePaise: paise({ required: false }),
      lateFeePaise: paise({ required: false }),
      lateDays: intField(),
      damagePaise: paise({ required: false }),
      unpaidRentPaise: paise({ required: false }),
      refundPaise: paise({ required: false }),
      /** Owed by the customer when deductions exceed the deposit. */
      balanceDuePaise: paise({ required: false }),
      settledAt: Date,
    },
  },
  baseOptions,
);
rentalSchema.index({ customer: 1, status: 1, createdAt: -1 });
rentalSchema.index({ vendor: 1, status: 1, endDate: 1 });
export type RentalDoc = InferSchemaType<typeof rentalSchema>;
export const Rental = model('Rental', rentalSchema);

/* ---------- RentalEvent: timeline ---------- */
const rentalEventSchema = new Schema(
  {
    rental: { type: Schema.Types.ObjectId, ref: 'Rental', required: true },
    type: { type: String, required: true },
    fromStatus: String,
    toStatus: String,
    actor: { type: Schema.Types.ObjectId, ref: 'User' },
    actorRole: String,
    note: String,
    meta: Schema.Types.Mixed,
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);
rentalEventSchema.index({ rental: 1, createdAt: 1 });
export const RentalEvent = model('RentalEvent', rentalEventSchema);

/* ---------- RentalExtension ---------- */
export const EXTENSION_STATUSES = ['pending', 'approved', 'rejected', 'cancelled'] as const;
const rentalExtensionSchema = new Schema(
  {
    rental: { type: Schema.Types.ObjectId, ref: 'Rental', required: true, index: true },
    customer: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    vendor: { type: Schema.Types.ObjectId, ref: 'Vendor', required: true, index: true },
    requestedMonths: intField({ required: true, min: 1 }),
    currentEndDate: { type: Date, required: true },
    newEndDate: { type: Date, required: true },
    monthlyRentPaise: paise(),
    additionalRentPaise: paise(),
    status: { type: String, enum: EXTENSION_STATUSES, default: 'pending', index: true },
    decidedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    decidedAt: Date,
    decisionNote: String,
  },
  baseOptions,
);
export const RentalExtension = model('RentalExtension', rentalExtensionSchema);

/* ---------- ReturnRequest ---------- */
export const RETURN_TYPES = ['end_of_term', 'early'] as const;
export const RETURN_STATUSES = ['requested', 'confirmed', 'rejected', 'pickup_scheduled', 'completed', 'cancelled'] as const;
const returnRequestSchema = new Schema(
  {
    rental: { type: Schema.Types.ObjectId, ref: 'Rental', required: true, index: true },
    customer: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    vendor: { type: Schema.Types.ObjectId, ref: 'Vendor', required: true, index: true },
    type: { type: String, enum: RETURN_TYPES, required: true },
    preferredPickupDate: { type: Date, required: true },
    earlyReturnFeePaise: paise({ default: 0 }),
    reason: { type: String, maxlength: 500 },
    status: { type: String, enum: RETURN_STATUSES, default: 'requested', index: true },
    decidedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    decisionNote: String,
  },
  baseOptions,
);
// Only one open return per rental.
returnRequestSchema.index(
  { rental: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ['requested', 'confirmed', 'pickup_scheduled'] } }, name: 'one_open_return_per_rental' },
);
export const ReturnRequest = model('ReturnRequest', returnRequestSchema);
