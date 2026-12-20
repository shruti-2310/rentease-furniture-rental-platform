import { Types } from 'mongoose';
import type { AuthUser } from '../../middleware/auth';
import { ApiError } from '../../utils/ApiError';
import { escapeRegex } from '../../utils/slug';
import { buildMeta, skipFor } from '../../utils/pagination';
import { audit } from '../platform/audit.service';
import { notify } from '../notifications/notification.service';
import { ServiceArea } from '../service-areas/service-area.model';
import { Product } from '../catalog/catalog.models';
import { User } from '../users/user.models';
import { Vendor, type VendorStatus, type VENDOR_BUSINESS_TYPES, type VENDOR_SERVICES } from './vendor.models';

/** Product.cityIds mirrors the vendor's coverage so city filters stay a single indexed query. */
export async function syncVendorCities(vendorId: Types.ObjectId | string) {
  const v = await Vendor.findById(vendorId, { serviceAreas: 1 }).lean();
  if (!v) return;
  await Product.updateMany({ vendor: v._id }, { $set: { cityIds: v.serviceAreas } });
}

export async function assertCities(ids: string[]) {
  const unique = [...new Set(ids)];
  const n = await ServiceArea.countDocuments({ _id: { $in: unique }, type: 'city', isActive: true });
  if (n !== unique.length) throw ApiError.badRequest('Validation failed', { serviceAreas: ['Select cities from the list'] });
}

/* ---------- Vendor self-service ---------- */
export async function getOwnProfile(userId: string) {
  const v = await Vendor.findOne({ user: userId }).populate({ path: 'serviceAreas', select: 'name slug' }).populate({ path: 'address.city', select: 'name' }).lean();
  if (!v) throw ApiError.notFound('Vendor profile not found');
  return v;
}

export interface VendorProfileUpdate {
  businessName?: string;
  businessType?: (typeof VENDOR_BUSINESS_TYPES)[number];
  servicesOffered?: Array<(typeof VENDOR_SERVICES)[number]>;
  legalName?: string;
  gstin?: string;
  pan?: string;
  description?: string;
  logoUrl?: string | null;
  contactEmail?: string;
  contactPhone?: string;
  address?: { line1: string; line2?: string; city: string; postalCode: string };
  serviceAreas?: string[];
  bankDetails?: { accountName: string; accountNumber: string; ifsc: string };
}

export async function updateOwnProfile(actor: AuthUser, input: VendorProfileUpdate) {
  const v = await Vendor.findOne({ user: actor.id });
  if (!v) throw ApiError.notFound('Vendor profile not found');
  if (input.serviceAreas || input.address) await assertCities([...(input.serviceAreas ?? []), ...(input.address ? [input.address.city] : [])]);

  const before = { businessName: v.businessName, gstin: v.gstin, serviceAreas: v.serviceAreas.map(String) };
  const { bankDetails, ...rest } = input;
  v.set(rest);
  if (bankDetails) {
    // Only the last four digits are stored; full account numbers belong in the payout provider.
    v.bankDetails = { accountName: bankDetails.accountName, accountNumberLast4: bankDetails.accountNumber.slice(-4), ifsc: bankDetails.ifsc };
  }
  await v.save();
  if (input.serviceAreas) await syncVendorCities(v._id);
  await audit({ actor, action: 'vendor.profile_updated', entityType: 'Vendor', entityId: v._id, before, after: { ...rest, bankDetails: bankDetails ? 'updated' : undefined } });
  return getOwnProfile(actor.id);
}

/* ---------- Admin ---------- */
export async function adminList(q: { page: number; limit: number; status?: VendorStatus; search?: string; city?: string }) {
  const filter: Record<string, unknown> = {};
  if (q.status) filter.status = q.status;
  if (q.city) filter.serviceAreas = new Types.ObjectId(q.city);
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i');
    filter.$or = [{ businessName: rx }, { contactEmail: rx }, { gstin: rx }];
  }
  const [items, total] = await Promise.all([
    Vendor.find(filter)
      .sort({ createdAt: -1 })
      .skip(skipFor(q.page, q.limit))
      .limit(q.limit)
      .populate({ path: 'user', select: 'name email phone status' })
      .populate({ path: 'serviceAreas', select: 'name' })
      .lean(),
    Vendor.countDocuments(filter),
  ]);
  const ids = items.map((v) => v._id);
  const productCounts = await Product.aggregate<{ _id: Types.ObjectId; total: number; approved: number }>([
    { $match: { vendor: { $in: ids } } },
    { $group: { _id: '$vendor', total: { $sum: 1 }, approved: { $sum: { $cond: [{ $eq: ['$status', 'approved'] }, 1, 0] } } } },
  ]);
  const pc = new Map(productCounts.map((p) => [String(p._id), p]));
  return {
    items: items.map((v) => ({ ...v, productCount: pc.get(String(v._id))?.total ?? 0, approvedProductCount: pc.get(String(v._id))?.approved ?? 0 })),
    meta: buildMeta(q.page, q.limit, total),
  };
}

