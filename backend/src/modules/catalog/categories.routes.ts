import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { idParam, nonEmpty, objectId } from '../../validators/common';
import { uploadedImage } from '../../validators/images';
import { ApiError } from '../../utils/ApiError';
import { sendCreated, sendSuccess } from '../../utils/response';
import { slugify } from '../../utils/slug';
import { audit } from '../platform/audit.service';
import { CATEGORY_GROUPS, Category, Product } from './catalog.models';

export const categoriesRouter = Router();

type CategoryLean = { _id: unknown; parent?: unknown; displayOrder: number; name: string };

function buildTree<T extends CategoryLean>(all: T[]) {
  const top = all.filter((c) => !c.parent);
  return top.map((c) => ({ ...c, children: all.filter((s) => String(s.parent) === String(c._id)) }));
}

/** Public: visible categories as a 2-level tree, with approved-product counts. */
categoriesRouter.get('/', async (_req, res) => {
  const all = await Category.find({ isVisible: true }).sort({ displayOrder: 1, name: 1 }).lean();
  const counts = await Product.aggregate<{ _id: unknown; n: number }>([
    { $match: { status: 'approved' } },
    { $group: { _id: '$category', n: { $sum: 1 } } },
  ]);
  const subCounts = await Product.aggregate<{ _id: unknown; n: number }>([
    { $match: { status: 'approved', subcategory: { $ne: null } } },
    { $group: { _id: '$subcategory', n: { $sum: 1 } } },
  ]);
  const countMap = new Map([...counts, ...subCounts].map((c) => [String(c._id), c.n]));
  const withCounts = all.map((c) => ({ ...c, productCount: countMap.get(String(c._id)) ?? 0 }));
  sendSuccess(res, buildTree(withCounts));
});

categoriesRouter.get('/:slug', validate({ params: z.object({ slug: z.string().max(80) }) }), async (req, res) => {
  const cat = await Category.findOne({ slug: req.valid.params.slug, isVisible: true }).lean();
  if (!cat) throw ApiError.notFound('Category not found');
  const [parent, children] = await Promise.all([
    cat.parent ? Category.findById(cat.parent, { name: 1, slug: 1 }).lean() : null,
    Category.find({ parent: cat._id, isVisible: true }).sort({ displayOrder: 1 }).lean(),
  ]);
  sendSuccess(res, { ...cat, parent, children });
});

/* ---------- Admin ---------- */
const createBody = z.object({
  name: nonEmpty(60),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]+$/).max(60).optional(),
  parent: objectId.nullable().optional(),
  group: z.enum(CATEGORY_GROUPS).optional(),
  description: z.string().trim().max(500).optional(),
  image: uploadedImage.nullable().optional(),
  isVisible: z.boolean().default(true),
  displayOrder: z.number().int().min(0).max(10000).default(0),
});
const updateBody = createBody.partial().omit({ parent: true }).extend({ isVisible: z.boolean().optional(), displayOrder: z.number().int().min(0).max(10000).optional() });

categoriesRouter.get('/admin/all', authenticate, authorize('admin'), async (_req, res) => {
  const all = await Category.find().sort({ displayOrder: 1, name: 1 }).lean();
  sendSuccess(res, buildTree(all));
});

categoriesRouter.post('/', authenticate, authorize('admin'), validate({ body: createBody }), async (req, res) => {
  const body = req.valid.body as z.infer<typeof createBody>;
  let group = body.group;
  if (body.parent) {
    const parent = await Category.findById(body.parent).lean();
    if (!parent) throw ApiError.badRequest('Validation failed', { parent: ['Parent category not found'] });
    if (parent.parent) throw ApiError.unprocessable('Categories can only be nested two levels deep');
    group = parent.group as typeof group; // subcategories inherit the group
  }
  if (!group) throw ApiError.badRequest('Validation failed', { group: ['Group is required for top-level categories'] });
  const slug = body.slug ?? slugify(body.name);
  if (await Category.exists({ slug })) throw ApiError.conflict('A category with this slug already exists');
  const cat = await Category.create({ ...body, slug, group, parent: body.parent ?? null });
  await audit({ actor: req.user, action: 'category.created', entityType: 'Category', entityId: cat._id, after: { name: cat.name } });
  sendCreated(res, cat);
});

categoriesRouter.patch('/:id', authenticate, authorize('admin'), validate({ params: idParam, body: updateBody }), async (req, res) => {
  const body = req.valid.body as z.infer<typeof updateBody>;
  const cat = await Category.findById(req.valid.params.id);
  if (!cat) throw ApiError.notFound('Category not found');
  if (body.group && cat.parent) throw ApiError.unprocessable('Subcategories inherit their group from the parent');
  if (body.slug && body.slug !== cat.slug && (await Category.exists({ slug: body.slug }))) throw ApiError.conflict('Slug already in use');
  const before = { name: cat.name, isVisible: cat.isVisible };
  cat.set(body);
  await cat.save();
  if (body.group && !cat.parent) await Category.updateMany({ parent: cat._id }, { $set: { group: body.group } });
  await audit({ actor: req.user, action: 'category.updated', entityType: 'Category', entityId: cat._id, before, after: body });
  sendSuccess(res, cat);
});

categoriesRouter.delete('/:id', authenticate, authorize('admin'), validate({ params: idParam }), async (req, res) => {
  const id = req.valid.params.id;
  const cat = await Category.findById(id);
  if (!cat) throw ApiError.notFound('Category not found');
  if (await Category.exists({ parent: id })) throw ApiError.conflict('Delete or move its subcategories first');
  if (await Product.exists({ $or: [{ category: id }, { subcategory: id }] })) {
    throw ApiError.conflict('Products use this category. Hide it instead of deleting.');
  }
  await cat.deleteOne();
  await audit({ actor: req.user, action: 'category.deleted', entityType: 'Category', entityId: cat._id, before: { name: cat.name } });
  sendSuccess(res, { deleted: true });
});
