import { Types, type ClientSession, type HydratedDocument } from 'mongoose';
import type { AuthUser } from '../../middleware/auth';
import { ApiError } from '../../utils/ApiError';
import { addDays, addMonths, diffDays, formatDateOnly, parseDateOnly, todayIST } from '../../utils/dates';
import { percentOf } from '../../utils/money';
import { withTxn } from '../../utils/txn';
import { audit } from '../platform/audit.service';
import { getSettings } from '../platform/settings.service';
import { formatNumber, nextSequence } from '../platform/platform.models';
import { notify } from '../notifications/notification.service';
import { Vendor } from '../vendors/vendor.models';
import { Product, RentalPlan } from '../catalog/catalog.models';
import { Order } from '../commerce/commerce.models';
import { InventoryUnit, Reservation } from '../inventory/inventory.models';
import { DamageClaim, Dispute, Pickup } from '../operations/operations.models';
import { Payment, Refund } from '../payments/payment.models';
import { gateway } from '../payments/gateway';
import { moveReservationEnd, blockingFilter } from '../inventory/reservation.service';
import { assertAssignableStaff } from '../staff/staff.routes';
import { Rental, RentalExtension, ReturnRequest, type RentalDoc, type RentalStatus } from './rental.models';
import { logRentalEvent, transitionRental } from './timeline';

type RentalDocT = Awaited<ReturnType<typeof customerRental>>;

async function vendorUserId(vendorId: Types.ObjectId, session?: ClientSession) {
  return (await Vendor.findById(vendorId, { user: 1 }).session(session ?? null).lean())?.user;
}

async function customerRental(user: AuthUser, rentalId: string, session?: ClientSession) {
  const r = await Rental.findOne({ _id: rentalId, customer: user.id }).session(session ?? null);
  if (!r) throw ApiError.notFound('Rental not found');
  return r;
}

/* ======================================================================
 * Extensions
 * ==================================================================== */

/** Rate for the extension: the plan for the new total tenure (or the closest shorter one), else the current rate. */
async function extensionRate(r: RentalDocT, months: number) {
  const total = r.tenureMonths + months;
  const plans = await RentalPlan.find({ product: r.product, isActive: true, tenureMonths: { $lte: total } }).sort({ tenureMonths: -1 }).limit(1).lean();
  return plans[0]?.monthlyRentPaise ?? r.monthlyRentPaise;
}

async function extensionChecks(r: RentalDocT, months: number, session?: ClientSession) {
  if (r.status !== 'active') throw ApiError.unprocessable('Only active rentals can be extended');
  const product = await Product.findById(r.product, { extensionPolicy: 1, maxTenureMonths: 1 }).session(session ?? null).lean();
  if (!product?.extensionPolicy?.allowed) throw ApiError.unprocessable('This product cannot be extended');
  const maxExt = product.extensionPolicy.maxExtensionMonths ?? 0;
  if (r.extendedMonths + months > maxExt) throw ApiError.unprocessable(`You can extend by at most ${Math.max(0, maxExt - r.extendedMonths)} more month(s)`);
  if (r.tenureMonths + months > 36) throw ApiError.unprocessable('Rentals cannot exceed 36 months in total');
  const newEnd = addMonths(r.endDate, months);
  const buffer = (await getSettings()).turnaroundDays ?? 0;
  const clash = await Reservation.exists({
    unit: r.unit,
    _id: { $ne: r.reservation },
    ...blockingFilter(),
    start: { $lt: addDays(newEnd, buffer) },
    end: { $gt: addDays(r.endDate, -buffer) },
  }).session(session ?? null);
  if (clash) throw ApiError.conflict('This item is booked by another customer after your current end date, so it cannot be extended');
  const rate = await extensionRate(r, months);
  return { newEnd, rate, additional: rate * months };
}

export async function extensionQuote(user: AuthUser, rentalId: string, months: number) {
  const r = await customerRental(user, rentalId);
  const c = await extensionChecks(r, months);
  const taxBps = (await getSettings()).taxBps ?? 0;
  return { months, currentEndDate: formatDateOnly(r.endDate), newEndDate: formatDateOnly(c.newEnd), monthlyRentPaise: c.rate, additionalRentPaise: c.additional, monthlyWithTaxPaise: c.rate + percentOf(c.rate, taxBps) };
}

