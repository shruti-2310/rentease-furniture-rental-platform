import type { ClientSession, Types } from 'mongoose';
import { AuditLog } from './platform.models';
import type { AuthUser } from '../../middleware/auth';

export interface AuditEntry {
  actor?: AuthUser | null;
  action: string;
  entityType: string;
  entityId: Types.ObjectId | string;
  before?: unknown;
  after?: unknown;
  note?: string;
  ip?: string;
}

/** Append-only audit record. Pass the transaction session so the log commits/aborts with the change. */
export async function audit(entry: AuditEntry, session?: ClientSession) {
  await AuditLog.create(
    [
      {
        actor: entry.actor?.id,
        actorRole: entry.actor?.role ?? 'system',
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        before: entry.before,
        after: entry.after,
        note: entry.note,
        ip: entry.ip,
      },
    ],
    { session },
  );
}
