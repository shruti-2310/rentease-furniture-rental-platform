import crypto from 'crypto';
import { Types, type ClientSession } from 'mongoose';
import { ApiError } from '../../utils/ApiError';
import { addDays } from '../../utils/dates';
import { percentOf } from '../../utils/money';
import { Coupon, CouponRedemption, Referral, type CouponDoc } from '../commerce/commerce.models';
import { getSettings } from '../platform/settings.service';
import { notify } from '../notifications/notification.service';

export interface CouponEvaluation {
  ok: boolean;
  code: string;
  discountPaise: number;
  /** Vendor the coupon is limited to, or null for platform-wide. */
  vendor: Types.ObjectId | null;
  message: string;
}

/**
 * Evaluates a coupon against the cart's first-month rent.
 * `rentByVendor` maps vendorId → first-month rent of that vendor's lines (paise).
 * Discounts apply to rent only and can never exceed it.
 */
export async function evaluateCoupon(
  rawCode: string,
  userId: string | undefined,
  rentByVendor: Map<string, number>,
  session?: ClientSession,
): Promise<CouponEvaluation> {
  const code = rawCode.trim().toUpperCase();
  const fail = (message: string): CouponEvaluation => ({ ok: false, code, discountPaise: 0, vendor: null, message });
  const c = await Coupon.findOne({ code }).session(session ?? null).lean();
  const now = new Date();
  if (!c || !c.isActive) return fail('This coupon code is not valid');
  if (c.validFrom > now) return fail('This coupon is not active yet');
  if (c.validTo < now) return fail('This coupon has expired');
  if (c.usageLimit !== null && c.usageLimit !== undefined && c.usedCount >= c.usageLimit) return fail('This coupon has reached its usage limit');
  if (c.allowedUsers?.length && (!userId || !c.allowedUsers.some((u) => String(u) === userId))) return fail('This coupon is not available on your account');
  if (userId) {
    const used = await CouponRedemption.countDocuments({ coupon: c._id, user: userId }).session(session ?? null);
    if (used >= c.perUserLimit) return fail('You have already used this coupon');
  }

  const base = c.vendor ? (rentByVendor.get(String(c.vendor)) ?? 0) : [...rentByVendor.values()].reduce((a, b) => a + b, 0);
  if (c.vendor && base === 0) return fail('This coupon only applies to products from a specific vendor');
  if (base < c.minOrderPaise) return fail(`Add ₹${Math.ceil((c.minOrderPaise - base) / 100)} more in monthly rent to use this coupon`);

  let discount = c.type === 'fixed' ? c.valuePaise : percentOf(base, c.valueBps);
  if (c.maxDiscountPaise !== null && c.maxDiscountPaise !== undefined) discount = Math.min(discount, c.maxDiscountPaise);
  discount = Math.min(discount, base);
  return { ok: true, code, discountPaise: discount, vendor: c.vendor ?? null, message: 'Coupon applied' };
}

/** Records a redemption and increments usage atomically (respecting usageLimit). */
export async function redeemCoupon(code: string, userId: string, orderId: Types.ObjectId, discountPaise: number, session: ClientSession) {
  const c = await Coupon.findOneAndUpdate(
    { code, isActive: true, $or: [{ usageLimit: null }, { $expr: { $lt: ['$usedCount', '$usageLimit'] } }] },
    { $inc: { usedCount: 1 } },
    { session, returnDocument: 'after' },
  );
  if (!c) throw ApiError.conflict('This coupon is no longer available');
  await CouponRedemption.create([{ coupon: c._id, user: userId, order: orderId, discountPaise }], { session });
}

/** Undoes a redemption when an unpaid order is cancelled or expires. */
export async function releaseCoupon(orderId: Types.ObjectId, session?: ClientSession) {
  const r = await CouponRedemption.findOneAndDelete({ order: orderId }, { session });
  if (r) await Coupon.updateOne({ _id: r.coupon, usedCount: { $gt: 0 } }, { $inc: { usedCount: -1 } }, { session });
}

function personalCode(prefix: string) {
  return `${prefix}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

/** Welcome coupon for a newly referred customer. */
export async function createRefereeCoupon(userId: Types.ObjectId) {
  const s = await getSettings();
  const amount = s.referral?.refereeDiscountPaise ?? 0;
  if (amount <= 0) return null;
  const now = new Date();
  return Coupon.create({
    code: personalCode('WELCOME'),
    description: 'Referral welcome discount on your first month’s rent',
    type: 'fixed',
    valuePaise: amount,
    perUserLimit: 1,
    usageLimit: 1,
    validFrom: now,
    validTo: addDays(now, 90),
    allowedUsers: [userId],
    source: 'referral',
  });
}

/** Rewards the referrer when the referred customer's first order is paid. Idempotent. */
export async function rewardReferrerIfEligible(refereeId: Types.ObjectId, session: ClientSession) {
  const ref = await Referral.findOne({ referee: refereeId, status: 'pending' }).session(session);
  if (!ref) return;
  const s = await getSettings();
  const amount = s.referral?.referrerRewardPaise ?? 0;
  const now = new Date();
  let couponId: Types.ObjectId | undefined;
  if (amount > 0) {
    const [c] = await Coupon.create(
      [
        {
          code: personalCode('THANKS'),
          description: 'Referral reward: discount on your next rental',
          type: 'fixed',
          valuePaise: amount,
          perUserLimit: 1,
          usageLimit: 1,
          validFrom: now,
          validTo: addDays(now, 180),
          allowedUsers: [ref.referrer],
          source: 'referral',
        },
      ],
      { session },
    );
    couponId = c._id;
  }
  ref.status = 'rewarded';
  ref.rewardCoupon = couponId;
  ref.rewardedAt = now;
  await ref.save({ session });
  await notify(
    { user: ref.referrer, type: 'system', title: 'You earned a referral reward', body: `A friend you referred placed their first order. Your ₹${amount / 100} coupon is in your account.`, link: '/customer/coupons' },
    session,
  );
}

export function couponView(c: CouponDoc & { _id: unknown }) {
  return {
    id: String(c._id),
    code: c.code,
    description: c.description ?? '',
    type: c.type,
    valuePaise: c.valuePaise,
    valueBps: c.valueBps,
    maxDiscountPaise: c.maxDiscountPaise ?? null,
    minOrderPaise: c.minOrderPaise,
    validTo: c.validTo,
  };
}
