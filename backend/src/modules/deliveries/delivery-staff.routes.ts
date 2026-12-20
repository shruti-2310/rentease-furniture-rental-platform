import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { idParam } from '../../validators/common';
import { uploadedImage } from '../../validators/images';
import { ApiError } from '../../utils/ApiError';
import { addDays, todayIST } from '../../utils/dates';
import { sendSuccess } from '../../utils/response';
import { Delivery, Pickup } from '../operations/operations.models';
import { staffUpdateDelivery } from './deliveries.service';
import { recordInspection, staffPickedUp } from '../rentals/lifecycle.service';
import { inspectionBody } from '../rentals/rentals.routes';

/**
 * Delivery staff panel. Staff only see tasks assigned to them, and only what they
 * need to do the job: recipient name and phone, address, slot, item. No prices or payments.
 */
export const deliveryStaffRouter = Router();
deliveryStaffRouter.use(authenticate, authorize('delivery'));

const DELIVERY_FIELDS = 'scheduledDate slotLabel status address installation proofPhotos customerConfirmation failureReason history orderItem';
const PICKUP_FIELDS = 'scheduledDate slotLabel status address proofPhotos inspection history rental';

function rangeFilter(scope: string): Record<string, unknown> {
  const today = todayIST();
  if (scope === 'today') return { scheduledDate: today };
  if (scope === 'upcoming') return { scheduledDate: { $gt: today, $lte: addDays(today, 14) } };
  return {};
}

deliveryStaffRouter.get('/tasks', validate({ query: z.object({ scope: z.enum(['today', 'upcoming', 'all']).default('today'), open: z.enum(['true', 'false']).default('true') }) }), async (req, res) => {
  const { scope, open } = req.valid.query;
  const me = req.user!.id;
  const dOpen: Record<string, unknown> = open === 'true' ? { status: { $in: ['assigned', 'accepted', 'on_the_way', 'arrived', 'failed'] } } : {};
  const pOpen: Record<string, unknown> = open === 'true' ? { status: { $in: ['scheduled', 'inspection_pending'] } } : {};
  const [deliveries, pickups] = await Promise.all([
    Delivery.find({ staff: me, ...rangeFilter(scope), ...dOpen }, DELIVERY_FIELDS).sort({ scheduledDate: 1 }).limit(200).populate({ path: 'orderItem', select: 'productSnapshot.name productSnapshot.image installation' }).lean(),
    Pickup.find({ staff: me, ...rangeFilter(scope), ...pOpen }, PICKUP_FIELDS).sort({ scheduledDate: 1 }).limit(200).populate({ path: 'rental', select: 'rentalNumber product', populate: { path: 'product', select: 'name' } }).lean(),
  ]);
  sendSuccess(res, {
    deliveries: deliveries.map((d) => ({ ...d, kind: 'delivery' })),
    pickups: pickups.map((p) => ({ ...p, kind: 'pickup' })),
    counts: { deliveries: deliveries.length, pickups: pickups.length },
  });
});

deliveryStaffRouter.get('/deliveries/:id', validate({ params: idParam }), async (req, res) => {
  const d = await Delivery.findOne({ _id: req.valid.params.id, staff: req.user!.id }, DELIVERY_FIELDS).populate({ path: 'orderItem', select: 'productSnapshot installation' }).lean();
  if (!d) throw ApiError.notFound('Delivery not found');
  sendSuccess(res, d);
});

deliveryStaffRouter.post(
  '/deliveries/:id/status',
  validate({
    params: idParam,
    body: z.object({
      status: z.enum(['accepted', 'on_the_way', 'arrived', 'delivered', 'failed', 'completed']),
      note: z.string().trim().max(500).optional(),
      failureReason: z.string().trim().min(3).max(300).optional(),
      photos: z.array(uploadedImage).max(10).optional(),
      customerName: z.string().trim().min(2).max(100).optional(),
    }),
  }),
  async (req, res) => sendSuccess(res, await staffUpdateDelivery(req.user!, req.valid.params.id, req.valid.body)),
);

deliveryStaffRouter.get('/pickups/:id', validate({ params: idParam }), async (req, res) => {
  const p = await Pickup.findOne({ _id: req.valid.params.id, staff: req.user!.id }, PICKUP_FIELDS).populate({ path: 'rental', select: 'rentalNumber product unit', populate: [{ path: 'product', select: 'name' }, { path: 'unit', select: 'serialNumber' }] }).lean();
  if (!p) throw ApiError.notFound('Pickup not found');
  sendSuccess(res, p);
});

deliveryStaffRouter.post('/pickups/:id/picked-up', validate({ params: idParam, body: z.object({ photos: z.array(uploadedImage).min(1).max(10), note: z.string().trim().max(500).optional() }) }), async (req, res) => {
  sendSuccess(res, await staffPickedUp(req.user!, req.valid.params.id, req.valid.body.photos, req.valid.body.note));
});

deliveryStaffRouter.post('/pickups/:id/inspection', validate({ params: idParam, body: inspectionBody }), async (req, res) => {
  sendSuccess(res, await recordInspection(req.user!, { staffUserId: req.user!.id }, req.valid.params.id, req.valid.body));
});
