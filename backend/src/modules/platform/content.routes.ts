import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize, optionalAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { idParam } from '../../validators/common';
import { ApiError } from '../../utils/ApiError';
import { sendCreated, sendSuccess } from '../../utils/response';
import { audit } from './audit.service';
import { notify } from '../notifications/notification.service';
import { User } from '../users/user.models';
import { ANNOUNCEMENT_AUDIENCES, Announcement, CMS_KINDS, CmsBlock } from './platform.models';

/* ---------- Public site content: FAQs, testimonials, banners, pages ---------- */
export const contentRouter = Router();

contentRouter.get('/cms/:kind', validate({ params: z.object({ kind: z.enum(CMS_KINDS) }) }), async (req, res) => {
  sendSuccess(res, await CmsBlock.find({ kind: req.valid.params.kind, isPublished: true }, { kind: 1, key: 1, title: 1, body: 1, meta: 1, displayOrder: 1 }).sort({ displayOrder: 1 }).limit(100).lean());
});

/** Active announcements for the viewer's role (everyone sees "all"). */
contentRouter.get('/announcements', optionalAuth, async (req, res) => {
  const now = new Date();
  const audiences = ['all', ...(req.user && req.user.role !== 'admin' ? [req.user.role] : [])];
  const filter: Record<string, unknown> = { isActive: true, audience: { $in: audiences }, startsAt: { $lte: now }, $or: [{ endsAt: null }, { endsAt: { $gt: now } }] };
  sendSuccess(
    res,
    await Announcement.find(filter, { title: 1, body: 1, audience: 1, startsAt: 1 })
      .sort({ startsAt: -1 })
      .limit(10)
      .lean(),
  );
});

/* ---------- Admin ---------- */
export const adminContentRouter = Router();
adminContentRouter.use(authenticate, authorize('admin'));

const cmsBody = z.object({
  kind: z.enum(CMS_KINDS),
  key: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,60}$/),
  title: z.string().trim().max(200).optional(),
  body: z.string().trim().max(10000).optional(),
  meta: z.record(z.string(), z.union([z.string().max(500), z.number(), z.boolean()])).optional(),
  displayOrder: z.number().int().min(0).max(1000).default(0),
  isPublished: z.boolean().default(true),
});

adminContentRouter.get('/cms', validate({ query: z.object({ kind: z.enum(CMS_KINDS).optional() }) }), async (req, res) => {
  sendSuccess(res, await CmsBlock.find(req.valid.query.kind ? { kind: req.valid.query.kind } : {}).sort({ kind: 1, displayOrder: 1 }).lean());
});
adminContentRouter.post('/cms', validate({ body: cmsBody }), async (req, res) => {
  const b = req.valid.body as z.infer<typeof cmsBody>;
  if (await CmsBlock.exists({ kind: b.kind, key: b.key })) throw ApiError.conflict('A block with this key already exists');
  const doc = await CmsBlock.create(b);
  await audit({ actor: req.user, action: 'cms.created', entityType: 'CmsBlock', entityId: doc._id, after: { kind: b.kind, key: b.key } });
  sendCreated(res, doc);
});
adminContentRouter.patch('/cms/:id', validate({ params: idParam, body: cmsBody.omit({ kind: true, key: true }).partial().strict() }), async (req, res) => {
  const doc = await CmsBlock.findByIdAndUpdate(req.valid.params.id, { $set: req.valid.body }, { returnDocument: 'after', runValidators: true });
  if (!doc) throw ApiError.notFound('Content block not found');
  await audit({ actor: req.user, action: 'cms.updated', entityType: 'CmsBlock', entityId: doc._id, after: req.valid.body });
  sendSuccess(res, doc);
});
adminContentRouter.delete('/cms/:id', validate({ params: idParam }), async (req, res) => {
  const doc = await CmsBlock.findByIdAndDelete(req.valid.params.id);
  if (!doc) throw ApiError.notFound('Content block not found');
  await audit({ actor: req.user, action: 'cms.deleted', entityType: 'CmsBlock', entityId: doc._id, before: { key: doc.key } });
  sendSuccess(res, { deleted: true });
});

const announcementBody = z.object({
  title: z.string().trim().min(3).max(120),
  body: z.string().trim().min(3).max(2000),
  audience: z.enum(ANNOUNCEMENT_AUDIENCES).default('all'),
  startsAt: z.coerce.date().optional(),
  endsAt: z.coerce.date().nullable().optional(),
  isActive: z.boolean().default(true),
  /** Also drop an in-app notification into each recipient's inbox. */
  notifyUsers: z.boolean().default(false),
});

adminContentRouter.get('/announcements', async (_req, res) => sendSuccess(res, await Announcement.find().sort({ createdAt: -1 }).limit(100).lean()));
adminContentRouter.post('/announcements', validate({ body: announcementBody }), async (req, res) => {
  const { notifyUsers, ...b } = req.valid.body as z.infer<typeof announcementBody>;
  const doc = await Announcement.create({ ...b, startsAt: b.startsAt ?? new Date(), createdBy: req.user!.id });
  if (notifyUsers) {
    const filter: Record<string, unknown> = b.audience === 'all' ? { role: { $ne: 'admin' }, status: 'active' } : { role: b.audience, status: 'active' };
    const users = await User.find(filter, { _id: 1 }).limit(5000).lean();
    await notify(users.map((u) => ({ user: u._id, type: 'announcement' as const, title: b.title, body: b.body.slice(0, 300) })));
  }
  await audit({ actor: req.user, action: 'announcement.created', entityType: 'Announcement', entityId: doc._id, after: { title: b.title, audience: b.audience, notifyUsers } });
  sendCreated(res, doc);
});
adminContentRouter.patch('/announcements/:id', validate({ params: idParam, body: announcementBody.omit({ notifyUsers: true }).partial().strict() }), async (req, res) => {
  const doc = await Announcement.findByIdAndUpdate(req.valid.params.id, { $set: req.valid.body }, { returnDocument: 'after', runValidators: true });
  if (!doc) throw ApiError.notFound('Announcement not found');
  sendSuccess(res, doc);
});

/** Public support contact details (no other settings are exposed). */
contentRouter.get('/support', async (_req, res) => {
  const { getSettings } = await import('./settings.service');
  const s = await getSettings();
  sendSuccess(res, { supportEmail: s.supportEmail, supportPhone: s.supportPhone || null });
});
