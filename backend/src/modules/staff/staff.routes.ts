import { Router } from 'express';
import mongoose, { Types } from 'mongoose';
import { z } from 'zod';
import { authenticate, authorize, requireVendor } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { email, idParam, nonEmpty, objectId, password, phone } from '../../validators/common';
import { ApiError } from '../../utils/ApiError';
import { sendCreated, sendSuccess } from '../../utils/response';
import { audit } from '../platform/audit.service';
import { notify } from '../notifications/notification.service';
import { hashPassword } from '../auth/auth.service';
import { User } from '../users/user.models';
import { DeliveryStaff, STAFF_STATUSES } from '../vendors/vendor.models';
import { Delivery, Pickup } from '../operations/operations.models';

const createBody = z.object({
  name: nonEmpty(100),
  email,
  phone,
  /** Initial password, shared with the staff member out of band; they can change it after signing in. */
  password,
  vehicleNumber: z.string().trim().toUpperCase().max(15).optional(),
  serviceAreas: z.array(objectId).max(50).default([]),
});

/**
 * Staff management for vendors (their own team) and admins (platform staff, vendor = null).
 * Staff only ever see tasks assigned to them.
 */
function staffRouter(scope: 'vendor' | 'admin') {
  const r = Router();
  if (scope === 'vendor') r.use(authenticate, authorize('vendor'), requireVendor());
  else r.use(authenticate, authorize('admin'));
  const vendorOf = (req: { vendorId?: Types.ObjectId }) => (scope === 'vendor' ? req.vendorId! : null);

  r.get('/', async (req, res) => {
    const filter = scope === 'vendor' ? { vendor: req.vendorId } : {};
    const staff = await DeliveryStaff.find(filter).populate({ path: 'user', select: 'name email phone status lastLoginAt' }).populate({ path: 'vendor', select: 'businessName' }).lean();
    const ids = staff.map((s) => (s.user as unknown as { _id: Types.ObjectId })._id);
    const open = await Delivery.aggregate<{ _id: Types.ObjectId; n: number }>([
      { $match: { staff: { $in: ids }, status: { $in: ['assigned', 'accepted', 'on_the_way', 'arrived'] } } },
      { $group: { _id: '$staff', n: { $sum: 1 } } },
    ]);
    const om = new Map(open.map((o) => [String(o._id), o.n]));
    sendSuccess(res, staff.map((s) => ({ ...s, openTasks: om.get(String((s.user as unknown as { _id: Types.ObjectId })._id)) ?? 0 })));
  });

  r.post('/', validate({ body: createBody }), async (req, res) => {
    const b = req.valid.body as z.infer<typeof createBody>;
    if (await User.exists({ $or: [{ email: b.email }, { phone: b.phone }] })) throw ApiError.conflict('An account with this email or phone already exists');
    const session = await mongoose.startSession();
    try {
      let created!: { userId: Types.ObjectId; staffId: Types.ObjectId };
      await session.withTransaction(async () => {
        const [user] = await User.create([{ name: b.name, email: b.email, phone: b.phone, passwordHash: await hashPassword(b.password), role: 'delivery', status: 'active' }], { session });
        const [staff] = await DeliveryStaff.create([{ user: user._id, vendor: vendorOf(req), serviceAreas: b.serviceAreas, vehicleNumber: b.vehicleNumber }], { session });
        await audit({ actor: req.user, action: 'staff.created', entityType: 'DeliveryStaff', entityId: staff._id, after: { email: b.email, vendor: vendorOf(req) } }, session);
        created = { userId: user._id, staffId: staff._id };
      });
      await notify({ user: created.userId, type: 'system', title: 'Welcome to the RentEase delivery team', body: 'Your assigned deliveries and pickups will appear in your task list.', link: '/delivery' });
      sendCreated(res, await DeliveryStaff.findById(created.staffId).populate({ path: 'user', select: 'name email phone status' }).lean());
    } finally {
      await session.endSession();
    }
  });

  r.patch(
    '/:id',
    validate({ params: idParam, body: z.object({ status: z.enum(STAFF_STATUSES), vehicleNumber: z.string().trim().toUpperCase().max(15), serviceAreas: z.array(objectId).max(50) }).partial().strict() }),
    async (req, res) => {
      const s = await DeliveryStaff.findOne({ _id: req.valid.params.id, ...(scope === 'vendor' ? { vendor: req.vendorId } : {}) });
      if (!s) throw ApiError.notFound('Staff member not found');
      const before = s.toObject();
      s.set(req.valid.body);
      await s.save();
      // Deactivating staff also blocks their login.
      if (req.valid.body.status) await User.updateOne({ _id: s.user }, { $set: { status: req.valid.body.status === 'inactive' ? 'suspended' : 'active' } });
      await audit({ actor: req.user, action: 'staff.updated', entityType: 'DeliveryStaff', entityId: s._id, before, after: req.valid.body });
      sendSuccess(res, s);
    },
  );

  return r;
}

export const vendorStaffRouter = staffRouter('vendor');
export const adminStaffRouter = staffRouter('admin');

/** Staff a vendor may assign: their own team plus platform staff. Returns the staff User id or throws. */
export async function assertAssignableStaff(vendorId: Types.ObjectId, staffUserId: string) {
  const s = await DeliveryStaff.findOne({ user: staffUserId, $or: [{ vendor: vendorId }, { vendor: null }], status: { $ne: 'inactive' } }).lean();
  if (!s) throw ApiError.badRequest('Validation failed', { staffUserId: ['Choose an active member of your delivery team'] });
  if (!(await User.exists({ _id: staffUserId, role: 'delivery', status: 'active' }))) throw ApiError.badRequest('Validation failed', { staffUserId: ['This staff account is not active'] });
  return s;
}

export async function staffOpenCounts(userId: string) {
  const [d, p] = await Promise.all([
    Delivery.countDocuments({ staff: userId, status: { $in: ['assigned', 'accepted', 'on_the_way', 'arrived'] } }),
    Pickup.countDocuments({ staff: userId, status: { $in: ['assigned', 'scheduled'] } }),
  ]);
  return { deliveries: d, pickups: p };
}
