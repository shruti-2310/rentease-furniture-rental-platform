import { Types } from 'mongoose';
import { ApiError } from '../../utils/ApiError';
import { addMonths, formatDateOnly } from '../../utils/dates';
import { Cart } from '../commerce/commerce.models';
import { Product } from '../catalog/catalog.models';
import { ServiceArea } from '../service-areas/service-area.model';
import { freeUnitIds } from '../inventory/reservation.service';
import { quote, type Quote } from '../pricing/pricing.service';
import { deliveryWindow } from '../timeslots/timeslots.service';

const MAX_LINES = 30;

async function getOrCreate(userId: string) {
  return (await Cart.findOne({ user: userId })) ?? (await Cart.create({ user: userId, items: [] }));
}

export interface CartView extends Quote {
  city: { _id: unknown; name: string } | null;
  couponCode: string | null;
  /** Availability is checked from the earliest delivery date; checkout re-checks for the chosen date. */
  availabilityFrom: string;
  itemCount: number;
}

/** Cart with server-side pricing and an availability check per line. */
export async function viewCart(userId: string): Promise<CartView> {
  const cart = await getOrCreate(userId);
  const city = cart.city ? await ServiceArea.findById(cart.city, { name: 1 }).lean() : null;
  const q = await quote(
    cart.items.map((i) => ({ key: String(i._id), productId: String(i.product), tenureMonths: i.tenureMonths, quantity: i.quantity, installation: i.installation, packageId: i.package ? String(i.package) : null })),
    { cityId: cart.city ? String(cart.city) : null, couponCode: cart.couponCode, userId },
  );
  const { earliest } = await deliveryWindow();
  await Promise.all(
    q.lines.map(async (l) => {
      if (l.errors.length) return;
      const free = (await freeUnitIds(l.productId, earliest, addMonths(earliest, l.tenureMonths))).length;
      if (free < l.quantity) l.errors.push(free === 0 ? 'Out of stock for the next available delivery date' : `Only ${free} available`);
    }),
  );
  q.hasErrors = q.lines.some((l) => l.errors.length > 0);
  return {
    ...q,
    city: city ? { _id: city._id, name: city.name } : null,
    couponCode: cart.couponCode ?? null,
    availabilityFrom: formatDateOnly(earliest),
    itemCount: cart.items.reduce((a, i) => a + i.quantity, 0),
  };
}

export async function addItem(userId: string, input: { productId: string; tenureMonths: number; quantity: number; installation: boolean }) {
  const p = await Product.findOne({ _id: input.productId, status: 'approved' }, { minTenureMonths: 1, maxTenureMonths: 1, tenures: 1 }).lean();
  if (!p) throw ApiError.notFound('Product not found');
  if (!p.tenures.includes(input.tenureMonths)) throw ApiError.badRequest('Validation failed', { tenureMonths: ['This tenure is not offered for this product'] });

  const cart = await getOrCreate(userId);
  const same = cart.items.find((i) => String(i.product) === input.productId && i.tenureMonths === input.tenureMonths && !i.package);
  if (same) {
    same.quantity = Math.min(10, same.quantity + input.quantity);
    same.installation = input.installation || same.installation;
  } else {
    if (cart.items.length >= MAX_LINES) throw ApiError.unprocessable(`Your cart can hold up to ${MAX_LINES} items`);
    cart.items.push({ product: new Types.ObjectId(input.productId), tenureMonths: input.tenureMonths, quantity: input.quantity, installation: input.installation });
  }
  await cart.save();
  return viewCart(userId);
}

export async function updateItem(userId: string, itemId: string, patch: { tenureMonths?: number; quantity?: number; installation?: boolean }) {
  const cart = await getOrCreate(userId);
  const item = cart.items.id(itemId);
  if (!item) throw ApiError.notFound('Cart item not found');
  if (patch.tenureMonths) {
    const p = await Product.findById(item.product, { tenures: 1 }).lean();
    if (!p?.tenures.includes(patch.tenureMonths)) throw ApiError.badRequest('Validation failed', { tenureMonths: ['This tenure is not offered for this product'] });
    item.tenureMonths = patch.tenureMonths;
  }
  if (patch.quantity) item.quantity = patch.quantity;
  if (patch.installation !== undefined) item.installation = patch.installation;
  await cart.save();
  return viewCart(userId);
}

export async function removeItem(userId: string, itemId: string) {
  const cart = await getOrCreate(userId);
  const item = cart.items.id(itemId);
  if (!item) throw ApiError.notFound('Cart item not found');
  item.deleteOne();
  await cart.save();
  return viewCart(userId);
}

export async function setCity(userId: string, cityId: string) {
  if (!(await ServiceArea.exists({ _id: cityId, type: 'city', isActive: true }))) throw ApiError.badRequest('Validation failed', { cityId: ['Unknown city'] });
  await Cart.updateOne({ user: userId }, { $set: { city: cityId } }, { upsert: true });
  return viewCart(userId);
}

export async function applyCoupon(userId: string, code: string) {
  const cart = await getOrCreate(userId);
  cart.couponCode = code.trim().toUpperCase();
  await cart.save();
  const view = await viewCart(userId);
  if (!view.coupon?.ok) {
    // Don't keep a coupon that doesn't apply; report why.
    cart.couponCode = undefined;
    await cart.save();
    throw ApiError.unprocessable(view.coupon?.message ?? 'This coupon cannot be applied');
  }
  return view;
}

export async function removeCoupon(userId: string) {
  await Cart.updateOne({ user: userId }, { $unset: { couponCode: 1 } });
  return viewCart(userId);
}

export async function clearCart(userId: string) {
  await Cart.updateOne({ user: userId }, { $set: { items: [] }, $unset: { couponCode: 1 } });
}
