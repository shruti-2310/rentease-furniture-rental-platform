import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate';
import { sendSuccess } from '../../utils/response';
import { ApiError } from '../../utils/ApiError';
import { addDays, diffDays, todayIST } from '../../utils/dates';
import { Order } from '../commerce/commerce.models';
import { Delivery, Pickup } from '../operations/operations.models';
import { Rental } from '../rentals/rental.models';
import { Reservation } from '../inventory/inventory.models';
import { recentMailForE2E } from '../../utils/mailer';

/**
 * Time-travel helpers for browser end-to-end tests. Real deliveries and pickups can only be
 * completed on their scheduled day, and early returns need months of rental history, so the
 * E2E suite uses these to do what the backend tests do with direct database updates.
 *
 * Mounted only when E2E_TEST_HOOKS=true, which the env loader refuses in production.
 */
export const e2eRouter = Router();

/** Makes every delivery and pickup of an order due today. */
e2eRouter.post('/orders/:orderNumber/due-today', validate({ params: z.object({ orderNumber: z.string().min(3).max(40) }) }), async (req, res) => {
  const order = await Order.findOne({ orderNumber: req.valid.params.orderNumber }, { _id: 1 }).lean();
  if (!order) throw ApiError.notFound('Order not found');
  const today = todayIST();
  const rentals = await Rental.find({ order: order._id }, { _id: 1 }).lean();
  const [d, p] = await Promise.all([
    Delivery.updateMany({ order: order._id }, { $set: { scheduledDate: today } }),
    Pickup.updateMany({ rental: { $in: rentals.map((r) => r._id) } }, { $set: { scheduledDate: today } }),
  ]);
  sendSuccess(res, { deliveries: d.modifiedCount, pickups: p.modifiedCount });
});

/** Moves a rental (and its reservation) back in time, by `days` or so that it ends in `endsInDays`. */
e2eRouter.post(
  '/rentals/:rentalNumber/age',
  validate({ params: z.object({ rentalNumber: z.string().min(3).max(40) }), body: z.union([z.object({ days: z.number().int().min(1).max(1000) }), z.object({ endsInDays: z.number().int().min(0).max(400) })]) }),
  async (req, res) => {
    const r = await Rental.findOne({ rentalNumber: req.valid.params.rentalNumber });
    if (!r) throw ApiError.notFound('Rental not found');
    const b = req.valid.body as { days?: number; endsInDays?: number };
    const shift = b.days !== undefined ? -b.days : diffDays(addDays(todayIST(), b.endsInDays!), r.endDate);
    r.startDate = addDays(r.startDate, shift);
    r.endDate = addDays(r.endDate, shift);
    await r.save();
    const res2 = await Reservation.findById(r.reservation);
    if (res2) {
      res2.start = addDays(res2.start, shift);
      res2.end = addDays(res2.end, shift);
      await res2.save();
    }
    sendSuccess(res, { startDate: r.startDate, endDate: r.endDate });
  },
);

/** The newest email sent to an address (the dev mailer only logs mail, so tests read links here). */
e2eRouter.get('/mail', validate({ query: z.object({ to: z.string().email() }) }), async (req, res) => {
  const to = (req.valid.query as { to: string }).to.toLowerCase();
  const msg = [...recentMailForE2E].reverse().find((m) => m.to.toLowerCase() === to);
  if (!msg) throw ApiError.notFound('No email for this address');
  sendSuccess(res, msg);
});