export async function requestExtension(user: AuthUser, rentalId: string, months: number) {
  return withTxn(async (session) => {
    const r = await customerRental(user, rentalId, session);
    if (await RentalExtension.exists({ rental: r._id, status: 'pending' }).session(session)) throw ApiError.conflict('An extension request is already pending');
    const c = await extensionChecks(r, months, session);
    const [ext] = await RentalExtension.create(
      [{ rental: r._id, customer: r.customer, vendor: r.vendor, requestedMonths: months, currentEndDate: r.endDate, newEndDate: c.newEnd, monthlyRentPaise: c.rate, additionalRentPaise: c.additional }],
      { session },
    );
    await transitionRental(r._id, 'active', 'extension_requested', user, session, { note: `${months} month(s), until ${formatDateOnly(c.newEnd)}` });
    const vu = await vendorUserId(r.vendor, session);
    if (vu) await notify({ user: vu, type: 'extension_update', title: 'Extension requested', body: `Rental ${r.rentalNumber}: +${months} month(s).`, link: '/vendor/rentals' }, session);
    return ext.toObject();
  });
}

export async function decideExtension(actor: AuthUser, vendorId: Types.ObjectId | null, extensionId: string, approve: boolean, note?: string) {
  if (!approve && !note) throw ApiError.badRequest('Validation failed', { reason: ['Tell the customer why'] });
  return withTxn(async (session) => {
    const ext = await RentalExtension.findOne({ _id: extensionId, ...(vendorId ? { vendor: vendorId } : {}) }).session(session);
    if (!ext) throw ApiError.notFound('Extension request not found');
    if (ext.status !== 'pending') throw ApiError.unprocessable(`This request is already ${ext.status}`);
    const r = await Rental.findById(ext.rental).session(session);
    if (!r) throw ApiError.notFound('Rental not found');

    if (approve) {
      // Re-validate at decision time: someone may have booked the unit since the request.
      await moveReservationEnd(r.reservation, ext.newEndDate, session);
      await transitionRental(r._id, 'extension_requested', 'active', actor, session, {
        type: 'extension_approved',
        note: `Extended to ${formatDateOnly(ext.newEndDate)}`,
        set: { endDate: ext.newEndDate, tenureMonths: r.tenureMonths + ext.requestedMonths, extendedMonths: r.extendedMonths + ext.requestedMonths },
        meta: { additionalRentPaise: ext.additionalRentPaise, monthlyRentPaise: ext.monthlyRentPaise },
      });
      // From here on, monthly billing uses the extension rate for the added months.
    } else {
      await transitionRental(r._id, 'extension_requested', 'active', actor, session, { type: 'extension_rejected', note });
    }
    ext.status = approve ? 'approved' : 'rejected';
    ext.decidedBy = new Types.ObjectId(actor.id);
    ext.decidedAt = new Date();
    ext.decisionNote = note;
    await ext.save({ session });
    await audit({ actor, action: `extension.${ext.status}`, entityType: 'RentalExtension', entityId: ext._id, after: { months: ext.requestedMonths, newEndDate: ext.newEndDate }, note }, session);
    await notify(
      {
        user: r.customer,
        type: 'extension_update',
        title: approve ? 'Extension approved' : 'Extension not approved',
        body: approve ? `Rental ${r.rentalNumber} now ends on ${formatDateOnly(ext.newEndDate)}. Additional rent: ₹${ext.additionalRentPaise / 100} + GST, billed monthly.` : String(note),
        link: `/customer/rentals/${r._id}`,
        email: true,
      },
      session,
    );
    return ext.toObject();
  });
}

export async function cancelExtension(user: AuthUser, rentalId: string) {
  return withTxn(async (session) => {
    const r = await customerRental(user, rentalId, session);
    const ext = await RentalExtension.findOneAndUpdate({ rental: r._id, status: 'pending' }, { $set: { status: 'cancelled' } }, { session });
    if (!ext) throw ApiError.notFound('No pending extension request');
    await transitionRental(r._id, 'extension_requested', 'active', user, session, { type: 'extension_cancelled' });
    return { cancelled: true };
  });
}

/* ======================================================================
 * Returns
 * ==================================================================== */

