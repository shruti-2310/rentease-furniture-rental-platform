import { Types } from 'mongoose';
import type { AuthUser } from '../../middleware/auth';
import { ApiError } from '../../utils/ApiError';
import { addDays, addMonths, formatDateOnly, todayIST } from '../../utils/dates';
import { percentOf } from '../../utils/money';
import { withTxn } from '../../utils/txn';
import { logger } from '../../config/logger';
import { audit } from '../platform/audit.service';
import { getSettings } from '../platform/settings.service';
import { formatNumber, nextSequence } from '../platform/platform.models';
import { notify } from '../notifications/notification.service';
import { Rental, RentalExtension } from '../rentals/rental.models';
import { Vendor } from '../vendors/vendor.models';
import { Commission, Payment, Refund, VendorSettlement } from './payment.models';
import { gateway } from './gateway';

const BILLABLE: string[] = ['active', 'extension_requested', 'return_requested', 'pickup_scheduled'];
const BILL_AHEAD_DAYS = 3;

/**
 * Creates the next monthly rent bill for rentals whose next month starts within
 * BILL_AHEAD_DAYS. Month 1 was paid at checkout. Idempotent: the rental's
 * billedMonths counter is advanced atomically before the bill is written.
 */
export async function generateMonthlyBills(today = todayIST()) {
  const { taxBps = 0 } = await getSettings();
  const filter: Record<string, unknown> = { status: { $in: BILLABLE }, $expr: { $lt: ['$billedMonths', '$tenureMonths'] } };
  const candidates = await Rental.find(filter, { _id: 1 }).limit(500).lean();
  let created = 0;
  for (const c of candidates) {
    try {
      const made = await withTxn(async (session) => {
        const r = await Rental.findById(c._id).session(session);
        if (!r || r.billedMonths >= r.tenureMonths) return false;
        const month = r.billedMonths + 1;
        const due = addMonths(r.startDate, r.billedMonths);
        if (due > addDays(today, BILL_AHEAD_DAYS)) return false;
        const claimed = await Rental.updateOne({ _id: r._id, billedMonths: r.billedMonths }, { $inc: { billedMonths: 1 } }, { session });
        if (claimed.modifiedCount !== 1) return false;

        // Months added by an approved extension are billed at the extension rate.
        let rent = r.monthlyRentPaise;
        if (month > r.tenureMonths - r.extendedMonths) {
          const ext = await RentalExtension.findOne({ rental: r._id, status: 'approved' }).sort({ decidedAt: -1 }).session(session).lean();
          if (ext) rent = ext.monthlyRentPaise;
        }
        const tax = percentOf(rent, taxBps);
        const g = gateway();
        await Payment.create(
          [{ paymentNumber: formatNumber('PAY', await nextSequence('payment', session)), customer: r.customer, rental: r._id, order: r.order, purpose: 'monthly_rent', amountPaise: rent + tax, taxPaise: tax, billingMonth: month, dueDate: due, gateway: g.name, isSimulated: g.isSimulated, status: 'pending' }],
          { session },
        );
        await notify({ user: r.customer, type: 'payment_reminder', title: `Rent due on ${formatDateOnly(due)}`, body: `Rental ${r.rentalNumber}, month ${month}: ₹${(rent + tax) / 100} (incl. GST).`, link: '/customer/payments', email: true }, session);
        return true;
      });
      if (made) created++;
    } catch (err) {
      logger.error({ err, rental: String(c._id) }, 'Monthly billing failed');
    }
  }
  return created;
}

/** One reminder per rental, 7 days before it ends. */
export async function sendExpiryReminders(today = todayIST()) {
  const soon = await Rental.find({ status: 'active', endDate: { $lte: addDays(today, 7), $gt: today }, expiryReminderSentAt: null }, { _id: 1, customer: 1, rentalNumber: 1, endDate: 1 }).limit(500).lean();
  for (const r of soon) {
    const marked = await Rental.updateOne({ _id: r._id, expiryReminderSentAt: null }, { $set: { expiryReminderSentAt: new Date() } });
    if (marked.modifiedCount === 1) {
      await notify({ user: r.customer, type: 'rental_expiry', title: 'Your rental ends soon', body: `Rental ${r.rentalNumber} ends on ${formatDateOnly(r.endDate)}. Extend it or schedule a return.`, link: `/customer/rentals/${r._id}`, email: true });
    }
  }
  return soon.length;
}

/** Completes a non-order payment (monthly rent, damage balance). Order payments use the checkout flow. */
export async function completeSimplePayment(paymentId: string, outcome: 'success' | 'failure', actor: AuthUser, failureReason?: string) {
  return withTxn(async (session) => {
    const p = await Payment.findById(paymentId).session(session);
    if (!p || p.purpose === 'order') throw ApiError.notFound('Payment not found');
    if (actor.role !== 'admin' && String(p.customer) !== actor.id) throw ApiError.notFound('Payment not found');
    if (p.status === 'successful') throw ApiError.conflict('This payment is already completed');
    if (!['pending', 'failed', 'processing'].includes(p.status)) throw ApiError.unprocessable(`Payment is ${p.status}`);
    if (outcome === 'failure') {
      p.status = 'failed';
      p.failureReason = failureReason ?? 'Payment declined (simulated)';
      await p.save({ session });
      return p.toObject();
    }
    p.status = 'successful';
    p.paidAt = new Date();
    p.failureReason = undefined;
    await p.save({ session });
    if (p.purpose === 'monthly_rent' && p.rental) {
      const r = await Rental.findById(p.rental, { orderItem: 1, vendor: 1 }).session(session).lean();
      const { OrderItem } = await import('../commerce/commerce.models');
      const it = r ? await OrderItem.findById(r.orderItem, { commissionBps: 1 }).session(session).lean() : null;
      if (r && it) {
        const rent = p.amountPaise - p.taxPaise;
        const commissionPaise = percentOf(rent, it.commissionBps);
        await Commission.create([{ orderItem: r.orderItem, payment: p._id, vendor: r.vendor, grossPaise: rent, commissionBps: it.commissionBps, commissionPaise, netVendorPaise: rent - commissionPaise, period: formatDateOnly(new Date()).slice(0, 7) }], { session });
      }
    }
    await audit({ actor, action: 'payment.successful', entityType: 'Payment', entityId: p._id, after: { purpose: p.purpose, amountPaise: p.amountPaise, simulated: p.isSimulated } }, session);
    await notify({ user: p.customer, type: 'payment_update', title: 'Payment received', body: `₹${p.amountPaise / 100} for ${p.purpose.replace('_', ' ')}${p.isSimulated ? ' (simulated)' : ''}.`, link: '/customer/payments' }, session);
    return p.toObject();
  });
}

