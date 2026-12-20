import { Schema, model, type InferSchemaType } from 'mongoose';
import { baseOptions, bps, paise } from '../../utils/schema';
import { PAYMENT_STATUSES } from '../commerce/commerce.models';

export const PAYMENT_PURPOSES = ['order', 'monthly_rent', 'extension', 'late_fee', 'damage', 'early_return'] as const;

const paymentSchema = new Schema(
  {
    paymentNumber: { type: String, required: true, unique: true },
    customer: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    order: { type: Schema.Types.ObjectId, ref: 'Order', index: true },
    rental: { type: Schema.Types.ObjectId, ref: 'Rental', index: true },
    purpose: { type: String, enum: PAYMENT_PURPOSES, required: true },
    amountPaise: paise(),
    /** Portion of amountPaise that is a refundable security deposit (tracked apart from revenue). */
    depositPaise: paise({ default: 0 }),
    /** GST included in amountPaise (rent bills), so rent = amount − tax − deposit. */
    taxPaise: paise({ default: 0 }),
    /** For monthly rent: which month of the rental this bill covers (1-based). */
    billingMonth: { type: Number, min: 1 },
    gateway: { type: String, required: true, default: 'mock' },
    /** True for the development mock gateway. Simulated payments are never real money. */
    isSimulated: { type: Boolean, required: true },
    gatewayRef: String,
    status: { type: String, enum: PAYMENT_STATUSES, default: 'pending', index: true },
    failureReason: String,
    dueDate: Date,
    paidAt: Date,
    refundedPaise: paise({ default: 0 }),
  },
  baseOptions,
);
paymentSchema.index({ status: 1, createdAt: -1 });
paymentSchema.index({ rental: 1, purpose: 1, dueDate: 1 });
export type PaymentDoc = InferSchemaType<typeof paymentSchema>;
export const Payment = model('Payment', paymentSchema);

export const REFUND_KINDS = ['deposit', 'cancellation', 'other'] as const;
const refundSchema = new Schema(
  {
    payment: { type: Schema.Types.ObjectId, ref: 'Payment', index: true },
    rental: { type: Schema.Types.ObjectId, ref: 'Rental', index: true },
    order: { type: Schema.Types.ObjectId, ref: 'Order', index: true },
    customer: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    kind: { type: String, enum: REFUND_KINDS, required: true },
    grossPaise: paise(),
    deductions: {
      type: [{ _id: false, reason: String, amountPaise: paise(), damageClaim: { type: Schema.Types.ObjectId, ref: 'DamageClaim' } }],
      default: [],
    },
    amountPaise: paise(),
    status: { type: String, enum: ['pending', 'processed', 'failed'], default: 'pending', index: true },
    isSimulated: { type: Boolean, default: true },
    processedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    processedAt: Date,
    note: String,
  },
  baseOptions,
);
export const Refund = model('Refund', refundSchema);

const commissionSchema = new Schema(
  {
    orderItem: { type: Schema.Types.ObjectId, ref: 'OrderItem', required: true },
    payment: { type: Schema.Types.ObjectId, ref: 'Payment', required: true },
    vendor: { type: Schema.Types.ObjectId, ref: 'Vendor', required: true, index: true },
    grossPaise: paise(),
    commissionBps: bps({ required: true }),
    commissionPaise: paise(),
    netVendorPaise: paise(),
    /** YYYY-MM */
    period: { type: String, required: true, index: true },
    settlement: { type: Schema.Types.ObjectId, ref: 'VendorSettlement', default: null, index: true },
  },
  baseOptions,
);
commissionSchema.index({ orderItem: 1, payment: 1 }, { unique: true });
export const Commission = model('Commission', commissionSchema);

const vendorSettlementSchema = new Schema(
  {
    vendor: { type: Schema.Types.ObjectId, ref: 'Vendor', required: true, index: true },
    period: { type: String, required: true },
    grossPaise: paise(),
    commissionPaise: paise(),
    refundsPaise: paise({ default: 0 }),
    netPayablePaise: paise(),
    status: { type: String, enum: ['pending', 'processing', 'paid', 'on_hold'], default: 'pending', index: true },
    paidAt: Date,
    reference: String,
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  baseOptions,
);
vendorSettlementSchema.index({ vendor: 1, period: 1 }, { unique: true });
export const VendorSettlement = model('VendorSettlement', vendorSettlementSchema);
