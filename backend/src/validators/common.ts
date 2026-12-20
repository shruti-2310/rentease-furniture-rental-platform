import { z } from 'zod';
import { Types } from 'mongoose';

export const objectId = z
  .string()
  .refine((v) => Types.ObjectId.isValid(v) && String(new Types.ObjectId(v)) === v, { message: 'Invalid id' });

export const idParam = z.object({ id: objectId });

export const email = z.string().trim().toLowerCase().email().max(160);

/** Indian mobile: optional +91, 10 digits starting 6-9. */
export const phone = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ''))
  .pipe(z.string().regex(/^(\+91)?[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number'));

export const password = z
  .string()
  .min(8, 'At least 8 characters')
  .max(72, 'At most 72 characters')
  .regex(/[A-Za-z]/, 'Must contain a letter')
  .regex(/\d/, 'Must contain a number');

export const postalCode = z.string().trim().regex(/^\d{6}$/, 'Enter a 6-digit PIN code');

export const gstin = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'Invalid GSTIN');

export const pan = z.string().trim().toUpperCase().regex(/^[A-Z]{5}\d{4}[A-Z]$/, 'Invalid PAN');

export const nonEmpty = (max = 200) => z.string().trim().min(1, 'Required').max(max);
