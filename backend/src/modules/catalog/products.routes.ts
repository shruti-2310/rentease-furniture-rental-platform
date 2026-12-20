import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize, optionalAuth, requireVendor } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { idParam } from '../../validators/common';
import { sendCreated, sendSuccess } from '../../utils/response';
import * as svc from './products.service';
import { adminListQuery, createProductBody, plansBody, publicListQuery, reasonBody, updateProductBody, vendorListQuery } from './products.validators';

const slugParam = z.object({ slug: z.string().trim().max(100) });

/* ---------- /products (public) ---------- */
export const publicProductsRouter = Router();

publicProductsRouter.get('/', validate({ query: publicListQuery }), async (req, res) => {
  const { items, meta, facets } = await svc.publicList(req.valid.query);
  sendSuccess(res, { items, facets }, 200, meta);
});
publicProductsRouter.get('/:slug', optionalAuth, validate({ params: slugParam }), async (req, res) => {
  sendSuccess(res, await svc.publicDetail(req.valid.params.slug, req.user?.role === 'customer' ? req.user.id : undefined));
});
publicProductsRouter.get('/:slug/similar', validate({ params: slugParam }), async (req, res) => {
  sendSuccess(res, await svc.publicSimilar(req.valid.params.slug));
});

/* ---------- /vendor/products (own catalog) ---------- */
export const vendorProductsRouter = Router();
// Pending vendors may prepare drafts; submitting needs an approved account (checked below).
vendorProductsRouter.use(authenticate, authorize('vendor'), requireVendor({ approvedOnly: false }));

vendorProductsRouter.get('/', validate({ query: vendorListQuery }), async (req, res) => {
  const { items, meta } = await svc.vendorList(req.vendorId!, req.valid.query);
  sendSuccess(res, items, 200, meta);
});
vendorProductsRouter.post('/', validate({ body: createProductBody }), async (req, res) => {
  sendCreated(res, await svc.vendorCreate(req.user!, req.vendorId!, req.valid.body));
});
vendorProductsRouter.get('/:id', validate({ params: idParam }), async (req, res) => {
  sendSuccess(res, await svc.vendorGet(req.vendorId!, req.valid.params.id));
});
vendorProductsRouter.patch('/:id', validate({ params: idParam, body: updateProductBody }), async (req, res) => {
  sendSuccess(res, await svc.vendorUpdate(req.user!, req.vendorId!, req.valid.params.id, req.valid.body));
});
vendorProductsRouter.put('/:id/plans', validate({ params: idParam, body: plansBody }), async (req, res) => {
  sendSuccess(res, await svc.vendorSetPlans(req.user!, req.vendorId!, req.valid.params.id, req.valid.body));
});
vendorProductsRouter.post('/:id/submit', requireVendor({ approvedOnly: true }), validate({ params: idParam }), async (req, res) => {
  sendSuccess(res, await svc.vendorSubmit(req.user!, req.vendorId!, req.valid.params.id));
});
vendorProductsRouter.post('/:id/archive', validate({ params: idParam }), async (req, res) => {
  sendSuccess(res, await svc.vendorArchive(req.user!, req.vendorId!, req.valid.params.id));
});
vendorProductsRouter.post('/:id/restore', validate({ params: idParam }), async (req, res) => {
  sendSuccess(res, await svc.vendorRestore(req.user!, req.vendorId!, req.valid.params.id));
});
vendorProductsRouter.delete('/:id', validate({ params: idParam }), async (req, res) => {
  await svc.vendorDelete(req.user!, req.vendorId!, req.valid.params.id);
  sendSuccess(res, { deleted: true });
});

/* ---------- /admin/products (moderation) ---------- */
export const adminProductsRouter = Router();
adminProductsRouter.use(authenticate, authorize('admin'));

adminProductsRouter.get('/', validate({ query: adminListQuery }), async (req, res) => {
  const { items, meta } = await svc.adminList(req.valid.query);
  sendSuccess(res, items, 200, meta);
});
adminProductsRouter.get('/:id', validate({ params: idParam }), async (req, res) => sendSuccess(res, await svc.adminGet(req.valid.params.id)));
for (const action of ['approve', 'reject', 'suspend', 'reinstate'] as const) {
  adminProductsRouter.post(`/:id/${action}`, validate({ params: idParam, body: reasonBody }), async (req, res) => {
    sendSuccess(res, await svc.adminModerate(req.user!, req.valid.params.id, action, req.valid.body.reason));
  });
}
