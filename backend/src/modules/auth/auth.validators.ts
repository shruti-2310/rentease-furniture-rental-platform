import { z } from 'zod';
import { email, gstin, nonEmpty, objectId, pan, password, phone, postalCode } from '../../validators/common';
import { VENDOR_BUSINESS_TYPES, VENDOR_SERVICES } from '../vendors/vendor.models';

export const registerBody = z.object({
  name: nonEmpty(100),
  email,
  phone: phone.optional(),
  password,
  referralCode: z.string().trim().toUpperCase().max(20).optional(),
});

export const loginBody = z.object({
  email,
  password: z.string().min(1).max(72),
});

export const vendorRegisterBody = z.object({
  name: nonEmpty(100),
  email,
  phone,
  password,
  business: z.object({
    businessName: nonEmpty(120),
    businessType: z.enum(VENDOR_BUSINESS_TYPES, { error: 'Choose what you rent out' }),
    servicesOffered: z.array(z.enum(VENDOR_SERVICES)).max(VENDOR_SERVICES.length).default([]).transform((a) => [...new Set(a)]),
    legalName: z.string().trim().max(160).optional(),
    gstin: gstin.optional(),
    pan: pan.optional(),
    description: z.string().trim().max(2000).optional(),
    contactEmail: email.optional(),
    contactPhone: phone.optional(),
    address: z.object({
      line1: nonEmpty(200),
      line2: z.string().trim().max(200).optional(),
      city: objectId,
      postalCode,
    }),
    serviceAreas: z.array(objectId).min(1, 'Select at least one city you serve').max(50),
  }),
});

export const changePasswordBody = z.object({
  currentPassword: z.string().min(1).max(72),
  newPassword: password,
});

export type RegisterInput = z.infer<typeof registerBody>;
export type VendorRegisterInput = z.infer<typeof vendorRegisterBody>;

export const forgotPasswordBody = z.object({ email });
export const resetPasswordBody = z.object({ token: z.string().min(20).max(200), password });
export const verifyEmailBody = z.object({ token: z.string().min(20).max(200) });
