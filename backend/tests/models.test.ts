import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../src/config/db';
import '../src/models';
import { Product, RentalPlan, User } from '../src/models';

describe('models', () => {
  beforeAll(async () => connectDB());
  afterAll(async () => disconnectDB());

  it('registers every collection from docs/DATABASE.md and builds indexes', async () => {
    const names = mongoose.modelNames();
    for (const required of [
      'User', 'Session', 'Address', 'Vendor', 'DeliveryStaff', 'Category', 'Product', 'RentalPlan', 'InventoryUnit',
      'Reservation', 'Cart', 'Wishlist', 'Order', 'OrderItem', 'Rental', 'RentalEvent', 'RentalExtension', 'ReturnRequest',
      'Payment', 'Refund', 'VendorSettlement', 'Commission', 'Delivery', 'Pickup', 'MaintenanceTicket', 'DamageClaim',
      'Dispute', 'Review', 'Coupon', 'CouponRedemption', 'Referral', 'Notification', 'ServiceArea', 'TimeSlot',
      'RoomPackage', 'AuditLog', 'PlatformSetting', 'Counter', 'CmsBlock', 'Announcement', 'BrowsingEvent',
      'PasswordReset', 'EmailVerification',
    ]) {
      expect(names, required).toContain(required);
    }
    for (const name of names) await mongoose.model(name).syncIndexes();
  });

  it('rejects non-integer money', async () => {
    const plan = new RentalPlan({ product: new mongoose.Types.ObjectId(), tenureMonths: 6, monthlyRentPaise: 99.5 });
    await expect(plan.validate()).rejects.toThrow(/integer/);
  });

  it('rejects tenures outside the allowed set', async () => {
    const plan = new RentalPlan({ product: new mongoose.Types.ObjectId(), tenureMonths: 7, monthlyRentPaise: 100 });
    await expect(plan.validate()).rejects.toThrow();
  });

  it('enforces unique email', async () => {
    await User.create({ name: 'A', email: 'dup@example.com', passwordHash: 'x', role: 'customer' });
    await expect(User.create({ name: 'B', email: 'DUP@example.com', passwordHash: 'x', role: 'customer' })).rejects.toThrow(/duplicate/);
  });

  it('product defaults to draft and is not public', async () => {
    const p = new Product({ vendor: new mongoose.Types.ObjectId(), category: new mongoose.Types.ObjectId(), name: 'Bed', slug: 'bed', description: 'd', depositPaise: 100 });
    expect(p.status).toBe('draft');
  });
});
