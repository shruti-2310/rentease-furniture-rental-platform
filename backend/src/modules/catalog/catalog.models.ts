import { Schema, model, type InferSchemaType } from 'mongoose';
import { baseOptions, bps, imageSchema, intField, paise } from '../../utils/schema';

/* ---------- Category ---------- */
export const CATEGORY_GROUPS = ['furniture', 'appliances', 'essentials'] as const;

const categorySchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    slug: { type: String, required: true, unique: true, lowercase: true },
    parent: { type: Schema.Types.ObjectId, ref: 'Category', default: null, index: true },
    group: { type: String, enum: CATEGORY_GROUPS, required: true, index: true },
    description: { type: String, maxlength: 500 },
    image: imageSchema,
    isVisible: { type: Boolean, default: true },
    displayOrder: intField({ default: 0 }),
  },
  baseOptions,
);
categorySchema.index({ parent: 1, displayOrder: 1 });
export type CategoryDoc = InferSchemaType<typeof categorySchema>;
export const Category = model('Category', categorySchema);

/* ---------- Product ---------- */
export const PRODUCT_CONDITIONS = ['new', 'like_new', 'good', 'fair'] as const;
export const PRODUCT_STATUSES = ['draft', 'pending_approval', 'approved', 'rejected', 'suspended', 'archived'] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];
export const TENURES = [3, 6, 9, 12, 18, 24] as const;
/** Plain number[] for Mongoose enums (keeps query typing as number). */
export const TENURE_VALUES: number[] = [...TENURES];

const productSchema = new Schema(
  {
    vendor: { type: Schema.Types.ObjectId, ref: 'Vendor', required: true, index: true },
    category: { type: Schema.Types.ObjectId, ref: 'Category', required: true, index: true },
    subcategory: { type: Schema.Types.ObjectId, ref: 'Category', index: true },
    name: { type: String, required: true, trim: true, maxlength: 140 },
    slug: { type: String, required: true, unique: true, lowercase: true },
    description: { type: String, required: true, maxlength: 5000 },
    brand: { type: String, trim: true, index: true },
    condition: { type: String, enum: PRODUCT_CONDITIONS, default: 'new' },
    images: {
      type: [imageSchema],
      default: [],
      validate: { validator: (v: unknown[]) => v.length <= 10, message: 'At most 10 images' },
    },
    specifications: { type: [{ _id: false, key: String, value: String }], default: [] },
    depositPaise: paise(),
    deliveryChargePaise: paise({ default: 0 }),
    installationAvailable: { type: Boolean, default: false },
    installationChargePaise: paise({ default: 0 }),
    minTenureMonths: { type: Number, enum: TENURE_VALUES, default: 3 },
    maxTenureMonths: { type: Number, enum: TENURE_VALUES, default: 24 },
    extensionPolicy: {
      allowed: { type: Boolean, default: true },
      maxExtensionMonths: intField({ default: 12 }),
    },
    earlyReturnPolicy: {
      allowed: { type: Boolean, default: true },
      minMonthsBeforeReturn: intField({ default: 3 }),
      feeBps: bps({ default: 5000 }), // % of one month's rent
      noticeDays: intField({ default: 7 }),
    },
    status: { type: String, enum: PRODUCT_STATUSES, default: 'draft', index: true },
    rejectionReason: String,
    /** Denormalised from vendor coverage for fast city filtering. */
    cityIds: { type: [{ type: Schema.Types.ObjectId, ref: 'ServiceArea' }], default: [], index: true },
    /** Cheapest active plan's monthly rent, maintained by the rental-plan service. */
    minMonthlyPaise: paise({ default: 0 }),
    /** Tenures with an active plan, maintained by the rental-plan service (filter "rental duration"). */
    tenures: { type: [Number], default: [], index: true },
    ratingAvg: { type: Number, default: 0 },
    ratingCount: { type: Number, default: 0 },
    rentalCount: { type: Number, default: 0 },
    viewCount: { type: Number, default: 0 },
    tags: { type: [String], default: [] },
    approvedAt: Date,
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  baseOptions,
);
productSchema.index({ name: 'text', brand: 'text', description: 'text', tags: 'text' }, { weights: { name: 10, brand: 5, tags: 3, description: 1 } });
productSchema.index({ status: 1, category: 1, minMonthlyPaise: 1 });
productSchema.index({ status: 1, rentalCount: -1 });
productSchema.index({ status: 1, ratingAvg: -1 });
productSchema.index({ status: 1, createdAt: -1 });
export type ProductDoc = InferSchemaType<typeof productSchema>;
export const Product = model('Product', productSchema);

/* ---------- RentalPlan ---------- */
const rentalPlanSchema = new Schema(
  {
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    tenureMonths: { type: Number, enum: TENURE_VALUES, required: true },
    monthlyRentPaise: paise(),
    /** Display-only savings vs. the shortest plan; the rent above is authoritative. */
    discountBps: bps({ default: 0 }),
    isActive: { type: Boolean, default: true },
  },
  baseOptions,
);
rentalPlanSchema.index({ product: 1, tenureMonths: 1 }, { unique: true });
export type RentalPlanDoc = InferSchemaType<typeof rentalPlanSchema>;
export const RentalPlan = model('RentalPlan', rentalPlanSchema);

/* ---------- RoomPackage (room bundles + move-in packages) ---------- */
export const PACKAGE_KINDS = ['room', 'move_in'] as const;
export const PACKAGE_AUDIENCES = ['student', 'professional', 'family', 'relocation'] as const;

const roomPackageSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true },
    kind: { type: String, enum: PACKAGE_KINDS, required: true, index: true },
    audience: { type: String, enum: PACKAGE_AUDIENCES, default: null },
    description: String,
    images: { type: [imageSchema], default: [] },
    items: {
      type: [{ _id: false, product: { type: Schema.Types.ObjectId, ref: 'Product', required: true }, quantity: intField({ default: 1, min: 1 }) }],
      validate: { validator: (v: unknown[]) => v.length >= 1 && v.length <= 15, message: 'A package needs 1-15 items' },
    },
    bundleDiscountBps: bps({ default: 0, max: 5000 }),
    isActive: { type: Boolean, default: true },
    displayOrder: intField({ default: 0 }),
  },
  baseOptions,
);
export type RoomPackageDoc = InferSchemaType<typeof roomPackageSchema>;
export const RoomPackage = model('RoomPackage', roomPackageSchema);
