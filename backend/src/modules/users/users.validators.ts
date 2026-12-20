import { z } from 'zod';
import { nonEmpty, objectId, phone, postalCode } from '../../validators/common';

export const updateProfileBody = z
  .object({
    name: nonEmpty(100).optional(),
    phone: phone.optional(),
    avatarUrl: z.url().max(500).optional(),
    preferredCity: objectId.nullable().optional(),
    notificationPrefs: z.object({ email: z.boolean(), inApp: z.boolean() }).partial().optional(),
  })
  .strict();

const addressFields = z.object({
  label: z.string().trim().max(30),
  fullName: nonEmpty(100),
  phone,
  line1: nonEmpty(200),
  line2: z.string().trim().max(200).optional(),
  landmark: z.string().trim().max(120).optional(),
  city: objectId,
  area: objectId.optional(),
  postalCode,
  isDefault: z.boolean(),
});

export const addressBody = addressFields.extend({
  label: addressFields.shape.label.default('Home'),
  isDefault: z.boolean().default(false),
});

/** No defaults here: absent fields must stay absent on update. */
export const addressUpdateBody = addressFields.partial().strict();