async function returnTerms(r: RentalDocT, pickupDate: Date) {
  const product = await Product.findById(r.product, { earlyReturnPolicy: 1 }).lean();
  const policy = product?.earlyReturnPolicy;
  const today = todayIST();
  const isEarly = pickupDate < addDays(r.endDate, -7);
  const monthsElapsed = Math.max(0, Math.floor(diffDays(pickupDate, r.startDate) / 30));
  const errors: string[] = [];
  let feePaise = 0;
  if (pickupDate <= today) errors.push('Choose a pickup date after today');
  if (isEarly) {
    if (!policy?.allowed) errors.push('Early return is not allowed for this product');
    if (policy && monthsElapsed < (policy.minMonthsBeforeReturn ?? 0)) errors.push(`Early return is possible after ${policy.minMonthsBeforeReturn} months of rental`);
    if (policy && pickupDate < addDays(today, policy.noticeDays ?? 0)) errors.push(`Early returns need ${policy.noticeDays} days' notice`);
    feePaise = percentOf(r.monthlyRentPaise, policy?.feeBps ?? 0);
  }
  return { type: isEarly ? ('early' as const) : ('end_of_term' as const), earlyReturnFeePaise: feePaise, monthsElapsed, errors, pickupDate: formatDateOnly(pickupDate), endDate: formatDateOnly(r.endDate) };
}

export async function returnQuote(user: AuthUser, rentalId: string, preferredPickupDate: string) {
  const r = await customerRental(user, rentalId);
  if (r.status !== 'active') throw ApiError.unprocessable('Only active rentals can be returned');
  return returnTerms(r, parseDateOnly(preferredPickupDate));
}

export async function requestReturn(user: AuthUser, rentalId: string, preferredPickupDate: string, reason?: string) {
  const pickup = parseDateOnly(preferredPickupDate);
  return withTxn(async (session) => {
    const r = await customerRental(user, rentalId, session);
    if (r.status !== 'active') throw ApiError.unprocessable('Only active rentals can be returned');
    const terms = await returnTerms(r, pickup);
    if (terms.errors.length) throw ApiError.unprocessable(terms.errors[0], { issues: terms.errors });
    const [rr] = await ReturnRequest.create(
      [{ rental: r._id, customer: r.customer, vendor: r.vendor, type: terms.type, preferredPickupDate: pickup, earlyReturnFeePaise: terms.earlyReturnFeePaise, reason }],
      { session },
    );
    await transitionRental(r._id, 'active', 'return_requested', user, session, { note: `${terms.type === 'early' ? 'Early return' : 'Return'} on ${preferredPickupDate}` });
    const vu = await vendorUserId(r.vendor, session);
    if (vu) await notify({ user: vu, type: 'return_update', title: 'Return requested', body: `Rental ${r.rentalNumber}, pickup on ${preferredPickupDate}.`, link: '/vendor/returns' }, session);
    return rr.toObject();
  });
}

export async function cancelReturn(user: AuthUser, rentalId: string) {
  return withTxn(async (session) => {
    const r = await customerRental(user, rentalId, session);
    const rr = await ReturnRequest.findOneAndUpdate({ rental: r._id, status: { $in: ['requested', 'confirmed'] } }, { $set: { status: 'cancelled' } }, { session });
    if (!rr) throw ApiError.unprocessable('There is no return request that can still be cancelled');
    await Pickup.deleteOne({ returnRequest: rr._id, status: 'pending' }, { session });
    await transitionRental(r._id, ['return_requested'], 'active', user, session, { type: 'return_cancelled' });
    return { cancelled: true };
  });
}

