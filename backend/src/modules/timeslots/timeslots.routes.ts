import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { idParam, objectId } from '../../validators/common';
import { ApiError } from '../../utils/ApiError';
import { sendCreated, sendSuccess } from '../../utils/response';
import { formatDateOnly, parseDateOnly } from '../../utils/dates';
import { audit } from '../platform/audit.service';
import { TimeSlot } from '../commerce/commerce.models';
import { ServiceArea } from '../service-areas/service-area.model';
import { deliveryWindow, slotsForDate } from './timeslots.service';

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

/** Public: slots and remaining capacity for a city on a date. */
export const timeSlotsRouter = Router();

timeSlotsRouter.get('/', validate({ query: z.object({ city: objectId, date: dateOnly.optional() }) }), async (req, res) => {
  const { earliest, latest } = await deliveryWindow();
  const date = req.valid.query.date ? parseDateOnly(req.valid.query.date) : earliest;
  const inWindow = date >= earliest && date <= latest;
  const slots = inWindow ? await slotsForDate(req.valid.query.city, date) : [];
  sendSuccess(res, { date: formatDateOnly(date), earliest: formatDateOnly(earliest), latest: formatDateOnly(latest), slots });
});

/* ---------- Admin ---------- */
const slotFields = z.object({
  city: objectId,
  label: z.string().trim().min(1).max(40),
  startMinutes: z.number().int().min(0).max(1439),
  endMinutes: z.number().int().min(1).max(1440),
  capacity: z.number().int().min(1).max(500),
  daysOfWeek: z.array(z.number().int().min(0).max(6)).min(1).max(7).default([1, 2, 3, 4, 5, 6]),
  isActive: z.boolean().default(true),
});

export const adminTimeSlotsRouter = Router();
adminTimeSlotsRouter.use(authenticate, authorize('admin'));

adminTimeSlotsRouter.get('/', validate({ query: z.object({ city: objectId.optional() }) }), async (req, res) => {
  const filter = req.valid.query.city ? { city: req.valid.query.city } : {};
  sendSuccess(res, await TimeSlot.find(filter).sort({ city: 1, startMinutes: 1 }).populate({ path: 'city', select: 'name' }).lean());
});

adminTimeSlotsRouter.post(
  '/',
  validate({ body: slotFields.refine((s) => s.endMinutes > s.startMinutes, { path: ['endMinutes'], message: 'End must be after start' }) }),
  async (req, res) => {
    const body = req.valid.body as z.infer<typeof slotFields>;
    if (!(await ServiceArea.exists({ _id: body.city, type: 'city' }))) throw ApiError.badRequest('Validation failed', { city: ['Unknown city'] });
    const slot = await TimeSlot.create(body);
    await audit({ actor: req.user, action: 'timeslot.created', entityType: 'TimeSlot', entityId: slot._id, after: body });
    sendCreated(res, slot);
  },
);

adminTimeSlotsRouter.patch('/:id', validate({ params: idParam, body: slotFields.omit({ city: true }).partial().strict() }), async (req, res) => {
  const slot = await TimeSlot.findById(req.valid.params.id);
  if (!slot) throw ApiError.notFound('Time slot not found');
  const before = slot.toObject();
  slot.set(req.valid.body);
  if (slot.endMinutes <= slot.startMinutes) throw ApiError.badRequest('Validation failed', { endMinutes: ['End must be after start'] });
  await slot.save();
  await audit({ actor: req.user, action: 'timeslot.updated', entityType: 'TimeSlot', entityId: slot._id, before, after: req.valid.body });
  sendSuccess(res, slot);
});
