import { logger } from '../config/logger';
import { ServiceArea } from '../modules/service-areas/service-area.model';
import { getSettings } from '../modules/platform/settings.service';
import { TimeSlot } from '../modules/commerce/commerce.models';
import { DEFAULT_SLOTS } from '../modules/timeslots/timeslots.service';

/**
 * Idempotent base data every environment needs: platform settings and the
 * launch geography (India → Gujarat → Ahmedabad/Gandhinagar + areas).
 * Safe to run on every boot; existing records are never modified.
 */
const AHMEDABAD_AREAS: Array<[string, string[]]> = [
  ['Navrangpura', ['380009']],
  ['Satellite', ['380015']],
  ['Vastrapur', ['380015']],
  ['Prahlad Nagar', ['380015']],
  ['Bopal', ['380058']],
  ['Thaltej', ['380054', '380059']],
  ['Maninagar', ['380008']],
  ['Chandkheda', ['382424']],
  ['Bodakdev', ['380054']],
  ['Gota', ['382481']],
];
const GANDHINAGAR_AREAS: Array<[string, string[]]> = [
  ['Sector 21', ['382021']],
  ['Kudasan', ['382421']],
];

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function upsertArea(type: 'country' | 'state' | 'city' | 'area', name: string, parent: unknown, postalCodes: string[] = []) {
  return ServiceArea.findOneAndUpdate(
    { parent: parent ?? null, slug: slug(name) },
    { $setOnInsert: { type, name, slug: slug(name), parent: parent ?? null, postalCodes } },
    { upsert: true, returnDocument: 'after' },
  ).lean();
}

export async function ensureBaseData() {
  await getSettings();
  const india = await upsertArea('country', 'India', null);
  const gujarat = await upsertArea('state', 'Gujarat', india!._id);
  for (const [cityName, areas] of [
    ['Ahmedabad', AHMEDABAD_AREAS],
    ['Gandhinagar', GANDHINAGAR_AREAS],
  ] as const) {
    const city = await upsertArea('city', cityName, gujarat!._id, [...new Set(areas.flatMap(([, pins]) => pins))]);
    for (const [areaName, pins] of areas) await upsertArea('area', areaName, city!._id, pins);
    // Default delivery windows, only for cities that have none yet.
    if (!(await TimeSlot.exists({ city: city!._id }))) {
      await TimeSlot.insertMany(DEFAULT_SLOTS.map((s) => ({ ...s, city: city!._id, capacity: 8, daysOfWeek: [1, 2, 3, 4, 5, 6] })));
    }
  }
  logger.debug('Base data ensured');
}