/** Vendor confirms (creates the pickup task) or rejects a return request. */
export async function decideReturn(actor: AuthUser, vendorId: Types.ObjectId, returnId: string, approve: boolean, note?: string) {
  if (!approve && !note) throw ApiError.badRequest('Validation failed', { reason: ['Tell the customer why'] });
  return withTxn(async (session) => {
    const rr = await ReturnRequest.findOne({ _id: returnId, vendor: vendorId }).session(session);
    if (!rr) throw ApiError.notFound('Return request not found');
    if (rr.status !== 'requested') throw ApiError.unprocessable(`This request is already ${rr.status}`);
    const r = await Rental.findById(rr.rental).session(session);
    rr.status = approve ? 'confirmed' : 'rejected';
    rr.decidedBy = new Types.ObjectId(actor.id);
    rr.decisionNote = note;
    await rr.save({ session });
    if (approve) {
      const order = await Order.findById(r!.order, { address: 1 }).session(session).lean();
      await Pickup.create([{ rental: r!._id, returnRequest: rr._id, vendor: vendorId, customer: r!.customer, scheduledDate: rr.preferredPickupDate, address: order!.address, status: 'pending', history: [{ status: 'pending', at: new Date(), by: actor.id }] }], { session });
      await logRentalEvent(r!._id, 'return_confirmed', 'return_requested', 'return_requested', actor, session, note);
    } else {
      await transitionRental(r!._id, 'return_requested', 'active', actor, session, { type: 'return_rejected', note });
    }
    await audit({ actor, action: `return.${rr.status}`, entityType: 'ReturnRequest', entityId: rr._id, note }, session);
    await notify({ user: r!.customer, type: 'return_update', title: approve ? 'Return confirmed' : 'Return request declined', body: approve ? `We'll schedule a pickup for ${formatDateOnly(rr.preferredPickupDate)}.` : String(note), link: `/customer/rentals/${r!._id}`, email: true }, session);
    return rr.toObject();
  });
}

/* ======================================================================
 * Pickups & inspection
 * ==================================================================== */

export async function schedulePickup(actor: AuthUser, vendorId: Types.ObjectId, pickupId: string, staffUserId: string, date?: string, slotLabel?: string) {
  await assertAssignableStaff(vendorId, staffUserId);
  return withTxn(async (session) => {
    const p = await Pickup.findOne({ _id: pickupId, vendor: vendorId }).session(session);
    if (!p) throw ApiError.notFound('Pickup not found');
    if (!['pending', 'assigned', 'scheduled'].includes(p.status)) throw ApiError.unprocessable(`A pickup that is ${p.status.replace(/_/g, ' ')} cannot be rescheduled`);
    if (date) {
      const d = parseDateOnly(date);
      if (d <= todayIST()) throw ApiError.badRequest('Validation failed', { date: ['Choose a date after today'] });
      p.scheduledDate = d;
    }
    p.staff = new Types.ObjectId(staffUserId);
    p.slotLabel = slotLabel ?? p.slotLabel ?? '10 AM – 6 PM';
    p.status = 'scheduled';
    p.history.push({ status: 'scheduled', at: new Date(), by: new Types.ObjectId(actor.id) });
    await p.save({ session });
    await ReturnRequest.updateOne({ _id: p.returnRequest }, { $set: { status: 'pickup_scheduled' } }, { session });
    await transitionRental(p.rental, ['return_requested', 'pickup_scheduled'], 'pickup_scheduled', actor, session, { note: `Pickup on ${formatDateOnly(p.scheduledDate!)}` });
    await notify(
      [
        { user: p.staff, type: 'task_assigned', title: 'New pickup assigned', body: `${formatDateOnly(p.scheduledDate!)}, ${p.address.areaName ?? p.address.cityName}`, link: `/delivery/pickups/${p._id}` },
        { user: p.customer, type: 'pickup_update', title: 'Pickup scheduled', body: `We'll collect your item on ${formatDateOnly(p.scheduledDate!)}, ${p.slotLabel}.`, link: '/customer/rentals', email: true },
      ],
      session,
    );
    return p.toObject();
  });
}

export async function staffPickedUp(actor: AuthUser, pickupId: string, photos: Array<{ url: string; publicId?: string; alt?: string }>, note?: string) {
  if (!photos.length) throw ApiError.badRequest('Validation failed', { photos: ['Upload at least one pickup photo'] });
  return withTxn(async (session) => {
    const p = await Pickup.findOne({ _id: pickupId, staff: actor.id }).session(session);
    if (!p) throw ApiError.notFound('Pickup not found');
    if (p.status !== 'scheduled') throw ApiError.unprocessable(`Cannot pick up: pickup is ${p.status.replace(/_/g, ' ')}`);
    if (p.scheduledDate && p.scheduledDate > todayIST()) throw ApiError.unprocessable('This pickup is scheduled for a later date');
    p.proofPhotos.push(...photos);
    p.status = 'inspection_pending';
    p.history.push({ status: 'picked_up', at: new Date(), by: new Types.ObjectId(actor.id), note }, { status: 'inspection_pending', at: new Date(), by: new Types.ObjectId(actor.id) });
    await p.save({ session });
    const r = await transitionRental(p.rental, 'pickup_scheduled', 'inspection_pending', actor, session, { type: 'picked_up', note, set: { returnedAt: todayIST() } });
    if (r) await InventoryUnit.updateOne({ _id: r.unit }, { $set: { status: 'inspection' } }, { session });
    await notify({ user: p.customer, type: 'pickup_update', title: 'Item collected', body: 'We have collected your rental. Your deposit will be settled after inspection.', link: '/customer/rentals' }, session);
    return p.toObject();
  });
}

