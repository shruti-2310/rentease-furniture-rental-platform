import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize, requireVendor } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { idParam, objectId } from '../../validators/common';
import { uploadedImage } from '../../validators/images';
import { paginationQuery } from '../../utils/pagination';
import { sendCreated, sendSuccess } from '../../utils/response';
import { TICKET_CATEGORIES, TICKET_STATUSES } from '../operations/operations.models';
import * as svc from './maintenance.service';

const listQuery = paginationQuery.extend({ status: z.enum(TICKET_STATUSES).optional(), rental: objectId.optional() });
const message = z.string().trim().min(2).max(2000);
const statusBody = z.object({
  status: z.enum(['assigned', 'in_progress', 'waiting_for_customer', 'resolved', 'rejected', 'closed']),
  message: message.optional(),
  resolution: z.string().trim().min(5).max(2000).optional(),
  assigneeUserId: objectId.optional(),
});

/* ---------- Customer: /maintenance ---------- */
export const customerMaintenanceRouter = Router();
customerMaintenanceRouter.use(authenticate, authorize('customer'));

customerMaintenanceRouter.post(
  '/',
  validate({
    body: z.object({
      rentalId: objectId,
      category: z.enum(TICKET_CATEGORIES),
      description: z.string().trim().min(10, 'Describe the issue in a few words').max(2000),
      photos: z.array(uploadedImage).max(6).default([]),
      preferredDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    }),
  }),
  async (req, res) => sendCreated(res, await svc.createTicket(req.user!, req.valid.body)),
);
customerMaintenanceRouter.get('/', validate({ query: listQuery }), async (req, res) => {
  const { items, meta } = await svc.listTickets({ customerId: req.user!.id }, req.valid.query);
  sendSuccess(res, items, 200, meta);
});
customerMaintenanceRouter.get('/:id', validate({ params: idParam }), async (req, res) => sendSuccess(res, await svc.getTicket({ customerId: req.user!.id }, req.valid.params.id)));
customerMaintenanceRouter.post('/:id/responses', validate({ params: idParam, body: z.object({ message }) }), async (req, res) => {
  sendSuccess(res, await svc.addResponse(req.user!, { customerId: req.user!.id }, req.valid.params.id, req.valid.body.message));
});
customerMaintenanceRouter.post('/:id/close', validate({ params: idParam, body: z.object({ satisfied: z.boolean(), message: message.optional() }) }), async (req, res) => {
  sendSuccess(res, await svc.customerClose(req.user!, req.valid.params.id, req.valid.body.satisfied, req.valid.body.message));
});

/* ---------- Vendor / admin / technician share the same handlers with different scopes ---------- */
function managerRouter(kind: 'vendor' | 'admin' | 'delivery') {
  const r = Router();
  if (kind === 'vendor') r.use(authenticate, authorize('vendor'), requireVendor());
  else r.use(authenticate, authorize(kind));
  const scope = (req: { user?: { id: string }; vendorId?: import('mongoose').Types.ObjectId }) =>
    kind === 'vendor' ? { vendorId: req.vendorId } : kind === 'admin' ? { admin: true } : { assigneeId: req.user!.id };

  r.get('/', validate({ query: listQuery }), async (req, res) => {
    const { items, meta } = await svc.listTickets(scope(req), req.valid.query);
    sendSuccess(res, items, 200, meta);
  });
  r.get('/:id', validate({ params: idParam }), async (req, res) => sendSuccess(res, await svc.getTicket(scope(req), req.valid.params.id)));
  r.post('/:id/status', validate({ params: idParam, body: statusBody }), async (req, res) => {
    const b = req.valid.body as z.infer<typeof statusBody>;
    sendSuccess(res, await svc.changeStatus(req.user!, scope(req), req.valid.params.id, b.status, b));
  });
  r.post('/:id/responses', validate({ params: idParam, body: z.object({ message }) }), async (req, res) => {
    sendSuccess(res, await svc.addResponse(req.user!, scope(req), req.valid.params.id, req.valid.body.message));
  });
  return r;
}

export const vendorMaintenanceRouter = managerRouter('vendor');
export const adminMaintenanceRouter = managerRouter('admin');
export const technicianMaintenanceRouter = managerRouter('delivery');
