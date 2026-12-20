import { Types, type ClientSession } from 'mongoose';
import { ApiError } from '../../utils/ApiError';
import { addDays } from '../../utils/dates';
import { getSettings } from '../platform/settings.service';
import { InventoryUnit, Reservation, type UnitStatus } from './inventory.models';

/**
 * Reservation engine.
 *
 * A unit is free for [start, end) when no *blocking* reservation overlaps the
 * period widened by the turnaround buffer on both sides. Blocking = status
 * "active", excluding checkout holds whose expiresAt has passed.
 *
 * Booking runs inside the caller's transaction and bumps the chosen unit's
 * lockVersion. Two transactions choosing the same unit therefore write-conflict:
 * MongoDB aborts one, withTransaction retries it, and the retry re-checks
 * availability and sees the first booking. That gives per-unit serialisable
 * booking without global locks.
 */

/** Units in these physical states can take bookings for (non-overlapping) dates. */
export const BOOKABLE_UNIT_STATUSES: UnitStatus[] = ['available', 'reserved', 'rented'];

export function blockingFilter(now = new Date()): Record<string, unknown> {
  return { status: 'active', $or: [{ kind: { $ne: 'hold' } }, { expiresAt: { $gt: now } }] };
}

function overlapFilter(start: Date, end: Date, bufferDays: number): Record<string, unknown> {
  // other.start < end + buffer  AND  other.end > start − buffer
  return { start: { $lt: addDays(end, bufferDays) }, end: { $gt: addDays(start, -bufferDays) } };
}

async function bufferDays(session?: ClientSession) {
  return (await getSettings(session)).turnaroundDays ?? 0;
}

/** Ids of the product's units that are free for the whole period. */
export async function freeUnitIds(
  productId: Types.ObjectId | string,
  start: Date,
  end: Date,
  opts: { session?: ClientSession; excludeUnits?: Types.ObjectId[]; ignoreReservation?: Types.ObjectId } = {},
): Promise<Types.ObjectId[]> {
  if (end <= start) throw ApiError.badRequest('End date must be after start date');
  const units = await InventoryUnit.find(
    { product: productId, status: { $in: BOOKABLE_UNIT_STATUSES }, ...(opts.excludeUnits?.length ? { _id: { $nin: opts.excludeUnits } } : {}) },
    { _id: 1 },
  )
    .sort({ createdAt: 1 })
    .session(opts.session ?? null)
    .lean();
  if (units.length === 0) return [];
  const buffer = await bufferDays(opts.session);
  const busy = await Reservation.distinct('unit', {
    unit: { $in: units.map((u) => u._id) },
    ...blockingFilter(),
    ...overlapFilter(start, end, buffer),
    ...(opts.ignoreReservation ? { _id: { $ne: opts.ignoreReservation } } : {}),
  }).session(opts.session ?? null);
  const busySet = new Set(busy.map(String));
  return units.map((u) => u._id).filter((id) => !busySet.has(String(id)));
}

export async function countFree(productId: Types.ObjectId | string, start: Date, end: Date) {
  return (await freeUnitIds(productId, start, end)).length;
}

export interface ReserveInput {
  productId: Types.ObjectId | string;
  start: Date;
  end: Date;
  kind: 'hold' | 'rental' | 'maintenance' | 'blocked';
  expiresAt?: Date;
  note?: string;
  /** Book this exact unit (maintenance / extension). Otherwise the engine picks one. */
  unitId?: Types.ObjectId | string;
  /** Units already taken earlier in the same order (quantity > 1). */
  excludeUnits?: Types.ObjectId[];
  maintenanceTicket?: Types.ObjectId;
}

/** Reserves one unit inside `session`. Throws 409 when nothing is free. */
export async function reserveUnit(input: ReserveInput, session: ClientSession) {
  let unitId: Types.ObjectId;
  if (input.unitId) {
    unitId = new Types.ObjectId(String(input.unitId));
    const free = await freeUnitIds(input.productId, input.start, input.end, { session });
    const unit = await InventoryUnit.findById(unitId, { status: 1 }).session(session).lean();
    // Maintenance/blocks may be placed on units that are not currently bookable.
    const unitFree =
      free.some((u) => u.equals(unitId)) ||
      ((input.kind === 'maintenance' || input.kind === 'blocked') &&
        unit &&
        !(await Reservation.exists({ unit: unitId, ...blockingFilter(), ...overlapFilter(input.start, input.end, 0) }).session(session)));
    if (!unitFree) throw ApiError.conflict('This unit is already booked for part of that period');
  } else {
    const free = await freeUnitIds(input.productId, input.start, input.end, { session, excludeUnits: input.excludeUnits });
    if (free.length === 0) throw ApiError.conflict('Not available for the selected dates', { code: 'UNAVAILABLE' });
    unitId = free[0];
  }

  // The write that serialises concurrent bookings of this unit.
  const locked = await InventoryUnit.updateOne({ _id: unitId }, { $inc: { lockVersion: 1 } }, { session });
  if (locked.matchedCount !== 1) throw ApiError.conflict('Unit no longer exists');

  const [reservation] = await Reservation.create(
    [
      {
        unit: unitId,
        product: input.productId,
        kind: input.kind,
        start: input.start,
        end: input.end,
        status: 'active',
        expiresAt: input.kind === 'hold' ? input.expiresAt : undefined,
        note: input.note,
        maintenanceTicket: input.maintenanceTicket,
      },
    ],
    { session },
  );
  return reservation;
}

