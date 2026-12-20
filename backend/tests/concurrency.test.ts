import { afterAll, beforeAll, expect, it } from 'vitest';
import mongoose, { Types } from 'mongoose';
import { setupTestApp, teardownTestApp } from './helpers';
import { InventoryUnit, Reservation } from '../src/modules/inventory/inventory.models';
import { reserveUnit } from '../src/modules/inventory/reservation.service';

beforeAll(async () => {
  await setupTestApp();
});
afterAll(teardownTestApp);

/**
 * Business rule 2: multiple customers must never reserve the same physical unit
 * for overlapping periods, even when their transactions run at the same moment.
 */
it('6 concurrent booking transactions for 1 unit produce exactly 1 reservation (3 rounds)', async () => {
  const product = new Types.ObjectId();
  await InventoryUnit.create({ product, vendor: new Types.ObjectId(), serialNumber: 'ONLY-1', status: 'available' });
  const start = new Date('2027-01-10T00:00:00Z');
  const end = new Date('2027-04-10T00:00:00Z');

  const attempt = async () => {
    const s = await mongoose.startSession();
    try {
      await s.withTransaction(() => reserveUnit({ productId: product, start, end, kind: 'rental' }, s));
      return 'ok';
    } catch (e) {
      return (e as Error).message;
    } finally {
      await s.endSession();
    }
  };

  for (let round = 0; round < 3; round++) {
    await Reservation.deleteMany({ product });
    const results = await Promise.all(Array.from({ length: 6 }, attempt));
    expect(results.filter((r) => r === 'ok')).toHaveLength(1);
    expect(results.filter((r) => r !== 'ok').every((r) => /not available/i.test(r))).toBe(true);
    expect(await Reservation.countDocuments({ product, status: 'active' })).toBe(1);
  }
});
