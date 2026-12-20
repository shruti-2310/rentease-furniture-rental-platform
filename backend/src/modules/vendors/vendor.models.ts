import { Schema, model, type InferSchemaType } from 'mongoose';
import { baseOptions, bps } from '../../utils/schema';

export const VENDOR_STATUSES = ['pending', 'approved', 'rejected', 'suspended'] as const;
export type VendorStatus = (typeof VENDOR_STATUSES)[number];
/** What the business rents out. */
export const VENDOR_BUSINESS_TYPES = ['furniture', 'appliances', 'both'] as const;
/** Services the vendor offers on top of delivery and pickup (which every vendor does). */
export const VENDOR_SERVICES = ['installation', 'assembly', 'repair', 'relocation', 'cleaning'] as const;

const vendorSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    businessName: { type: String, required: true, trim: true, maxlength: 120 },
    slug: { type: String, required: true, unique: true, lowercase: true },
    legalName: { type: String, trim: true },
    gstin: { type: String, trim: true, uppercase: true },
    pan: { type: String, trim: true, uppercase: true },
    description: { type: String, maxlength: 2000 },
    businessType: { type: String, enum: VENDOR_BUSINESS_TYPES, default: null },
    servicesOffered: { type: [{ type: String, enum: VENDOR_SERVICES }], default: [] },
    logoUrl: String,
    contactEmail: { type: String, required: true, lowercase: true, trim: true },
    contactPhone: { type: String, required: true, trim: true },
    address: {
      line1: String,
      line2: String,
      city: { type: Schema.Types.ObjectId, ref: 'ServiceArea' },
      postalCode: String,
    },
    serviceAreas: { type: [{ type: Schema.Types.ObjectId, ref: 'ServiceArea' }], default: [], index: true },
    status: { type: String, enum: VENDOR_STATUSES, default: 'pending', index: true },
    rejectionReason: String,
    /** null = platform default commission. */
    commissionBps: { ...bps(), default: null },
    bankDetails: {
      accountName: String,
      accountNumberLast4: { type: String, maxlength: 4 },
      ifsc: { type: String, uppercase: true },
    },
    ratingAvg: { type: Number, default: 0 },
    ratingCount: { type: Number, default: 0 },
    approvedAt: Date,
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  baseOptions,
);
vendorSchema.index({ businessName: 'text' });

export type VendorDoc = InferSchemaType<typeof vendorSchema>;
export const Vendor = model('Vendor', vendorSchema);

export const STAFF_STATUSES = ['available', 'busy', 'off_duty', 'inactive'] as const;

const deliveryStaffSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    /** null = platform-employed staff who can serve any vendor. */
    vendor: { type: Schema.Types.ObjectId, ref: 'Vendor', default: null, index: true },
    serviceAreas: { type: [{ type: Schema.Types.ObjectId, ref: 'ServiceArea' }], default: [] },
    vehicleNumber: { type: String, trim: true, uppercase: true },
    status: { type: String, enum: STAFF_STATUSES, default: 'available', index: true },
  },
  baseOptions,
);
export type DeliveryStaffDoc = InferSchemaType<typeof deliveryStaffSchema>;
export const DeliveryStaff = model('DeliveryStaff', deliveryStaffSchema);