export async function adminGet(id: string) {
  const v = await Vendor.findById(id)
    .populate({ path: 'user', select: 'name email phone status createdAt lastLoginAt' })
    .populate({ path: 'serviceAreas', select: 'name' })
    .populate({ path: 'address.city', select: 'name' })
    .populate({ path: 'approvedBy', select: 'name' })
    .lean();
  if (!v) throw ApiError.notFound('Vendor not found');
  const byStatus = await Product.aggregate<{ _id: string; n: number }>([{ $match: { vendor: v._id } }, { $group: { _id: '$status', n: { $sum: 1 } } }]);
  return { ...v, productsByStatus: Object.fromEntries(byStatus.map((s) => [s._id, s.n])) };
}

const TRANSITIONS: Record<string, { from: VendorStatus[]; to: VendorStatus; needsReason: boolean; title: string; body: (r?: string) => string }> = {
  approve: { from: ['pending', 'rejected'], to: 'approved', needsReason: false, title: 'Your vendor account is approved', body: () => 'You can now add products and inventory on RentEase.' },
  reject: { from: ['pending'], to: 'rejected', needsReason: true, title: 'Vendor application not approved', body: (r) => `Reason: ${r}` },
  suspend: { from: ['approved'], to: 'suspended', needsReason: true, title: 'Your vendor account is suspended', body: (r) => `Your listings are hidden. Reason: ${r}` },
  reactivate: { from: ['suspended'], to: 'approved', needsReason: false, title: 'Your vendor account is active again', body: () => 'Your approved listings are visible in the marketplace again.' },
};

export async function adminTransition(actor: AuthUser, id: string, action: keyof typeof TRANSITIONS, reason?: string) {
  const t = TRANSITIONS[action];
  if (t.needsReason && !reason) throw ApiError.badRequest('Validation failed', { reason: ['A reason is required'] });
  const v = await Vendor.findById(id);
  if (!v) throw ApiError.notFound('Vendor not found');
  if (!t.from.includes(v.status as VendorStatus)) throw ApiError.unprocessable(`Cannot ${action} a vendor that is ${v.status}`);

  const before = v.status;
  v.status = t.to;
  v.rejectionReason = t.to === 'rejected' || t.to === 'suspended' ? reason : undefined;
  if (action === 'approve') {
    v.approvedAt = new Date();
    v.approvedBy = new Types.ObjectId(actor.id);
  }
  await v.save();
  await audit({ actor, action: `vendor.${action}`, entityType: 'Vendor', entityId: v._id, before: { status: before }, after: { status: v.status }, note: reason });
  await notify({ user: v.user, type: 'vendor_status', title: t.title, body: t.body(reason), link: '/vendor', email: true });
  return v.toObject();
}

export async function adminSetCommission(actor: AuthUser, id: string, commissionBps: number | null) {
  const v = await Vendor.findById(id);
  if (!v) throw ApiError.notFound('Vendor not found');
  const before = v.commissionBps;
  v.set({ commissionBps });
  await v.save();
  await audit({ actor, action: 'vendor.commission_changed', entityType: 'Vendor', entityId: v._id, before: { commissionBps: before }, after: { commissionBps } });
  return v.toObject();
}

/* ---------- Public ---------- */
export async function publicProfile(slug: string) {
  const v = await Vendor.findOne({ slug, status: 'approved' }, { businessName: 1, slug: 1, description: 1, businessType: 1, servicesOffered: 1, logoUrl: 1, ratingAvg: 1, ratingCount: 1, serviceAreas: 1, createdAt: 1 })
    .populate({ path: 'serviceAreas', select: 'name slug' })
    .lean();
  if (!v) throw ApiError.notFound('Vendor not found');
  const productCount = await Product.countDocuments({ vendor: v._id, status: 'approved' });
  return { ...v, productCount };
}

