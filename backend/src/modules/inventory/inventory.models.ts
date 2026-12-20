import { Schema, model, type InferSchemaType } from 'mongoose';
import { baseOptions } from '../../utils/schema';
import { PRODUCT_CONDITIONS } from '../catalog/catalog.models';

/** Physical status of a unit right now. Future bookings live in Reservation. */
export const UNIT_STATUSES = ['available', 'reserved', 'rented', 'inspection', 'maintenance', 'damaged', 'retired'] as const;
export type UnitStatus = (typeof UNIT_STATUSES)[number];
/** Units in these states can never take new bookings until resolved. */
export const UNBOOKABLE_UNIT_STATUSES: UnitStatus[] = ['damaged', 'retired'];

const inventoryUnitSchema = new Schema(
  {
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    vendor: { type: Schema.Types.ObjectId, ref: 'Vendor', required: true, index: true },
    serialNumber: { type: String, required: true, trim: true, uppercase: true },
    condition: { type: String, enum: PRODUCT_CONDITIONS, default: 'new' },
    status: { type: String, enum: UNIT_STATUSES, default: 'available', index: true },
    /** Bumped inside every booking transaction so concurrent bookings of a unit write-conflict. */
    lockVersion: { type: Number, default: 0 },
    notes: String,
  },
  baseOptions,
);
inventoryUnitSchema.index({ vendor: 1, serialNumber: 1 }, { unique: true });
inventoryUnitSchema.index({ product: 1, status: 1 });
export type InventoryUnitDoc = InferSchemaType<typeof inventoryUnitSchema>;
export const InventoryUnit = model('InventoryUnit', inventoryUnitSchema);

/**
 * Calendar entry for a unit over a half-open period [start, end).
 * Active reservations of any kind block the unit for that period.
 */
export const RESERVATION_KINDS = ['hold', 'rental', 'maintenance', 'blocked'] as const;
export const RESERVATION_STATUSES = ['active', 'released', 'completed'] as const;

const reservationSchema = new Schema(
  {
    unit: { type: Schema.Types.ObjectId, ref: 'InventoryUnit', required: true },
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    kind: { type: String, enum: RESERVATION_KINDS, required: true },
    start: { type: Date, required: true },
    end: { type: Date, required: true },
    status: { type: String, enum: RESERVATION_STATUSES, default: 'active' },
    orderItem: { type: Schema.Types.ObjectId, ref: 'OrderItem' },
    rental: { type: Schema.Types.ObjectId, ref: 'Rental' },
    maintenanceTicket: { type: Schema.Types.ObjectId, ref: 'MaintenanceTicket' },
    /** Only for kind=hold: checkout holds auto-release after this. */
    expiresAt: Date,
    note: String,
  },
  baseOptions,
);
reservationSchema.index({ unit: 1, status: 1, start: 1, end: 1 });
reservationSchema.index({ product: 1, status: 1, start: 1 });
reservationSchema.index({ kind: 1, status: 1, expiresAt: 1 });
export type ReservationDoc = InferSchemaType<typeof reservationSchema>;
export const Reservation = model('Reservation', reservationSchema);
