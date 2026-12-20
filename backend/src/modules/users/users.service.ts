import type { z } from 'zod';
import { ApiError } from '../../utils/ApiError';
import { Address, User, toPublicUser } from './user.models';
import { ServiceArea } from '../service-areas/service-area.model';
import type { addressBody, addressUpdateBody, updateProfileBody } from './users.validators';

const MAX_ADDRESSES = 10;

export async function updateProfile(userId: string, input: z.infer<typeof updateProfileBody>) {
  if (input.phone && (await User.exists({ phone: input.phone, _id: { $ne: userId } }))) {
    throw ApiError.conflict('This phone number is already used by another account');
  }
  if (input.preferredCity && !(await ServiceArea.exists({ _id: input.preferredCity, type: 'city', isActive: true }))) {
    throw ApiError.badRequest('Validation failed', { preferredCity: ['Unknown city'] });
  }
  const set: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (k === 'notificationPrefs' && v) {
      for (const [pk, pv] of Object.entries(v)) set[`notificationPrefs.${pk}`] = pv;
    } else if (v !== undefined) set[k] = v;
  }
  const user = await User.findByIdAndUpdate(userId, { $set: set }, { returnDocument: 'after', runValidators: true }).lean();
  if (!user) throw ApiError.notFound('User not found');
  return toPublicUser(user);
}

/** Ensures the city exists and the area (if any) belongs to it. Returns serviceability flags. */
async function checkLocation(cityId: string, areaId?: string) {
  const city = await ServiceArea.findOne({ _id: cityId, type: 'city' }).lean();
  if (!city) throw ApiError.badRequest('Validation failed', { city: ['Unknown city'] });
  if (areaId) {
    const area = await ServiceArea.findOne({ _id: areaId, type: 'area', parent: city._id }).lean();
    if (!area) throw ApiError.badRequest('Validation failed', { area: ['This area is not in the selected city'] });
  }
}

const populateLocation = [
  { path: 'city', select: 'name slug deliveryAvailable isActive' },
  { path: 'area', select: 'name slug deliveryAvailable isActive' },
];

export function listAddresses(userId: string) {
  return Address.find({ user: userId }).sort({ isDefault: -1, createdAt: -1 }).populate(populateLocation).lean();
}

export async function createAddress(userId: string, input: z.infer<typeof addressBody>) {
  await checkLocation(input.city, input.area);
  const count = await Address.countDocuments({ user: userId });
  if (count >= MAX_ADDRESSES) throw ApiError.unprocessable(`You can save up to ${MAX_ADDRESSES} addresses`);
  const isDefault = input.isDefault || count === 0;
  if (isDefault) await Address.updateMany({ user: userId }, { $set: { isDefault: false } });
  const addr = await Address.create({ ...input, user: userId, isDefault });
  return Address.findById(addr._id).populate(populateLocation).lean();
}

export async function updateAddress(userId: string, addressId: string, input: z.infer<typeof addressUpdateBody>) {
  const addr = await Address.findOne({ _id: addressId, user: userId });
  if (!addr) throw ApiError.notFound('Address not found');
  const nextCity = input.city ?? String(addr.city);
  const nextArea = input.area ?? (input.city ? undefined : addr.area ? String(addr.area) : undefined);
  await checkLocation(nextCity, nextArea);
  if (input.isDefault === false && addr.isDefault) {
    throw ApiError.unprocessable('Choose another address as default instead');
  }
  if (input.isDefault) await Address.updateMany({ user: userId, _id: { $ne: addr._id } }, { $set: { isDefault: false } });
  addr.set({ ...input, area: nextArea ?? null });
  await addr.save();
  return Address.findById(addr._id).populate(populateLocation).lean();
}

export async function deleteAddress(userId: string, addressId: string) {
  const addr = await Address.findOneAndDelete({ _id: addressId, user: userId });
  if (!addr) throw ApiError.notFound('Address not found');
  if (addr.isDefault) {
    const next = await Address.findOne({ user: userId }).sort({ createdAt: -1 });
    if (next) {
      next.isDefault = true;
      await next.save();
    }
  }
}
