import type { ClientSession, Types } from 'mongoose';
import type { AuthUser } from '../../middleware/auth';
import { audit } from '../platform/audit.service';
import { Rental, RentalEvent, type RentalStatus } from './rental.models';

/**
 * Moves a rental to a new status, writing a timeline event and an audit record
 * in the same transaction. `from` guards against concurrent changes.
 */
export async function transitionRental(
  rentalId: Types.ObjectId,
  from: RentalStatus | RentalStatus[],
  to: RentalStatus,
  actor: AuthUser | null,
  session: ClientSession,
  opts: { type?: string; note?: string; set?: Record<string, unknown>; meta?: Record<string, unknown> } = {},
) {
  const fromList = Array.isArray(from) ? from : [from];
  const before = await Rental.findOne({ _id: rentalId }, { status: 1 }).session(session).lean();
  const r = await Rental.findOneAndUpdate(
    { _id: rentalId, status: { $in: fromList } },
    { $set: { status: to, ...(opts.set ?? {}) } },
    { session, returnDocument: 'after' },
  );
  if (!r) return null;
  await logRentalEvent(rentalId, opts.type ?? to, before?.status ?? null, to, actor, session, opts.note, opts.meta);
  await audit({ actor, action: 'rental.status_changed', entityType: 'Rental', entityId: rentalId, before: { status: before?.status }, after: { status: to, ...(opts.set ?? {}) }, note: opts.note }, session);
  return r;
}

export async function logRentalEvent(
  rentalId: Types.ObjectId,
  type: string,
  fromStatus: string | null,
  toStatus: string,
  actor: AuthUser | null,
  session: ClientSession,
  note?: string,
  meta?: Record<string, unknown>,
) {
  await RentalEvent.create([{ rental: rentalId, type, fromStatus: fromStatus ?? undefined, toStatus, actor: actor?.id, actorRole: actor?.role ?? 'system', note, meta }], { session });
}
