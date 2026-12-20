import { Schema, model, type InferSchemaType } from 'mongoose';
import { addressSnapshotSchema, baseOptions, imageSchema, paise } from '../../utils/schema';

/* ---------- Delivery ---------- */
export const DELIVERY_STATUSES = ['assigned', 'accepted', 'on_the_way', 'arrived', 'delivered', 'failed', 'rescheduled', 'completed'] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

const deliverySchema = new Schema(
  {
    order: { type: Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    orderItem: { type: Schema.Types.ObjectId, ref: 'OrderItem', required: true, unique: true },
    rental: { type: Schema.Types.ObjectId, ref: 'Rental', required: true },
    vendor: { type: Schema.Types.ObjectId, ref: 'Vendor', required: true, index: true },
    customer: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    staff: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    scheduledDate: { type: Date, required: true, index: true },
    slot: { type: Schema.Types.ObjectId, ref: 'TimeSlot', required: true },
    slotLabel: String,
    address: { type: addressSnapshotSchema, required: true },
    installation: { type: Boolean, default: false },
    /** null until a staff member is assigned. */
    status: { type: String, enum: DELIVERY_STATUSES, default: null },
    proofPhotos: { type: [imageSchema], default: [] },
    customerConfirmation: { name: String, at: Date },
    failureReason: String,
    history: { type: [{ _id: false, status: String, at: Date, by: { type: Schema.Types.ObjectId, ref: 'User' }, note: String }], default: [] },
  },
  baseOptions,
);
deliverySchema.index({ staff: 1, scheduledDate: 1 });
deliverySchema.index({ slot: 1, scheduledDate: 1 });
export type DeliveryDoc = InferSchemaType<typeof deliverySchema>;
export const Delivery = model('Delivery', deliverySchema);

/* ---------- Pickup ---------- */
export const PICKUP_STATUSES = ['pending', 'assigned', 'scheduled', 'picked_up', 'inspection_pending', 'completed'] as const;
export type PickupStatus = (typeof PICKUP_STATUSES)[number];

const pickupSchema = new Schema(
  {
    rental: { type: Schema.Types.ObjectId, ref: 'Rental', required: true, index: true },
    returnRequest: { type: Schema.Types.ObjectId, ref: 'ReturnRequest', required: true, unique: true },
    vendor: { type: Schema.Types.ObjectId, ref: 'Vendor', required: true, index: true },
    customer: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    staff: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    scheduledDate: { type: Date, index: true },
    slotLabel: String,
    address: { type: addressSnapshotSchema, required: true },
    status: { type: String, enum: PICKUP_STATUSES, default: 'pending', index: true },
    proofPhotos: { type: [imageSchema], default: [] },
    inspection: {
      checklist: { type: [{ _id: false, item: String, ok: Boolean, note: String }], default: undefined },
      conditionGrade: { type: String, enum: ['excellent', 'good', 'fair', 'damaged'] },
      damageFound: Boolean,
      notes: String,
      photos: { type: [imageSchema], default: undefined },
      inspectedBy: { type: Schema.Types.ObjectId, ref: 'User' },
      at: Date,
    },
    history: { type: [{ _id: false, status: String, at: Date, by: { type: Schema.Types.ObjectId, ref: 'User' }, note: String }], default: [] },
  },
  baseOptions,
);
export const Pickup = model('Pickup', pickupSchema);

/* ---------- MaintenanceTicket ---------- */
export const TICKET_CATEGORIES = ['not_working', 'damage', 'noise', 'installation', 'cleaning', 'other'] as const;
export const TICKET_STATUSES = ['open', 'assigned', 'in_progress', 'waiting_for_customer', 'resolved', 'closed', 'rejected'] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

const maintenanceTicketSchema = new Schema(
  {
    ticketNumber: { type: String, required: true, unique: true },
    rental: { type: Schema.Types.ObjectId, ref: 'Rental', required: true, index: true },
    customer: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    vendor: { type: Schema.Types.ObjectId, ref: 'Vendor', required: true, index: true },
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    unit: { type: Schema.Types.ObjectId, ref: 'InventoryUnit', required: true },
    category: { type: String, enum: TICKET_CATEGORIES, required: true },
    description: { type: String, required: true, maxlength: 2000 },
    photos: { type: [imageSchema], default: [] },
    preferredDate: Date,
    assignee: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    status: { type: String, enum: TICKET_STATUSES, default: 'open', index: true },
    resolution: String,
    resolvedAt: Date,
    responses: {
      type: [{ by: { type: Schema.Types.ObjectId, ref: 'User' }, role: String, message: String, at: { type: Date, default: Date.now } }],
      default: [],
      validate: { validator: (v: unknown[]) => v.length <= 100, message: 'Too many responses on one ticket' },
    },
  },
  baseOptions,
);
export const MaintenanceTicket = model('MaintenanceTicket', maintenanceTicketSchema);

/* ---------- DamageClaim ---------- */
export const DAMAGE_CLAIM_STATUSES = ['submitted', 'under_review', 'approved', 'partially_approved', 'rejected', 'disputed', 'settled'] as const;

const damageClaimSchema = new Schema(
  {
    claimNumber: { type: String, required: true, unique: true },
    rental: { type: Schema.Types.ObjectId, ref: 'Rental', required: true, index: true },
    pickup: { type: Schema.Types.ObjectId, ref: 'Pickup' },
    vendor: { type: Schema.Types.ObjectId, ref: 'Vendor', required: true, index: true },
    customer: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    reportedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    description: { type: String, required: true, maxlength: 2000 },
    photos: { type: [imageSchema], default: [] },
    claimedPaise: paise(),
    approvedPaise: paise({ default: 0 }),
    status: { type: String, enum: DAMAGE_CLAIM_STATUSES, default: 'submitted', index: true },
    /** Charges are only deducted after an admin decision AND customer consent (or a resolved dispute). */
    customerConsentAt: Date,
    /** Set only when an approved amount may be deducted: customer consent, or an admin-resolved dispute. */
    deductionAuthorizedAt: Date,
    deductionAuthorizedBy: { type: String, enum: ['customer_consent', 'dispute_resolution'] },
    decision: { by: { type: Schema.Types.ObjectId, ref: 'User' }, note: String, at: Date },
  },
  baseOptions,
);
export const DamageClaim = model('DamageClaim', damageClaimSchema);

/* ---------- Dispute ---------- */
export const DISPUTE_STATUSES = ['open', 'investigating', 'resolved', 'closed'] as const;
const disputeSchema = new Schema(
  {
    disputeNumber: { type: String, required: true, unique: true },
    rental: { type: Schema.Types.ObjectId, ref: 'Rental', index: true },
    damageClaim: { type: Schema.Types.ObjectId, ref: 'DamageClaim', index: true },
    raisedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    raisedByRole: String,
    subject: { type: String, required: true, maxlength: 200 },
    description: { type: String, required: true, maxlength: 4000 },
    evidence: { type: [imageSchema], default: [] },
    status: { type: String, enum: DISPUTE_STATUSES, default: 'open', index: true },
    assignedAdmin: { type: Schema.Types.ObjectId, ref: 'User' },
    resolution: String,
    /** For damage disputes: the amount the admin decided the customer owes (0 = waived). */
    decidedPaise: paise({ required: false }),
    resolvedAt: Date,
    messages: {
      type: [{ by: { type: Schema.Types.ObjectId, ref: 'User' }, role: String, message: String, at: { type: Date, default: Date.now } }],
      default: [],
    },
  },
  baseOptions,
);
export const Dispute = model('Dispute', disputeSchema);