export interface InspectionInput {
  checklist: Array<{ item: string; ok: boolean; note?: string }>;
  conditionGrade: 'excellent' | 'good' | 'fair' | 'damaged';
  damageFound: boolean;
  notes?: string;
  photos: Array<{ url: string; publicId?: string; alt?: string }>;
  /** Vendor's estimate of the damage cost (paise), required when damage is found. */
  estimatedDamagePaise?: number;
}

/** Inspection by the assigned staff member or the vendor. Clean returns settle immediately. */
export async function recordInspection(actor: AuthUser, scope: { staffUserId?: string; vendorId?: Types.ObjectId }, pickupId: string, input: InspectionInput) {
  if (input.damageFound && !input.photos.length) throw ApiError.badRequest('Validation failed', { photos: ['Add photos of the damage'] });
  if (input.damageFound && !input.estimatedDamagePaise) throw ApiError.badRequest('Validation failed', { estimatedDamagePaise: ['Estimate the repair cost'] });
  return withTxn(async (session) => {
    const p = await Pickup.findOne({ _id: pickupId, ...(scope.staffUserId ? { staff: scope.staffUserId } : { vendor: scope.vendorId }) }).session(session);
    if (!p) throw ApiError.notFound('Pickup not found');
    if (p.status !== 'inspection_pending') throw ApiError.unprocessable('This pickup is not waiting for inspection');
    p.inspection = { ...input, inspectedBy: new Types.ObjectId(actor.id), at: new Date() } as never;
    p.history.push({ status: 'inspected', at: new Date(), by: new Types.ObjectId(actor.id), note: input.notes });
    const r = await Rental.findById(p.rental).session(session);
    if (!r) throw ApiError.notFound('Rental not found');

    if (input.damageFound) {
      const [claim] = await DamageClaim.create(
        [{ claimNumber: formatNumber('DC', await nextSequence('damage', session)), rental: r._id, pickup: p._id, vendor: r.vendor, customer: r.customer, reportedBy: actor.id, description: input.notes ?? 'Damage found at inspection', photos: input.photos, claimedPaise: input.estimatedDamagePaise ?? 0, status: 'submitted' }],
        { session },
      );
      await InventoryUnit.updateOne({ _id: r.unit }, { $set: { status: 'damaged', notes: `Damage claim ${claim.claimNumber}` } }, { session });
      await logRentalEvent(r._id, 'damage_reported', 'inspection_pending', 'inspection_pending', actor, session, input.notes, { claim: claim.claimNumber, claimedPaise: claim.claimedPaise });
      p.status = 'completed';
      await p.save({ session });
      const vu = await vendorUserId(r.vendor, session);
      await notify(
        [
          { user: r.customer, type: 'damage_claim', title: 'Damage reported on your return', body: `Claim ${claim.claimNumber}: estimated ₹${claim.claimedPaise / 100}. Nothing is deducted from your deposit until you agree or a dispute is resolved.`, link: `/customer/rentals/${r._id}`, email: true },
          ...(vu ? [{ user: vu, type: 'damage_claim' as const, title: `Damage claim ${claim.claimNumber} opened`, body: 'An admin will review the claim.', link: '/vendor/damage-reports' }] : []),
        ],
        session,
      );
      return { pickup: p.toObject(), damageClaim: claim.toObject(), settled: false };
    }

    p.status = 'completed';
    await p.save({ session });
    const unitStatus = input.conditionGrade === 'fair' ? 'maintenance' : 'available';
    const settlement = await settleRental(r._id, actor, session, { unitStatus });
    return { pickup: p.toObject(), damageClaim: null, settled: true, settlement };
  });
}

/* ======================================================================
 * Damage claims & disputes
 * ==================================================================== */

