import { Router } from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../../config/env';
import { authenticate } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { ApiError } from '../../utils/ApiError';
import { sendCreated } from '../../utils/response';
import { sniffImage, storage } from '../../utils/storage';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_FILES = 10;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: MAX_FILES, fields: 5 },
  fileFilter: (_req, file, cb) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
      return cb(ApiError.badRequest('Only JPEG, PNG or WebP images are allowed'));
    }
    cb(null, true);
  },
});

// Folders are fixed per purpose; clients cannot choose arbitrary paths.
const FOLDERS = ['products', 'categories', 'vendors', 'avatars', 'maintenance', 'deliveries', 'pickups', 'damage', 'disputes', 'packages'] as const;

export const uploadsRouter = Router();

uploadsRouter.post(
  '/images',
  authenticate,
  rateLimit({ windowMs: 15 * 60 * 1000, limit: env.relaxedLimits ? 1000 : 100, standardHeaders: 'draft-8', legacyHeaders: false }),
  upload.array('images', MAX_FILES),
  validate({ body: z.object({ purpose: z.enum(FOLDERS) }) }),
  async (req, res) => {
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    if (files.length === 0) throw ApiError.badRequest('Attach at least one image in the "images" field');
    const purpose = req.valid.body.purpose as (typeof FOLDERS)[number];

    const typed = files.map((f) => ({ f, ext: sniffImage(f.buffer) }));
    const bad = typed.find((t) => !t.ext);
    if (bad) throw ApiError.badRequest(`"${bad.f.originalname}" is not a valid JPEG, PNG or WebP image`);

    const driver = storage();
    const stored = await Promise.all(typed.map((t) => driver.put(t.f.buffer, t.ext!, purpose)));
    sendCreated(res, stored);
  },
);
