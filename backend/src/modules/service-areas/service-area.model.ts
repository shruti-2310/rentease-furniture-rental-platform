import { Schema, model, type InferSchemaType } from 'mongoose';
import { baseOptions, paise } from '../../utils/schema';

export const SERVICE_AREA_TYPES = ['country', 'state', 'city', 'area'] as const;
export type ServiceAreaType = (typeof SERVICE_AREA_TYPES)[number];

const serviceAreaSchema = new Schema(
  {
    type: { type: String, enum: SERVICE_AREA_TYPES, required: true, index: true },
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, lowercase: true, trim: true },
    parent: { type: Schema.Types.ObjectId, ref: 'ServiceArea', default: null, index: true },
    postalCodes: { type: [String], default: [], index: true },
    deliveryAvailable: { type: Boolean, default: true },
    pickupAvailable: { type: Boolean, default: true },
    /** Overrides product delivery charge when set (null = use product's). */
    deliveryChargePaise: { ...paise({ required: false }), default: null },
    isActive: { type: Boolean, default: true },
  },
  baseOptions,
);
serviceAreaSchema.index({ parent: 1, slug: 1 }, { unique: true });

export type ServiceAreaDoc = InferSchemaType<typeof serviceAreaSchema>;
export const ServiceArea = model('ServiceArea', serviceAreaSchema);
