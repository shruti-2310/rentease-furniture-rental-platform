import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize, requireVendor } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { email, gstin, idParam, nonEmpty, objectId, pan, phone, postalCode } from '../../validators/common';
import { paginationQuery } from '../../utils/pagination';
import { sendSuccess } from '../../utils/response';
import { storage } from '../../utils/storage';
import { VENDOR_BUSINESS_TYPES, VENDOR_SERVICES, VENDOR_STATUSES } from './vendor.models';
import * as svc from './vendors.service';

/* ---------- /vendor/profile (the signed-in vendor) ---------- */
export const vendorSelfRouter = Router();
vendorSelfRouter.use(authenticate, authorize('vendor'), requireVendor({ approvedOnly: false }));

const profileUpdate = z
  .object({
    businessName: nonEmpty(120),
    businessType: z.enum(VENDOR_BUSINESS_TYPES),
    servicesOffered: z.array(z.enum(VENDOR_SERVICES)).max(VENDOR_SERVICES.length).transform((a) => [...new Set(a)]),
    legalName: z.string().trim().max(160),
    gstin,
    pan,
    description: z.string().trim().max(2000),
    logoUrl: z.string().max(500).refine((u) => storage().owns(u), 'Upload the logo through /uploads/images').nullable(),
    contactEmail: email,
    contactPhone: phone,
    address: z.object({ line1: nonEmpty(200), line2: z.string().trim().max(200).optional(), city: objectId, postalCode }),
    serviceAreas: z.array(objectId).min(1).max(50),
    bankDetails: z.object({
      accountName: nonEmpty(120),
      accountNumber: z.string().regex(/^\d{9,18}$/, 'Enter a valid account number'),
      ifsc: z.string().trim().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Invalid IFSC'),
    }),
  })
  .partial()
  .strict();

vendorSelfRouter.get('/', async (req, res) => sendSuccess(res, await svc.getOwnProfile(req.user!.id)));
vendorSelfRouter.patch('/', validate({ body: profileUpdate }), async (req, res) => {
  sendSuccess(res, await svc.updateOwnProfile(req.user!, req.valid.body));
});

/* ---------- /admin/vendors ---------- */
export const adminVendorsRouter = Router();
adminVendorsRouter.use(authenticate, authorize('admin'));

const listQuery = paginationQuery.extend({
  status: z.enum(VENDOR_STATUSES).optional(),
  search: z.string().trim().max(100).optional(),
  city: objectId.optional(),
});

adminVendorsRouter.get('/', validate({ query: listQuery }), async (req, res) => {
  const { items, meta } = await svc.adminList(req.valid.query);
  sendSuccess(res, items, 200, meta);
});
adminVendorsRouter.get('/:id', validate({ params: idParam }), async (req, res) => sendSuccess(res, await svc.adminGet(req.valid.params.id)));

const reasonBody = z.object({ reason: z.string().trim().min(3, 'Give a short reason').max(500).optional() });
for (const action of ['approve', 'reject', 'suspend', 'reactivate'] as const) {
  adminVendorsRouter.post(`/:id/${action}`, validate({ params: idParam, body: reasonBody }), async (req, res) => {
    sendSuccess(res, await svc.adminTransition(req.user!, req.valid.params.id, action, req.valid.body.reason));
  });
}

adminVendorsRouter.patch(
  '/:id/commission',
  validate({ params: idParam, body: z.object({ commissionBps: z.number().int().min(0).max(5000).nullable() }) }),
  async (req, res) => sendSuccess(res, await svc.adminSetCommission(req.user!, req.valid.params.id, req.valid.body.commissionBps)),
);

/* ---------- /vendors/:slug (public storefront info) ---------- */
export const publicVendorsRouter = Router();
publicVendorsRouter.get('/:slug', validate({ params: z.object({ slug: z.string().max(80) }) }), async (req, res) => {
  sendSuccess(res, await svc.publicProfile(req.valid.params.slug));
});