export async function customerRespondToClaim(user: AuthUser, claimId: string, response: 'accept' | 'dispute', dispute?: { subject: string; description: string; evidence?: Array<{ url: string; publicId?: string; alt?: string }> }) {
  return withTxn(async (session) => {
    const claim = await DamageClaim.findOne({ _id: claimId, customer: user.id }).session(session);
    if (!claim) throw ApiError.notFound('Damage claim not found');
    if (response === 'accept') {
      if (!['approved', 'partially_approved'].includes(claim.status)) throw ApiError.unprocessable('You can accept a claim once an admin has reviewed it');
      claim.customerConsentAt = new Date();
      claim.deductionAuthorizedAt = new Date();
      claim.deductionAuthorizedBy = 'customer_consent';
      claim.status = 'settled';
      await claim.save({ session });
      await audit({ actor: user, action: 'damage_claim.customer_accepted', entityType: 'DamageClaim', entityId: claim._id, after: { approvedPaise: claim.approvedPaise } }, session);
      const settlement = await settleRental(claim.rental, user, session, { damagePaise: claim.approvedPaise, unitStatus: 'damaged' });
      return { claim: claim.toObject(), settlement };
    }
    if (['settled', 'rejected', 'disputed'].includes(claim.status)) throw ApiError.unprocessable(`This claim is already ${claim.status}`);
    if (!dispute) throw ApiError.badRequest('Validation failed', { subject: ['Describe the dispute'] });
    const [d] = await Dispute.create(
      [{ disputeNumber: formatNumber('DS', await nextSequence('dispute', session)), rental: claim.rental, damageClaim: claim._id, raisedBy: user.id, raisedByRole: 'customer', subject: dispute.subject, description: dispute.description, evidence: dispute.evidence ?? [] }],
      { session },
    );
    claim.status = 'disputed';
    await claim.save({ session });
    await transitionRental(claim.rental, ['inspection_pending'], 'disputed', user, session, { note: `Dispute ${d.disputeNumber}` });
    await audit({ actor: user, action: 'dispute.opened', entityType: 'Dispute', entityId: d._id, after: { claim: claim.claimNumber } }, session);
    return { claim: claim.toObject(), dispute: d.toObject() };
  });
}

/** Admin review. The decision alone never deducts money: the customer must accept, or dispute it for an admin resolution. */
export async function adminDecideClaim(actor: AuthUser, claimId: string, approvedPaise: number, note: string) {
  return withTxn(async (session) => {
    const claim = await DamageClaim.findById(claimId).session(session);
    if (!claim) throw ApiError.notFound('Damage claim not found');
    if (!['submitted', 'under_review', 'approved', 'partially_approved'].includes(claim.status)) throw ApiError.unprocessable(`This claim is ${claim.status}`);
    if (approvedPaise > claim.claimedPaise) throw ApiError.badRequest('Validation failed', { approvedPaise: ['Cannot approve more than was claimed'] });
    const before = { status: claim.status, approvedPaise: claim.approvedPaise };
    claim.approvedPaise = approvedPaise;
    claim.status = approvedPaise === 0 ? 'rejected' : approvedPaise === claim.claimedPaise ? 'approved' : 'partially_approved';
    claim.decision = { by: new Types.ObjectId(actor.id), note, at: new Date() };
    await claim.save({ session });
    await audit({ actor, action: 'damage_claim.decided', entityType: 'DamageClaim', entityId: claim._id, before, after: { status: claim.status, approvedPaise }, note }, session);

    let settlement = null;
    if (approvedPaise === 0) {
      // Claim rejected: nothing to deduct, the deposit can be settled now.
      settlement = await settleRental(claim.rental, actor, session, { damagePaise: 0, unitStatus: 'damaged' });
    }
    await notify(
      {
        user: claim.customer,
        type: 'damage_claim',
        title: approvedPaise === 0 ? 'Damage claim rejected' : 'Damage claim reviewed',
        body: approvedPaise === 0 ? 'No damage charge applies. Your deposit is being refunded.' : `Approved charge: ₹${approvedPaise / 100}. Accept it to settle your deposit, or raise a dispute.`,
        link: '/customer/rentals',
        email: true,
      },
      session,
    );
    return { claim: claim.toObject(), settlement };
  });
}

