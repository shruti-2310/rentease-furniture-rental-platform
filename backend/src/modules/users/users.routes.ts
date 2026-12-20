import { Router } from 'express';
import { authenticate } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { idParam } from '../../validators/common';
import { sendCreated, sendSuccess } from '../../utils/response';
import * as svc from './users.service';
import { addressBody, addressUpdateBody, updateProfileBody } from './users.validators';

export const usersRouter = Router();
usersRouter.use(authenticate);

usersRouter.patch('/me', validate({ body: updateProfileBody }), async (req, res) => {
  sendSuccess(res, { user: await svc.updateProfile(req.user!.id, req.valid.body) });
});

export const addressesRouter = Router();
addressesRouter.use(authenticate);

addressesRouter.get('/', async (req, res) => {
  sendSuccess(res, await svc.listAddresses(req.user!.id));
});

addressesRouter.post('/', validate({ body: addressBody }), async (req, res) => {
  sendCreated(res, await svc.createAddress(req.user!.id, req.valid.body));
});

addressesRouter.patch('/:id', validate({ params: idParam, body: addressUpdateBody }), async (req, res) => {
  sendSuccess(res, await svc.updateAddress(req.user!.id, req.valid.params.id, req.valid.body));
});

addressesRouter.delete('/:id', validate({ params: idParam }), async (req, res) => {
  await svc.deleteAddress(req.user!.id, req.valid.params.id);
  sendSuccess(res, { deleted: true });
});
