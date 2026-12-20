import { Schema } from 'mongoose';

// null/undefined are left to `required`; nullable fields (e.g. "use platform default") stay valid.
const isInt = { validator: (v: unknown) => v === null || v === undefined || Number.isInteger(v), message: '{PATH} must be an integer' };

/** Integer paise, >= 0. */
export function paise(opts: { required?: boolean; default?: number } = {}) {
  return { type: Number, min: 0, validate: isInt, required: opts.required ?? true, default: opts.default };
}

/** Basis points 0..10000 (100 bps = 1%). */
export function bps(opts: { required?: boolean; default?: number; max?: number } = {}) {
  return { type: Number, min: 0, max: opts.max ?? 10000, validate: isInt, required: opts.required ?? false, default: opts.default ?? 0 };
}

export function intField(opts: { required?: boolean; default?: number; min?: number; max?: number } = {}) {
  return { type: Number, validate: isInt, min: opts.min ?? 0, max: opts.max, required: opts.required ?? false, default: opts.default };
}

export function enumField<T extends readonly string[]>(values: T, def?: T[number], index = false) {
  return { type: String, enum: values as unknown as string[], default: def, required: def === undefined, index };
}

export const imageSchema = new Schema(
  { url: { type: String, required: true }, publicId: { type: String }, alt: { type: String, default: '' } },
  { _id: false },
);

/** Address copied into orders/deliveries so later edits don't rewrite history. */
export const addressSnapshotSchema = new Schema(
  {
    fullName: { type: String, required: true },
    phone: { type: String, required: true },
    line1: { type: String, required: true },
    line2: String,
    landmark: String,
    areaName: String,
    cityName: { type: String, required: true },
    postalCode: { type: String, required: true },
    area: { type: Schema.Types.ObjectId, ref: 'ServiceArea' },
    city: { type: Schema.Types.ObjectId, ref: 'ServiceArea' },
  },
  { _id: false },
);

export const baseOptions = { timestamps: true, versionKey: false } as const;