/** Turns a checkout hold into a confirmed rental reservation (or re-books if it lapsed). */
export async function confirmHold(reservationId: Types.ObjectId, links: { orderItem: Types.ObjectId; rental?: Types.ObjectId }, session: ClientSession) {
  const r = await Reservation.findById(reservationId).session(session);
  if (!r) throw ApiError.conflict('Reservation missing');
  const lapsed = r.kind === 'hold' && (r.status !== 'active' || !r.expiresAt || r.expiresAt <= new Date());
  if (lapsed) {
    // Hold expired: the unit may still be free, so check again before confirming.
    const free = await freeUnitIds(r.product, r.start, r.end, { session, ignoreReservation: r._id });
    if (!free.some((u) => u.equals(r.unit))) throw ApiError.conflict('Your reservation expired and the item was booked by someone else');
    await InventoryUnit.updateOne({ _id: r.unit }, { $inc: { lockVersion: 1 } }, { session });
  }
  r.kind = 'rental';
  r.status = 'active';
  r.expiresAt = undefined;
  r.orderItem = links.orderItem;
  if (links.rental) r.rental = links.rental;
  await r.save({ session });
  return r;
}

export async function releaseReservation(reservationId: Types.ObjectId | string, session?: ClientSession) {
  await Reservation.updateOne({ _id: reservationId, status: 'active' }, { $set: { status: 'released' } }, { session });
}

/** Moves a reservation's end date (rental extension / early return), re-checking the new tail. */
export async function moveReservationEnd(reservationId: Types.ObjectId, newEnd: Date, session: ClientSession) {
  const r = await Reservation.findById(reservationId).session(session);
  if (!r || r.status !== 'active') throw ApiError.conflict('Reservation is not active');
  if (newEnd > r.end) {
    const buffer = await bufferDays(session);
    const clash = await Reservation.exists({
      unit: r.unit,
      _id: { $ne: r._id },
      ...blockingFilter(),
      ...overlapFilter(r.end, newEnd, buffer),
    }).session(session);
    if (clash) throw ApiError.conflict('This item is booked by another customer after your current end date');
  }
  await InventoryUnit.updateOne({ _id: r.unit }, { $inc: { lockVersion: 1 } }, { session });
  r.end = newEnd;
  await r.save({ session });
  return r;
}

/** Marks expired checkout holds as released. Returns how many were released. */
export async function releaseExpiredHolds(now = new Date()) {
  const r = await Reservation.updateMany({ kind: 'hold', status: 'active', expiresAt: { $lte: now } }, { $set: { status: 'released' } });
  return r.modifiedCount;
}

/**
 * Day-by-day availability for a product: how many units are free on each day.
 * A day counts as blocked for a unit if any blocking reservation (with buffer) covers it.
 */
export async function availabilityCalendar(productId: Types.ObjectId | string, from: Date, days: number) {
  const to = addDays(from, days);
  const units = await InventoryUnit.find({ product: productId, status: { $in: BOOKABLE_UNIT_STATUSES } }, { _id: 1 }).lean();
  const buffer = await bufferDays();
  const reservations = await Reservation.find(
    { unit: { $in: units.map((u) => u._id) }, ...blockingFilter(), ...overlapFilter(from, to, buffer) },
    { unit: 1, start: 1, end: 1, kind: 1 },
  ).lean();

  const out: Array<{ date: string; available: number; total: number; maintenance: number; booked: number }> = [];
  for (let i = 0; i < days; i++) {
    const day = addDays(from, i);
    const next = addDays(day, 1);
    let booked = 0;
    let maintenance = 0;
    for (const u of units) {
      const hit = reservations.find((r) => r.unit.equals(u._id) && r.start < addDays(next, buffer) && r.end > addDays(day, -buffer));
      if (hit) {
        if (hit.kind === 'maintenance' || hit.kind === 'blocked') maintenance++;
        else booked++;
      }
    }
    out.push({ date: day.toISOString().slice(0, 10), total: units.length, booked, maintenance, available: units.length - booked - maintenance });
  }
  return out;
}
