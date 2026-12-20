import { z } from 'zod';
import { storage } from '../utils/storage';

/** An image previously returned by POST /uploads/images. Foreign URLs are rejected. */
export const uploadedImage = z.object({
  url: z
    .string()
    .max(500)
    .refine((u) => storage().owns(u), { message: 'Upload images through /uploads/images first' }),
  publicId: z.string().max(300).optional(),
  alt: z.string().trim().max(150).default(''),
});
