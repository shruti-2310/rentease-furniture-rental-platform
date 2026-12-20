import { z } from 'zod';
import { nonEmpty, objectId } from '../../validators/common';
import { uploadedImage } from '../../validators/images';
import { paginationQuery } from '../../utils/pagination';
import { PRODUCT_CONDITIONS, PRODUCT_STATUSES, TENURES } from './catalog.models';

const money = z.number().int('Amounts are integer paise').min(0).max(100_000_000); // ≤ ₹10 lakh
const tenure = z
  .number()
  .int()
  .refine((v) => (TENURES as readonly number[]).includes(v), { message: `Tenure must be one of ${TENURES.join(', ')} months` });
const bpsVal = z.number().int().min(0).max(10000);

/** Content fields: changing these on an approved product sends it back for review. */
export const CONTENT_FIELDS = ['name', 'description', 'images', 'category', 'subcategory', 'brand', 'specifications', 'condition'] as const;

const productFields = z.object({
  name: nonEmpty(140),
  description: z.string().trim().min(20, 'Describe the product in at least 20 characters').max(5000),
  category: objectId,
  subcategory: objectId.nullable(),
  brand: z.string().trim().max(60),
  condition: z.enum(PRODUCT_CONDITIONS),
  images: z.array(uploadedImage).max(10),
  specifications: z.array(z.object({ key: nonEmpty(60), value: nonEmpty(200) })).max(40),
  depositPaise: money,
  deliveryChargePaise: money,
  installationAvailable: z.boolean(),
  installationChargePaise: money,
  minTenureMonths: tenure,
  maxTenureMonths: tenure,
  extensionPolicy: z.object({ allowed: z.boolean(), maxExtensionMonths: z.number().int().min(0).max(24) }),
  earlyReturnPolicy: z.object({
    allowed: z.boolean(),
    minMonthsBeforeReturn: z.number().int().min(0).max(24),
    feeBps: bpsVal,
    noticeDays: z.number().int().min(0).max(60),
  }),
  tags: z.array(z.string().trim().toLowerCase().max(30)).max(15),
});

export const createProductBody = productFields
  .partial()
  .required({ name: true, description: true, category: true, depositPaise: true })
  .strict()
  .refine((p) => !p.minTenureMonths || !p.maxTenureMonths || p.minTenureMonths <= p.maxTenureMonths, {
    path: ['maxTenureMonths'],
    message: 'Maximum tenure must be at least the minimum',
  });

export const updateProductBody = productFields
  .partial()
  .strict()
  .refine((p) => !p.minTenureMonths || !p.maxTenureMonths || p.minTenureMonths <= p.maxTenureMonths, {
    path: ['maxTenureMonths'],
    message: 'Maximum tenure must be at least the minimum',
  });

export const plansBody = z.object({
  plans: z
    .array(z.object({ tenureMonths: tenure, monthlyRentPaise: money.min(100, 'Monthly rent must be at least ₹1'), isActive: z.boolean().default(true) }))
    .min(1, 'Add at least one rental plan')
    .max(TENURES.length)
    .refine((ps) => new Set(ps.map((p) => p.tenureMonths)).size === ps.length, 'Each tenure can appear only once'),
});

export const vendorListQuery = paginationQuery.extend({
  status: z.enum(PRODUCT_STATUSES).optional(),
  search: z.string().trim().max(100).optional(),
});

export const adminListQuery = vendorListQuery.extend({
  vendor: objectId.optional(),
  category: objectId.optional(),
});

/** "a,b,c" → ["a","b","c"], validated item by item. */
const csv = <T extends z.ZodType>(item: T) =>
  z.preprocess(
    (v) => (typeof v === 'string' ? v.slice(0, 500).split(',').map((x) => x.trim()).filter(Boolean) : v),
    z.array(item).max(20),
  );

export const PUBLIC_SORTS = ['relevance', 'price_asc', 'price_desc', 'popular', 'rating', 'newest'] as const;

export const publicListQuery = paginationQuery.extend({
  limit: z.coerce.number().int().min(1).max(48).default(24),
  q: z.string().trim().max(100).optional(),
  category: z.string().trim().max(80).optional(), // slug
  subcategory: z.string().trim().max(80).optional(), // slug
  group: z.enum(['furniture', 'appliances', 'essentials']).optional(),
  city: objectId.optional(),
  minPrice: z.coerce.number().int().min(0).optional(), // paise / month
  maxPrice: z.coerce.number().int().min(0).optional(),
  brand: csv(z.string().max(60)).optional(),
  condition: csv(z.enum(PRODUCT_CONDITIONS)).optional(),
  tenure: z.coerce.number().pipe(tenure).optional(),
  availability: z.enum(['in_stock', 'all']).default('all'),
  vendor: z.string().trim().max(80).optional(), // vendor slug
  sort: z.enum(PUBLIC_SORTS).default('relevance'),
});
export type PublicListQuery = z.infer<typeof publicListQuery>;

export const reasonBody = z.object({ reason: z.string().trim().min(3, 'Give a short reason').max(500).optional() });
