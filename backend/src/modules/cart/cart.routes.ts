import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { objectId } from '../../validators/common';
import { sendSuccess } from '../../utils/response';
import { TENURES } from '../catalog/catalog.models';
import * as svc from './cart.service';

const tenure = z.number().int().refine((t) => (TENURES as readonly number[]).includes(t), 'Invalid tenure');

export const cartRouter = Router();
cartRouter.use(authenticate, authorize('customer'));

cartRouter.get('/', async (req, res) => sendSuccess(res, await svc.viewCart(req.user!.id)));

cartRouter.post(
  '/items',
  validate({ body: z.object({ productId: objectId, tenureMonths: tenure, quantity: z.number().int().min(1).max(10).default(1), installation: z.boolean().default(false) }) }),
  async (req, res) => sendSuccess(res, await svc.addItem(req.user!.id, req.valid.body)),
);

cartRouter.patch(
  '/items/:itemId',
  validate({
    params: z.object({ itemId: objectId }),
    body: z.object({ tenureMonths: tenure.optional(), quantity: z.number().int().min(1).max(10).optional(), installation: z.boolean().optional() }).strict(),
  }),
  async (req, res) => sendSuccess(res, await svc.updateItem(req.user!.id, req.valid.params.itemId, req.valid.body)),
);

cartRouter.delete('/items/:itemId', validate({ params: z.object({ itemId: objectId }) }), async (req, res) => {
  sendSuccess(res, await svc.removeItem(req.user!.id, req.valid.params.itemId));
});

cartRouter.put('/city', validate({ body: z.object({ cityId: objectId }) }), async (req, res) => sendSuccess(res, await svc.setCity(req.user!.id, req.valid.body.cityId)));

cartRouter.post('/coupon', validate({ body: z.object({ code: z.string().trim().min(3).max(24) }) }), async (req, res) => {
  sendSuccess(res, await svc.applyCoupon(req.user!.id, req.valid.body.code));
});
cartRouter.delete('/coupon', async (req, res) => sendSuccess(res, await svc.removeCoupon(req.user!.id)));

cartRouter.delete('/', async (req, res) => {
  await svc.clearCart(req.user!.id);
  sendSuccess(res, await svc.viewCart(req.user!.id));
});
