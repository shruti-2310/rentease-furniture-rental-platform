import type { ClientSession } from 'mongoose';
import { PlatformSetting, type PlatformSettingDoc } from './platform.models';

/**
 * Platform settings are read on hot paths (inside booking transactions), so this is a
 * plain read, cached briefly. It must never write inside a transaction: a shared write
 * would make every concurrent booking conflict on the same document.
 */
let cache: { value: PlatformSettingDoc; at: number } | null = null;
const TTL_MS = 10_000;

export async function getSettings(_session?: ClientSession): Promise<PlatformSettingDoc> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.value;
  let doc = await PlatformSetting.findOne({ key: 'platform' }).lean();
  if (!doc) {
    await PlatformSetting.updateOne({ key: 'platform' }, { $setOnInsert: { key: 'platform' } }, { upsert: true, setDefaultsOnInsert: true });
    doc = await PlatformSetting.findOne({ key: 'platform' }).lean();
  }
  cache = { value: doc as PlatformSettingDoc, at: Date.now() };
  return cache.value;
}

/** Call after changing settings so the next read sees them. */
export function clearSettingsCache() {
  cache = null;
}

export async function updateSettings(patch: Record<string, unknown>) {
  await getSettings();
  await PlatformSetting.updateOne({ key: 'platform' }, { $set: patch }, { runValidators: true });
  clearSettingsCache();
  return getSettings();
}