/** Admin resolves a dispute; for damage disputes, the decided amount becomes deductible (authorised decision). */
export async function adminResolveDispute(actor: AuthUser, disputeId: string, resolution: string, decidedPaise?: number) {
  return withTxn(async (session) => {
    const d = await Dispute.findById(disputeId).session(session);
    if (!d) throw ApiError.notFound('Dispute not found');
    if (['resolved', 'closed'].includes(d.status)) throw ApiError.unprocessable('This dispute is already resolved');
    d.status = 'resolved';
    d.resolution = resolution;
    d.resolvedAt = new Date();
    d.assignedAdmin = new Types.ObjectId(actor.id);
    let settlement = null;
    if (d.damageClaim) {
      if (decidedPaise === undefined) throw ApiError.badRequest('Validation failed', { decidedPaise: ['Decide the damage amount (0 to waive)'] });
      const claim = await DamageClaim.findById(d.damageClaim).session(session);
      if (!claim) throw ApiError.notFound('Damage claim not found');
      if (decidedPaise > claim.claimedPaise) throw ApiError.badRequest('Validation failed', { decidedPaise: ['Cannot exceed the claimed amount'] });
      d.decidedPaise = decidedPaise;
      claim.approvedPaise = decidedPaise;
      claim.status = 'settled';
      claim.deductionAuthorizedAt = new Date();
      claim.deductionAuthorizedBy = 'dispute_resolution';
      claim.decision = { by: new Types.ObjectId(actor.id), note: resolution, at: new Date() };
      await claim.save({ session });
      await transitionRental(claim.rental, 'disputed', 'inspection_pending', actor, session, { type: 'dispute_resolved', note: resolution });
      settlement = await settleRental(claim.rental, actor, session, { damagePaise: decidedPaise, unitStatus: 'damaged' });
    }
    await d.save({ session });
    await audit({ actor, action: 'dispute.resolved', entityType: 'Dispute', entityId: d._id, after: { decidedPaise }, note: resolution }, session);
    await notify({ user: d.raisedBy, type: 'dispute_update', title: `Dispute ${d.disputeNumber} resolved`, body: resolution, link: '/customer/rentals', email: true }, session);
    return { dispute: d.toObject(), settlement };
  });
}

/* ======================================================================
 * Deposit settlement
 * ==================================================================== */

/**
 * Closes a returned rental: computes deductions (early-return fee, late fee,
 * authorised damage, unpaid rent), refunds the rest of the deposit, frees the unit
 * and completes the rental. Damage is only deducted when passed in by an authorised path.
 */