/* ======================================================================
 * Vendor settlements
 * ==================================================================== */

function periodRange(period: string) {
  const start = new Date(`${period}-01T00:00:00.000Z`);
  return { start, end: addMonths(start, 1) };
}

/**
 * Builds (or rebuilds, while still pending) each vendor's settlement for a month:
 *   rent net of commission (+ delivery/installation) from Commission records,
 *   plus fees and damage retained from deposits (no commission on these),
 *   plus damage balances customers paid.
 * Paid settlements are never changed.
 */
export async function generateSettlements(actor: AuthUser, period: string) {
  const { start, end } = periodRange(period);
  // Rebuild pending settlements from scratch so nothing is counted twice.
  const pending = await VendorSettlement.find({ period, status: 'pending' }, { _id: 1 }).lean();
  await Commission.updateMany({ settlement: { $in: pending.map((p) => p._id) } }, { $set: { settlement: null } });
  const paidVendors = new Set((await VendorSettlement.find({ period, status: { $ne: 'pending' } }, { vendor: 1 }).lean()).map((s) => String(s.vendor)));

  const vendorIds = new Set<string>();
  const commissions = await Commission.aggregate<{ _id: Types.ObjectId; gross: number; commission: number; net: number }>([
    { $match: { period, $or: [{ settlement: null }, { settlement: { $exists: false } }] } },
    { $group: { _id: '$vendor', gross: { $sum: '$grossPaise' }, commission: { $sum: '$commissionPaise' }, net: { $sum: '$netVendorPaise' } } },
  ]);
  commissions.forEach((c) => vendorIds.add(String(c._id)));

  const retained = await Refund.aggregate<{ _id: Types.ObjectId; fees: number }>([
    { $match: { kind: 'deposit', processedAt: { $gte: start, $lt: end } } },
    { $lookup: { from: 'rentals', localField: 'rental', foreignField: '_id', as: 'r' } },
    { $unwind: '$r' },
    { $unwind: '$deductions' },
    { $group: { _id: '$r.vendor', fees: { $sum: '$deductions.amountPaise' } } },
  ]);
  retained.forEach((x) => vendorIds.add(String(x._id)));

  const damagePaid = await Payment.aggregate<{ _id: Types.ObjectId; paid: number }>([
    { $match: { purpose: 'damage', status: 'successful', paidAt: { $gte: start, $lt: end } } },
    { $lookup: { from: 'rentals', localField: 'rental', foreignField: '_id', as: 'r' } },
    { $unwind: '$r' },
    { $group: { _id: '$r.vendor', paid: { $sum: '$amountPaise' } } },
  ]);
  damagePaid.forEach((x) => vendorIds.add(String(x._id)));

  const results = [];
  for (const vid of vendorIds) {
    const c = commissions.find((x) => String(x._id) === vid);
    const fees = (retained.find((x) => String(x._id) === vid)?.fees ?? 0) + (damagePaid.find((x) => String(x._id) === vid)?.paid ?? 0);
    // A paid settlement is final; late items for that vendor wait for the next period's run.
    if (paidVendors.has(vid)) continue;
    const doc = await VendorSettlement.findOneAndUpdate(
      { vendor: vid, period },
      {
        $set: {
          grossPaise: (c?.gross ?? 0) + fees,
          commissionPaise: c?.commission ?? 0,
          refundsPaise: 0,
          netPayablePaise: (c?.net ?? 0) + fees,
          createdBy: actor.id,
        },
      },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
    );
    await Commission.updateMany({ vendor: vid, period, $or: [{ settlement: null }, { settlement: { $exists: false } }] }, { $set: { settlement: doc!._id } });
    await audit({ actor, action: 'settlement.generated', entityType: 'VendorSettlement', entityId: doc!._id, after: { period, netPayablePaise: doc!.netPayablePaise } });
    results.push(doc!.toObject());
  }
  return results;
}

export async function markSettlementPaid(actor: AuthUser, id: string, reference: string) {
  const s = await VendorSettlement.findById(id);
  if (!s) throw ApiError.notFound('Settlement not found');
  if (s.status === 'paid') throw ApiError.conflict('Already paid');
  s.status = 'paid';
  s.paidAt = new Date();
  s.reference = reference;
  await s.save();
  await audit({ actor, action: 'settlement.paid', entityType: 'VendorSettlement', entityId: s._id, after: { reference, netPayablePaise: s.netPayablePaise } });
  const v = await Vendor.findById(s.vendor, { user: 1 }).lean();
  if (v) await notify({ user: v.user, type: 'payment_update', title: `Settlement for ${s.period} paid`, body: `₹${s.netPayablePaise / 100} (ref ${reference}).`, link: '/vendor/payments', email: true });
  return s.toObject();
}
