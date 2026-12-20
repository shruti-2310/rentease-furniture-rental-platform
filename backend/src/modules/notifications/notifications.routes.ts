import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { idParam } from '../../validators/common';
import { buildMeta, paginationQuery, skipFor } from '../../utils/pagination';
import { sendSuccess } from '../../utils/response';
import { ApiError } from '../../utils/ApiError';
import { Notification } from '../engagement/engagement.models';

export const notificationsRouter = Router();
notificationsRouter.use(authenticate);

const listQuery = paginationQuery.extend({ unread: z.enum(['true', 'false']).optional() });

notificationsRouter.get('/', validate({ query: listQuery }), async (req, res) => {
  const { page, limit, unread } = req.valid.query as z.infer<typeof listQuery>;
  const filter: Record<string, unknown> = { user: req.user!.id };
  if (unread === 'true') filter.readAt = null;
  const [items, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(skipFor(page, limit)).limit(limit).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ user: req.user!.id, readAt: null }),
  ]);
  sendSuccess(res, { items, unreadCount }, 200, buildMeta(page, limit, total));
});

notificationsRouter.get('/unread-count', async (req, res) => {
  sendSuccess(res, { unreadCount: await Notification.countDocuments({ user: req.user!.id, readAt: null }) });
});

notificationsRouter.patch('/:id/read', validate({ params: idParam }), async (req, res) => {
  const n = await Notification.findOneAndUpdate(
    { _id: req.valid.params.id, user: req.user!.id },
    { $set: { readAt: new Date() } },
    { returnDocument: 'after' },
  ).lean();
  if (!n) throw ApiError.notFound('Notification not found');
  sendSuccess(res, n);
});

notificationsRouter.post('/read-all', async (req, res) => {
  const r = await Notification.updateMany({ user: req.user!.id, readAt: null }, { $set: { readAt: new Date() } });
  sendSuccess(res, { updated: r.modifiedCount });
});