export async function settleRental(rentalId: Types.ObjectId, actor: AuthUser | null, session: ClientSession, opts: { damagePaise?: number; unitStatus?: 'available' | 'maintenance' | 'damaged' } = {}) {
  const r = await Rental.findById(rentalId).session(session);
  if (!r) throw ApiError.notFound('Rental not found');
  if (r.status !== 'inspection_pending') throw ApiError.unprocessable('Rental is not awaiting settlement');
  const s = await getSettings();
  const returnedAt = r.returnedAt ?? todayIST();
  const rr = await ReturnRequest.findOne({ rental: r._id, status: { $in: ['pickup_scheduled', 'confirmed'] } }).session(session);

  const earlyFee = rr?.type === 'early' ? rr.earlyReturnFeePaise : 0;
  const daysLate = Math.max(0, diffDays(returnedAt, r.endDate) - (s.lateFee?.graceDays ?? 0));
  const lateFee = daysLate * percentOf(r.monthlyRentPaise, s.lateFee?.perDayBps ?? 0);
  const damage = opts.damagePaise ?? 0;

  // Rent bills that fell due before the return and were never paid are recovered from the deposit.
  const unpaid = await Payment.find({ rental: r._id, purpose: 'monthly_rent', status: { $in: ['pending', 'failed'] }, dueDate: { $lt: returnedAt } }).session(session);
  const unpaidRent = unpaid.reduce((a, p) => a + p.amountPaise, 0);

  const deductions = [
    ...(earlyFee ? [{ reason: 'Early return fee', amountPaise: earlyFee }] : []),
    ...(lateFee ? [{ reason: `Late return (${daysLate} day${daysLate === 1 ? '' : 's'})`, amountPaise: lateFee }] : []),
    ...(damage ? [{ reason: 'Approved damage charge', amountPaise: damage, damageClaim: (await DamageClaim.findOne({ rental: r._id }).session(session).lean())?._id }] : []),
    ...(unpaidRent ? [{ reason: 'Unpaid rent', amountPaise: unpaidRent }] : []),
  ];
  const totalDeductions = deductions.reduce((a, d) => a + d.amountPaise, 0);
  const refundPaise = Math.max(0, r.depositPaise - totalDeductions);
  const balanceDue = Math.max(0, totalDeductions - r.depositPaise);

  // Unpaid bills are now covered by the deposit; future bills are no longer due.
  for (const p of unpaid) {
    p.status = 'successful';
    p.gateway = 'deposit_adjustment';
    p.isSimulated = false;
    p.paidAt = new Date();
    await p.save({ session });
  }
  await Payment.updateMany({ rental: r._id, purpose: 'monthly_rent', status: 'pending', dueDate: { $gte: returnedAt } }, { $set: { status: 'failed', failureReason: 'Not due: rental returned' } }, { session });

  const orderPayment = await Payment.findOne({ order: r.order, purpose: 'order', status: { $in: ['successful', 'partially_refunded'] } }).session(session);
  const g = gateway();
  if (refundPaise > 0 && orderPayment) {
    const { refundRef } = await g.refund({ gatewayRef: orderPayment.gatewayRef ?? '', amountPaise: refundPaise });
    orderPayment.refundedPaise += refundPaise;
    orderPayment.status = orderPayment.refundedPaise >= orderPayment.amountPaise ? 'refunded' : 'partially_refunded';
    await orderPayment.save({ session });
  }
  await Refund.create(
    [{ payment: orderPayment?._id, rental: r._id, order: r.order, customer: r.customer, kind: 'deposit', grossPaise: r.depositPaise, deductions, amountPaise: refundPaise, status: 'processed', isSimulated: g.isSimulated, processedBy: actor?.id, processedAt: new Date(), note: 'Deposit settlement' }],
    { session },
  );
  if (balanceDue > 0) {
    await Payment.create(
      [{ paymentNumber: formatNumber('PAY', await nextSequence('payment', session)), customer: r.customer, rental: r._id, purpose: 'damage', amountPaise: balanceDue, gateway: g.name, isSimulated: g.isSimulated, status: 'pending', dueDate: addDays(todayIST(), 7) }],
      { session },
    );
  }

  await Reservation.updateOne({ _id: r.reservation }, { $set: { status: 'completed', end: returnedAt > r.startDate ? returnedAt : r.endDate } }, { session });
  await InventoryUnit.updateOne({ _id: r.unit }, { $set: { status: opts.unitStatus ?? 'available' } }, { session });
  if (rr) {
    rr.status = 'completed';
    await rr.save({ session });
  }
  const depositStatus = refundPaise === r.depositPaise ? 'refunded' : refundPaise === 0 ? 'forfeited' : 'partially_refunded';
  await transitionRental(r._id, 'inspection_pending', 'completed', actor, session, {
    type: 'settled',
    note: `Deposit refund ₹${refundPaise / 100}`,
    set: {
      completedAt: new Date(),
      depositStatus,
      depositRefundedPaise: refundPaise,
      settlement: { depositPaise: r.depositPaise, earlyReturnFeePaise: earlyFee, lateFeePaise: lateFee, lateDays: daysLate, damagePaise: damage, unpaidRentPaise: unpaidRent, refundPaise, balanceDuePaise: balanceDue, settledAt: new Date() },
    },
  });
  await audit({ actor, action: 'deposit.settled', entityType: 'Rental', entityId: r._id, after: { refundPaise, deductions, balanceDue, simulated: g.isSimulated } }, session);

  // The order completes when none of its rentals is still running.
  const open = await Rental.exists({ order: r.order, status: { $nin: ['completed', 'cancelled'] as RentalStatus[] } }).session(session);
  if (!open) await Order.updateOne({ _id: r.order }, { $set: { status: 'completed' } }, { session });

  await notify(
    {
      user: r.customer,
      type: 'refund_update',
      title: 'Deposit settled',
      body: `Refund: ₹${refundPaise / 100}${deductions.length ? ` after deductions (${deductions.map((d) => d.reason).join(', ')})` : ''}.${balanceDue ? ` Balance due: ₹${balanceDue / 100}.` : ''}`,
      link: `/customer/rentals/${r._id}`,
      email: true,
    },
    session,
  );
  return { refundPaise, deductions, balanceDuePaise: balanceDue, depositStatus };
}
