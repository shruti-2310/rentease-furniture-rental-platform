import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize, requireVendor } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { idParam, objectId } from '../../validators/common';
import { env } from '../../config/env';
import { ApiError } from '../../utils/ApiError';
import { buildMeta, paginationQuery, skipFor } from '../../utils/pagination';
import { escapeRegex } from '../../utils/slug';
import { sendCreated, sendSuccess } from '../../utils/response';
import { ORDER_ITEM_STATUSES, ORDER_STATUSES, Order } from '../commerce/commerce.models';
import { Payment } from '../payments/payment.models';
import * as svc from './orders.service';
import { completeSimplePayment } from '../payments/billing.service';

const checkoutBody = z.object({
  addressId: objectId,
  deliveryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
  slotId: objectId,
  acceptTerms: z.boolean().optional(),
  notes: z.string().trim().max(500).optional(),
});

/* ---------- Customer ---------- */
export const checkoutRouter = Router();
checkoutRouter.use(authenticate, authorize('customer'));
checkoutRouter.post('/preview', validate({ body: checkoutBody }), async (req, res) => sendSuccess(res, await svc.checkoutPreview(req.user!, req.valid.body)));

export const ordersRouter = Router();
ordersRouter.use(authenticate, authorize('customer'));

ordersRouter.post('/', validate({ body: checkoutBody.extend({ acceptTerms: z.literal(true, { error: 'Please accept the rental terms' }) }) }), async (req, res) => {
  sendCreated(res, await svc.placeOrder(req.user!, req.valid.body));
});
ordersRouter.get('/', validate({ query: paginationQuery.extend({ status: z.enum(ORDER_STATUSES).optional() }) }), async (req, res) => {
  const { items, meta } = await svc.listCustomerOrders(req.user!.id, req.valid.query);
  sendSuccess(res, items, 200, meta);
});
ordersRouter.get('/:id', validate({ params: idParam }), async (req, res) => sendSuccess(res, await svc.getOrderForCustomer(req.user!, req.valid.params.id)));
ordersRouter.get('/:id/cancellation', validate({ params: idParam }), async (req, res) => sendSuccess(res, await svc.cancellationQuote(req.user!, req.valid.params.id)));
ordersRouter.post('/:id/cancel', validate({ params: idParam, body: z.object({ reason: z.string().trim().min(3).max(300) }) }), async (req, res) => {
  sendSuccess(res, await svc.cancelOrder(req.user!, req.valid.params.id, req.valid.body.reason));
});
ordersRouter.post('/:id/pay', validate({ params: idParam }), async (req, res) => sendSuccess(res, await svc.retryPayment(req.user!, req.valid.params.id)));

/* ---------- Payments ---------- */
export const paymentsRouter = Router();
paymentsRouter.use(authenticate);

paymentsRouter.get('/', authorize('customer'), validate({ query: paginationQuery }), async (req, res) => {
  const { page, limit } = req.valid.query;
  const filter = { customer: req.user!.id };
  const [items, total] = await Promise.all([
    Payment.find(filter, { gatewayRef: 0 }).sort({ createdAt: -1 }).skip(skipFor(page, limit)).limit(limit).populate({ path: 'order', select: 'orderNumber' }).lean(),
    Payment.countDocuments(filter),
  ]);
  sendSuccess(res, items, 200, buildMeta(page, limit, total));
});

/**
 * MOCK GATEWAY ONLY. Simulates the customer completing (or failing) payment.
 * Responses always carry isSimulated: true. Disabled unless PAYMENT_DRIVER=mock.
 */
paymentsRouter.post(
  '/:id/mock/confirm',
  authorize('customer', 'admin'),
  validate({ params: idParam, body: z.object({ outcome: z.enum(['success', 'failure']), failureReason: z.string().trim().max(200).optional() }) }),
  async (req, res) => {
    if (env.PAYMENT_DRIVER !== 'mock') throw ApiError.notFound();
    const payment = await Payment.findById(req.valid.params.id, { gateway: 1, purpose: 1 }).lean();
    if (!payment || payment.gateway !== 'mock') throw ApiError.notFound('Payment not found');
    const notice = 'Simulated payment: no real money was charged.';
    if (payment.purpose !== 'order') {
      const p = await completeSimplePayment(req.valid.params.id, req.valid.body.outcome, req.user!, req.valid.body.failureReason);
      sendSuccess(res, { payment: p, simulated: true, notice });
      return;
    }
    const r = await svc.completeOrderPayment(req.valid.params.id, req.valid.body.outcome, req.user!, req.valid.body.failureReason);
    sendSuccess(res, { ...r, simulated: true, notice });
  },
);

/* ---------- Vendor bookings ---------- */
export const vendorBookingsRouter = Router();
vendorBookingsRouter.use(authenticate, authorize('vendor'), requireVendor());

vendorBookingsRouter.get('/', validate({ query: paginationQuery.extend({ status: z.enum(ORDER_ITEM_STATUSES).optional() }) }), async (req, res) => {
  const { items, meta } = await svc.vendorBookings(req.vendorId!, req.valid.query);
  sendSuccess(res, items, 200, meta);
});
vendorBookingsRouter.get('/:id', validate({ params: idParam }), async (req, res) => sendSuccess(res, await svc.vendorBooking(req.vendorId!, req.valid.params.id)));
vendorBookingsRouter.post('/:id/confirm', validate({ params: idParam }), async (req, res) => sendSuccess(res, await svc.vendorDecide(req.user!, req.vendorId!, req.valid.params.id, 'confirm')));
vendorBookingsRouter.post('/:id/reject', validate({ params: idParam, body: z.object({ reason: z.string().trim().min(3).max(300) }) }), async (req, res) => {
  sendSuccess(res, await svc.vendorDecide(req.user!, req.vendorId!, req.valid.params.id, 'reject', req.valid.body.reason));
});

/* ---------- Admin orders ---------- */
export const adminOrdersRouter = Router();
adminOrdersRouter.use(authenticate, authorize('admin'));

const adminQuery = paginationQuery.extend({
  status: z.enum(ORDER_STATUSES).optional(),
  search: z.string().trim().max(40).optional(), // order number
  customer: objectId.optional(),
  vendor: objectId.optional(),
  city: objectId.optional(),
});

adminOrdersRouter.get('/', validate({ query: adminQuery }), async (req, res) => {
  const q = req.valid.query as z.infer<typeof adminQuery>;
  const filter: Record<string, unknown> = {};
  if (q.status) filter.status = q.status;
  if (q.customer) filter.customer = q.customer;
  if (q.vendor) filter.vendors = q.vendor;
  if (q.city) filter.city = q.city;
  if (q.search) filter.orderNumber = new RegExp(escapeRegex(q.search), 'i');
  const [items, total] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1 }).skip(skipFor(q.page, q.limit)).limit(q.limit).populate({ path: 'customer', select: 'name email' }).populate({ path: 'vendors', select: 'businessName' }).lean(),
    Order.countDocuments(filter),
  ]);
  sendSuccess(res, items, 200, buildMeta(q.page, q.limit, total));
});
adminOrdersRouter.get('/:id', validate({ params: idParam }), async (req, res) => sendSuccess(res, await svc.getOrderForCustomer(req.user!, req.valid.params.id)));
adminOrdersRouter.post('/:id/cancel', validate({ params: idParam, body: z.object({ reason: z.string().trim().min(3).max(300) }) }), async (req, res) => {
  sendSuccess(res, await svc.cancelOrder(req.user!, req.valid.params.id, req.valid.body.reason));
});
