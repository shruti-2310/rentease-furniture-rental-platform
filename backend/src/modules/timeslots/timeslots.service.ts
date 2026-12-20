import type { ClientSession, Types } from 'mongoose';
import { ApiError } from '../../utils/ApiError';
import { addDays, formatDateOnly, todayIST } from '../../utils/dates';
import { Counter } from '../platform/platform.models';
import { getSettings } from '../platform/settings.service';
import { TimeSlot } from '../commerce/commerce.models';

/** Slot usage is tracked with an atomic counter per slot per date. */
const usageKey = (slotId: Types.ObjectId | string, date: Date) => `slot:${String(slotId)}:${formatDateOnly(date)}`;

export async function deliveryWindow() {
  const s = await getSettings();
  const earliest = addDays(todayIST(), s.minLeadDays ?? 1);
  const latest = addDays(todayIST(), s.maxAdvanceDays ?? 30);
  return { earliest, latest };
}

export async function assertDeliveryDate(date: Date) {
  const { earliest, latest } = await deliveryWindow();
  if (date < earliest) throw ApiError.badRequest('Validation failed', { deliveryDate: [`The earliest delivery date is ${formatDateOnly(earliest)}`] });
  if (date > latest) throw ApiError.badRequest('Validation failed', { deliveryDate: [`Delivery can be booked up to ${formatDateOnly(latest)}`] });
}

export async function slotsForDate(cityId: string, date: Date) {
  const slots = await TimeSlot.find({ city: cityId, isActive: true }).sort({ startMinutes: 1 }).lean();
  const day = date.getUTCDay();
  const usage = await Counter.find({ _id: { $in: slots.map((s) => usageKey(s._id, date)) } }).lean();
  const used = new Map(usage.map((u) => [u._id, u.seq]));
  return slots.map((s) => {
    const booked = used.get(usageKey(s._id, date)) ?? 0;
    const runsToday = s.daysOfWeek.includes(day);
    return {
      _id: s._id,
      label: s.label,
      startMinutes: s.startMinutes,
      endMinutes: s.endMinutes,
      capacity: s.capacity,
      remaining: runsToday ? Math.max(0, s.capacity - booked) : 0,
      available: runsToday && booked < s.capacity,
    };
  });
}

/** Takes one place in a slot inside the order transaction; aborting the transaction gives it back. */
export async function bookSlot(slotId: string, cityId: string, date: Date, session: ClientSession) {
  const slot = await TimeSlot.findOne({ _id: slotId, city: cityId, isActive: true }).session(session).lean();
  if (!slot) throw ApiError.badRequest('Validation failed', { slotId: ['This delivery slot is not available for your city'] });
  if (!slot.daysOfWeek.includes(date.getUTCDay())) throw ApiError.badRequest('Validation failed', { slotId: ['This slot does not run on the selected day'] });
  const c = await Counter.findOneAndUpdate({ _id: usageKey(slot._id, date) }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after', session });
  if (c!.seq > slot.capacity) throw ApiError.conflict('This delivery slot just filled up. Please pick another slot.');
  return slot;
}

export async function releaseSlot(slotId: Types.ObjectId | string, date: Date, session?: ClientSession) {
  await Counter.updateOne({ _id: usageKey(slotId, date), seq: { $gt: 0 } }, { $inc: { seq: -1 } }, { session });
}

/** Default windows for a new city. */
export const DEFAULT_SLOTS = [
  { label: '9 AM – 12 PM', startMinutes: 540, endMinutes: 720 },
  { label: '12 PM – 3 PM', startMinutes: 720, endMinutes: 900 },
  { label: '3 PM – 6 PM', startMinutes: 900, endMinutes: 1080 },
  { label: '6 PM – 9 PM', startMinutes: 1080, endMinutes: 1260 },
];
