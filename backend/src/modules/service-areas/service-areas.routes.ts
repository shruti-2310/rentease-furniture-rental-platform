import { Router } from 'express';
import { z } from 'zod';
import { Types } from 'mongoose';
import { validate } from '../../middleware/validate';
import { idParam, objectId } from '../../validators/common';
import { authenticate, authorize } from '../../middleware/auth';
import { ApiError } from '../../utils/ApiError';
import { sendCreated } from '../../utils/response';
import { slugify } from '../../utils/slug';
import { audit } from '../platform/audit.service';
import { Address } from '../users/user.models';
import { Vendor } from '../vendors/vendor.models';
import { Order } from '../commerce/commerce.models';
import { sendSuccess } from '../../utils/response';
import { SERVICE_AREA_TYPES, ServiceArea } from './service-area.model';

/** Public reads + admin CRUD for the country → state → city → area tree. */
export const serviceAreasRouter = Router();

const listQuery = z.object({
  type: z.enum(SERVICE_AREA_TYPES).optional(),
  parent: objectId.optional(),
});

serviceAreasRouter.get('/', validate({ query: listQuery }), async (req, res) => {
  const { type, parent } = req.valid.query as z.infer<typeof listQuery>;
  const filter: Record<string, unknown> = { isActive: true };
  if (type) filter.type = type;
  if (parent) filter.parent = parent;
  const areas = await ServiceArea.find(filter, { name: 1, slug: 1, type: 1, parent: 1, deliveryAvailable: 1, pickupAvailable: 1, postalCodes: 1 })
    .sort({ name: 1 })
    .limit(500)
    .lean();
  sendSuccess(res, areas);
});

/** Cities customers can pick in the location selector. */
serviceAreasRouter.get('/cities', async (_req, res) => {
  const cities = await ServiceArea.find({ type: 'city', isActive: true }, { name: 1, slug: 1, parent: 1, deliveryAvailable: 1 })
    .populate({ path: 'parent', select: 'name' })
    .sort({ name: 1 })
    .lean();
  sendSuccess(res, cities);
});

/* ---------- Admin CRUD ---------- */
const CHILD_TYPE: Record<string, (typeof SERVICE_AREA_TYPES)[number] | null> = { country: 'state', state: 'city', city: 'area', area: null };

const areaBody = z.object({
  name: z.string().trim().min(1).max(80),
  type: z.enum(SERVICE_AREA_TYPES),
  parent: objectId.nullable().default(null),
  postalCodes: z.array(z.string().regex(/^\d{6}$/)).max(200).default([]),
  deliveryAvailable: z.boolean().default(true),
  pickupAvailable: z.boolean().default(true),
  deliveryChargePaise: z.number().int().min(0).nullable().default(null),
  isActive: z.boolean().default(true),
});
const areaUpdate = z
  .object({
    name: z.string().trim().min(1).max(80),
    postalCodes: z.array(z.string().regex(/^\d{6}$/)).max(200),
    deliveryAvailable: z.boolean(),
    pickupAvailable: z.boolean(),
    deliveryChargePaise: z.number().int().min(0).nullable(),
    isActive: z.boolean(),
  })
  .partial()
  .strict();

serviceAreasRouter.get('/admin/all', authenticate, authorize('admin'), async (_req, res) => {
  sendSuccess(res, await ServiceArea.find().sort({ type: 1, name: 1 }).lean());
});

serviceAreasRouter.post('/', authenticate, authorize('admin'), validate({ body: areaBody }), async (req, res) => {
  const body = req.valid.body as z.infer<typeof areaBody>;
  if (body.type === 'country') {
    if (body.parent) throw ApiError.badRequest('Validation failed', { parent: ['A country has no parent'] });
  } else {
    const parent = body.parent ? await ServiceArea.findById(body.parent).lean() : null;
    if (!parent || CHILD_TYPE[parent.type] !== body.type) {
      throw ApiError.badRequest('Validation failed', { parent: [`A ${body.type} must be inside a ${Object.keys(CHILD_TYPE).find((k) => CHILD_TYPE[k] === body.type)}`] });
    }
  }
  const slug = slugify(body.name);
  if (await ServiceArea.exists({ parent: body.parent, slug })) throw ApiError.conflict('An area with this name already exists here');
  const area = await ServiceArea.create({ ...body, deliveryChargePaise: body.deliveryChargePaise ?? undefined, parent: body.parent ? new Types.ObjectId(body.parent) : null, slug });
  await audit({ actor: req.user, action: 'service_area.created', entityType: 'ServiceArea', entityId: area._id, after: body });
  sendCreated(res, area);
});

serviceAreasRouter.patch('/:id', authenticate, authorize('admin'), validate({ params: idParam, body: areaUpdate }), async (req, res) => {
  const area = await ServiceArea.findById(req.valid.params.id);
  if (!area) throw ApiError.notFound('Service area not found');
  const before = area.toObject();
  const body = req.valid.body as z.infer<typeof areaUpdate>;
  if (body.name && body.name !== area.name) {
    const slug = slugify(body.name);
    if (await ServiceArea.exists({ parent: area.parent, slug, _id: { $ne: area._id } })) throw ApiError.conflict('An area with this name already exists here');
    area.slug = slug;
  }
  area.set(body);
  await area.save();
  await audit({ actor: req.user, action: 'service_area.updated', entityType: 'ServiceArea', entityId: area._id, before, after: body });
  sendSuccess(res, area);
});

serviceAreasRouter.delete('/:id', authenticate, authorize('admin'), validate({ params: idParam }), async (req, res) => {
  const id = req.valid.params.id;
  const area = await ServiceArea.findById(id);
  if (!area) throw ApiError.notFound('Service area not found');
  if (await ServiceArea.exists({ parent: id })) throw ApiError.conflict('Remove the areas inside it first');
  const inUse = await Promise.all([
    Address.exists({ $or: [{ city: id }, { area: id }] }),
    Vendor.exists({ serviceAreas: id }),
    Order.exists({ city: id }),
  ]);
  if (inUse.some(Boolean)) throw ApiError.conflict('This area is in use. Deactivate it instead of deleting.');
  await area.deleteOne();
  await audit({ actor: req.user, action: 'service_area.deleted', entityType: 'ServiceArea', entityId: area._id, before: { name: area.name } });
  sendSuccess(res, { deleted: true });
});
