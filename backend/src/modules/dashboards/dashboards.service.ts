import { Types } from 'mongoose';
import { addDays, addMonths, todayIST } from '../../utils/dates';
import { User } from '../users/user.models';
import { Vendor } from '../vendors/vendor.models';
import { Product } from '../catalog/catalog.models';
import { InventoryUnit } from '../inventory/inventory.models';
import { Order, OrderItem } from '../commerce/commerce.models';
import { Rental, RentalExtension, ReturnRequest, type RentalStatus } from '../rentals/rental.models';
import { Commission, Payment } from '../payments/payment.models';
import { Delivery, DamageClaim, Dispute, MaintenanceTicket, Pickup, type DeliveryStatus } from '../operations/operations.models';
import { Notification } from '../engagement/engagement.models';

/** Rental statuses where the item is with the customer and earning rent. */
export const LIVE_RENTAL: RentalStatus[] = ['active', 'extension_requested', 'return_requested', 'pickup_scheduled'];

/**
 * Customer retention: of the customers who have rented at least once, the share who came back,
 * either by placing a second order or by extending a rental. Cancelled rentals do not count.
 */
export async function customerRetention(vendorId?: Types.ObjectId) {
  const match: Record<string, unknown> = { status: { $ne: 'cancelled' } };
  if (vendorId) match.vendor = vendorId;
  const [byCustomer, extended] = await Promise.all([
    Rental.aggregate<{ _id: Types.ObjectId; orders: number }>([
      { $match: match },
      { $group: { _id: '$customer', orders: { $addToSet: '$order' } } },
      { $project: { orders: { $size: '$orders' } } },
    ]),
    RentalExtension.distinct('customer', { status: 'approved', ...(vendorId ? { vendor: vendorId } : {}) }),
  ]);
  const extendedSet = new Set(extended.map(String));
  const retained = byCustomer.filter((c) => c.orders > 1 || extendedSet.has(String(c._id))).length;
  return { rentingCustomers: byCustomer.length, retainedCustomers: retained, retentionPct: byCustomer.length ? Math.round((retained / byCustomer.length) * 100) : 0 };
}

/** Average hours from a maintenance ticket being raised to being resolved, for tickets resolved in the last 90 days. */
export async function maintenanceResolution(vendorId?: Types.ObjectId) {
  const match: Record<string, unknown> = { resolvedAt: { $gte: addDays(new Date(), -90) } };
  if (vendorId) match.vendor = vendorId;
  const [row] = await MaintenanceTicket.aggregate<{ n: number; avgMs: number }>([
    { $match: match },
    { $group: { _id: null, n: { $sum: 1 }, avgMs: { $avg: { $subtract: ['$resolvedAt', '$createdAt'] } } } },
  ]);
  return { resolvedTickets90d: row?.n ?? 0, avgResolutionHours: row ? Math.round((row.avgMs / 3_600_000) * 10) / 10 : null };
}

/** The last `n` calendar months as YYYY-MM, oldest first (current month last). */
export function lastMonths(n: number): string[] {
  const start = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
  return Array.from({ length: n }, (_, i) => addMonths(start, i - (n - 1)).toISOString().slice(0, 7));
}

function monthStart(period: string) {
  return new Date(`${period}-01T00:00:00.000Z`);
}

/** Fills missing months with zeros so charts have a continuous axis. */
function series<T extends Record<string, number>>(months: string[], rows: Array<{ _id: string } & Partial<T>>, keys: Array<keyof T>) {
  const m = new Map(rows.map((r) => [r._id, r]));
  return months.map((month) => ({ month, ...Object.fromEntries(keys.map((k) => [k, (m.get(month)?.[k] as number) ?? 0])) })) as Array<{ month: string } & T>;
}

const byMonth = (field: string) => ({ $dateToString: { format: '%Y-%m', date: `$${field}` } });

/* ======================================================================
 * Admin
 * ==================================================================== */
export async function adminDashboard() {
  const months = lastMonths(6);
  const since = monthStart(months[0]);
  const today = todayIST();
  const thisMonth = months[months.length - 1];

  const [
    totalCustomers, totalVendors, activeVendors, pendingVendors, totalProducts, pendingProducts, totalOrders,
    activeRentals, openTickets, pendingReturns, mrrRow, revenueRows, rentalRows, customerRows,
    categoryRows, vendorRows, cityRows, unitRows, pendingPaymentsRow,
  ] = await Promise.all([
    User.countDocuments({ role: 'customer' }),
    Vendor.countDocuments(),
    Vendor.countDocuments({ status: 'approved' }),
    Vendor.countDocuments({ status: 'pending' }),
    Product.countDocuments({ status: { $ne: 'archived' } }),
    Product.countDocuments({ status: 'pending_approval' }),
    Order.countDocuments({ status: { $ne: 'pending_payment' } }),
    Rental.countDocuments({ status: { $in: LIVE_RENTAL } }),
    MaintenanceTicket.countDocuments({ status: { $in: ['open', 'assigned', 'in_progress', 'waiting_for_customer'] } }),
    ReturnRequest.countDocuments({ status: { $in: ['requested', 'confirmed', 'pickup_scheduled'] } }),
    Rental.aggregate<{ mrr: number }>([{ $match: { status: { $in: LIVE_RENTAL } } }, { $group: { _id: null, mrr: { $sum: '$monthlyRentPaise' } } }]),
    Commission.aggregate<{ _id: string; gross: number; commission: number }>([
      { $match: { period: { $in: months } } },
      { $group: { _id: '$period', gross: { $sum: '$grossPaise' }, commission: { $sum: '$commissionPaise' } } },
    ]),
    Rental.aggregate<{ _id: string; rentals: number }>([{ $match: { createdAt: { $gte: since }, status: { $ne: 'cancelled' } } }, { $group: { _id: byMonth('createdAt'), rentals: { $sum: 1 } } }]),
    User.aggregate<{ _id: string; customers: number }>([{ $match: { role: 'customer', createdAt: { $gte: since } } }, { $group: { _id: byMonth('createdAt'), customers: { $sum: 1 } } }]),
    OrderItem.aggregate<{ _id: string; orders: number }>([
      { $match: { status: { $nin: ['cancelled', 'rejected'] } } },
      { $lookup: { from: 'products', localField: 'product', foreignField: '_id', as: 'p' } },
      { $unwind: '$p' },
      { $lookup: { from: 'categories', localField: 'p.category', foreignField: '_id', as: 'c' } },
      { $unwind: '$c' },
      { $group: { _id: '$c.name', orders: { $sum: 1 } } },
      { $sort: { orders: -1 } },
      { $limit: 8 },
    ]),
    Commission.aggregate<{ _id: Types.ObjectId; gross: number; net: number }>([
      { $match: { period: { $in: months } } },
      { $group: { _id: '$vendor', gross: { $sum: '$grossPaise' }, net: { $sum: '$netVendorPaise' } } },
      { $sort: { gross: -1 } },
      { $limit: 6 },
    ]),
    Rental.aggregate<{ _id: Types.ObjectId; rentals: number }>([{ $match: { status: { $in: LIVE_RENTAL } } }, { $group: { _id: '$city', rentals: { $sum: 1 } } }]),
    InventoryUnit.aggregate<{ _id: string; n: number }>([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
    Payment.aggregate<{ n: number; amount: number }>([{ $match: { status: { $in: ['pending', 'failed'] }, purpose: { $ne: 'order' } } }, { $group: { _id: null, n: { $sum: 1 }, amount: { $sum: '$amountPaise' } } }]),
  ]);

  const [vendorNames, cityNames] = await Promise.all([
    Vendor.find({ _id: { $in: vendorRows.map((v) => v._id) } }, { businessName: 1 }).lean(),
    (await import('../service-areas/service-area.model')).ServiceArea.find({ _id: { $in: cityRows.map((c) => c._id) } }, { name: 1 }).lean(),
  ]);
  const units = Object.fromEntries(unitRows.map((u) => [u._id, u.n])) as Record<string, number>;
  const bookable = (units.available ?? 0) + (units.reserved ?? 0) + (units.rented ?? 0);
  const thisMonthRevenue = revenueRows.find((r) => r._id === thisMonth);

  // Operational alerts: things an admin should act on.
  const [failedPayments, overdueBills, openDisputes, claimsToReview, damagedUnits, unassignedSoon, recentOrders, recentUsers, vendorQueue, productQueue] = await Promise.all([
    Payment.countDocuments({ status: 'failed', updatedAt: { $gte: addDays(new Date(), -7) } }),
    Payment.countDocuments({ purpose: 'monthly_rent', status: 'pending', dueDate: { $lt: today } }),
    Dispute.countDocuments({ status: { $in: ['open', 'investigating'] } }),
    DamageClaim.countDocuments({ status: { $in: ['submitted', 'under_review'] } }),
    InventoryUnit.countDocuments({ status: 'damaged' }),
    Delivery.countDocuments({ status: null, scheduledDate: { $lte: addDays(today, 2) } }),
    Order.find({ status: { $ne: 'pending_payment' } }, { orderNumber: 1, status: 1, paymentStatus: 1, 'pricing.payableNowPaise': 1, createdAt: 1, customer: 1, 'address.cityName': 1 }).sort({ createdAt: -1 }).limit(6).populate({ path: 'customer', select: 'name' }).lean(),
    User.find({ role: { $in: ['customer', 'vendor'] } }, { name: 1, email: 1, role: 1, createdAt: 1 }).sort({ createdAt: -1 }).limit(6).lean(),
    Vendor.find({ status: 'pending' }, { businessName: 1, createdAt: 1, contactEmail: 1 }).sort({ createdAt: 1 }).limit(5).lean(),
    Product.find({ status: 'pending_approval' }, { name: 1, vendor: 1, updatedAt: 1 }).sort({ updatedAt: 1 }).limit(5).populate({ path: 'vendor', select: 'businessName' }).lean(),
  ]);

  const alerts = [
    claimsToReview && { level: 'warning', text: `${claimsToReview} damage claim(s) waiting for review`, href: '/admin/damage-claims' },
    openDisputes && { level: 'warning', text: `${openDisputes} open dispute(s)`, href: '/admin/disputes' },
    overdueBills && { level: 'danger', text: `${overdueBills} rent bill(s) overdue`, href: '/admin/payments?status=pending' },
    failedPayments && { level: 'danger', text: `${failedPayments} failed payment(s) in the last 7 days`, href: '/admin/payments?status=failed' },
    unassignedSoon && { level: 'warning', text: `${unassignedSoon} delivery(ies) in the next 2 days without staff`, href: '/admin/deliveries' },
    damagedUnits && { level: 'info', text: `${damagedUnits} damaged unit(s) out of stock`, href: '/admin/inventory' },
  ].filter(Boolean);

  return {
    kpis: {
      totalCustomers, totalVendors, activeVendors, totalProducts, activeRentals, totalOrders,
      mrrPaise: mrrRow[0]?.mrr ?? 0,
      grossRevenueThisMonthPaise: thisMonthRevenue?.gross ?? 0,
      platformRevenueThisMonthPaise: thisMonthRevenue?.commission ?? 0,
      pendingPayments: pendingPaymentsRow[0]?.n ?? 0,
      pendingPaymentsPaise: pendingPaymentsRow[0]?.amount ?? 0,
      pendingVendorApprovals: pendingVendors,
      pendingProductApprovals: pendingProducts,
      openMaintenanceTickets: openTickets,
      pendingReturns,
      ...(await customerRetention()),
      ...(await maintenanceResolution()),
    },
    charts: {
      revenue: series<{ gross: number; commission: number }>(months, revenueRows, ['gross', 'commission']),
      rentalGrowth: series<{ rentals: number }>(months, rentalRows, ['rentals']),
      customerGrowth: series<{ customers: number }>(months, customerRows, ['customers']),
      ordersByCategory: categoryRows.map((c) => ({ category: c._id, orders: c.orders })),
      vendorPerformance: vendorRows.map((v) => ({ vendor: vendorNames.find((n) => n._id.equals(v._id))?.businessName ?? 'Vendor', grossPaise: v.gross, netPaise: v.net })),
      utilization: { rented: units.rented ?? 0, reserved: units.reserved ?? 0, available: units.available ?? 0, maintenance: units.maintenance ?? 0, damaged: units.damaged ?? 0, inspection: units.inspection ?? 0, ratePct: bookable ? Math.round(((units.rented ?? 0) / bookable) * 100) : 0 },
      cityDistribution: cityRows.map((c) => ({ city: cityNames.find((n) => n._id.equals(c._id))?.name ?? 'Unknown', rentals: c.rentals })),
    },
    recentOrders,
    recentRegistrations: recentUsers,
    pendingApprovals: { vendors: vendorQueue, products: productQueue },
    alerts,
  };
}

/* ======================================================================
 * Vendor
 * ==================================================================== */
export async function vendorDashboard(vendorId: Types.ObjectId) {
  const months = lastMonths(6);
  const since = monthStart(months[0]);
  const vid = new Types.ObjectId(String(vendorId));
  const thisMonth = months[months.length - 1];
  const today = todayIST();

  const [products, unitRows, activeRentals, pendingBookings, openTickets, pendingReturns, pendingExtensions, revenueRows, rentalRows, popular, utilRows, pendingBillsRow, unassigned, upcomingDeliveries] = await Promise.all([
    Product.countDocuments({ vendor: vid, status: { $ne: 'archived' } }),
    InventoryUnit.aggregate<{ _id: string; n: number }>([{ $match: { vendor: vid } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    Rental.countDocuments({ vendor: vid, status: { $in: LIVE_RENTAL } }),
    OrderItem.countDocuments({ vendor: vid, status: 'pending', order: { $in: await Order.find({ vendors: vid, status: { $ne: 'pending_payment' } }).distinct('_id') } }),
    MaintenanceTicket.countDocuments({ vendor: vid, status: { $in: ['open', 'assigned', 'in_progress', 'waiting_for_customer'] } }),
    ReturnRequest.countDocuments({ vendor: vid, status: { $in: ['requested', 'confirmed', 'pickup_scheduled'] } }),
    RentalExtension.countDocuments({ vendor: vid, status: 'pending' }),
    Commission.aggregate<{ _id: string; gross: number; net: number; commission: number }>([
      { $match: { vendor: vid, period: { $in: months } } },
      { $group: { _id: '$period', gross: { $sum: '$grossPaise' }, net: { $sum: '$netVendorPaise' }, commission: { $sum: '$commissionPaise' } } },
    ]),
    Rental.aggregate<{ _id: string; rentals: number }>([{ $match: { vendor: vid, createdAt: { $gte: since }, status: { $ne: 'cancelled' } } }, { $group: { _id: byMonth('createdAt'), rentals: { $sum: 1 } } }]),
    Product.find({ vendor: vid, status: 'approved' }, { name: 1, rentalCount: 1, ratingAvg: 1, minMonthlyPaise: 1 }).sort({ rentalCount: -1, ratingAvg: -1 }).limit(5).lean(),
    InventoryUnit.aggregate<{ _id: Types.ObjectId; total: number; rented: number }>([
      { $match: { vendor: vid, status: { $ne: 'retired' } } },
      { $group: { _id: '$product', total: { $sum: 1 }, rented: { $sum: { $cond: [{ $eq: ['$status', 'rented'] }, 1, 0] } } } },
      { $sort: { rented: -1 } },
      { $limit: 8 },
    ]),
    Payment.aggregate<{ n: number; amount: number }>([
      { $match: { purpose: 'monthly_rent', status: { $in: ['pending', 'failed'] } } },
      { $lookup: { from: 'rentals', localField: 'rental', foreignField: '_id', as: 'r' } },
      { $unwind: '$r' },
      { $match: { 'r.vendor': vid } },
      { $group: { _id: null, n: { $sum: 1 }, amount: { $sum: '$amountPaise' } } },
    ]),
    Delivery.countDocuments({ vendor: vid, status: null }),
    Delivery.find({ vendor: vid, scheduledDate: { $gte: today, $lte: addDays(today, 7) }, status: { $nin: ['delivered', 'completed'] } }, { scheduledDate: 1, slotLabel: 1, status: 1, 'address.areaName': 1, 'address.fullName': 1, orderItem: 1 })
      .sort({ scheduledDate: 1 })
      .limit(6)
      .populate({ path: 'orderItem', select: 'productSnapshot.name' })
      .lean(),
  ]);
  const units = Object.fromEntries(unitRows.map((u) => [u._id, u.n])) as Record<string, number>;
  const productNames = await Product.find({ _id: { $in: utilRows.map((u) => u._id) } }, { name: 1 }).lean();
  const thisRev = revenueRows.find((r) => r._id === thisMonth);

  return {
    kpis: {
      totalProducts: products,
      availableInventory: units.available ?? 0,
      totalUnits: Object.entries(units).filter(([k]) => k !== 'retired').reduce((a, [, n]) => a + n, 0),
      activeRentals,
      pendingBookings,
      monthlyRevenuePaise: thisRev?.net ?? 0,
      monthlyGrossPaise: thisRev?.gross ?? 0,
      pendingPayments: pendingBillsRow[0]?.n ?? 0,
      pendingPaymentsPaise: pendingBillsRow[0]?.amount ?? 0,
      maintenanceRequests: openTickets,
      returnRequests: pendingReturns,
      extensionRequests: pendingExtensions,
      unassignedDeliveries: unassigned,
      ...(await customerRetention(vid)),
      ...(await maintenanceResolution(vid)),
    },
    charts: {
      revenue: series<{ gross: number; net: number; commission: number }>(months, revenueRows, ['gross', 'net', 'commission']),
      rentalOrders: series<{ rentals: number }>(months, rentalRows, ['rentals']),
      utilization: utilRows.map((u) => ({ product: productNames.find((p) => p._id.equals(u._id))?.name ?? 'Product', rented: u.rented, total: u.total, ratePct: u.total ? Math.round((u.rented / u.total) * 100) : 0 })),
      popularProducts: popular.map((p) => ({ name: p.name, rentals: p.rentalCount, rating: p.ratingAvg })),
    },
    upcomingDeliveries,
  };
}

/* ======================================================================
 * Delivery staff
 * ==================================================================== */
export async function deliveryDashboard(staffUserId: string) {
  const today = todayIST();
  const me = new Types.ObjectId(staffUserId);
  const open: DeliveryStatus[] = ['assigned', 'accepted', 'on_the_way', 'arrived'];
  const [todayDeliveries, todayPickups, upcomingDeliveries, upcomingPickups, completedThisMonth, failed, openTickets] = await Promise.all([
    Delivery.countDocuments({ staff: me, scheduledDate: today, status: { $in: open } }),
    Pickup.countDocuments({ staff: me, scheduledDate: today, status: { $in: ['scheduled', 'inspection_pending'] } }),
    Delivery.countDocuments({ staff: me, scheduledDate: { $gt: today }, status: { $in: open } }),
    Pickup.countDocuments({ staff: me, scheduledDate: { $gt: today }, status: 'scheduled' }),
    Delivery.countDocuments({ staff: me, status: { $in: ['delivered', 'completed'] }, updatedAt: { $gte: monthStart(lastMonths(1)[0]) } }),
    Delivery.countDocuments({ staff: me, status: 'failed' }),
    MaintenanceTicket.countDocuments({ assignee: me, status: { $in: ['assigned', 'in_progress', 'waiting_for_customer'] } }),
  ]);
  return { kpis: { todayDeliveries, todayPickups, upcomingDeliveries, upcomingPickups, completedThisMonth, failedDeliveries: failed, openMaintenance: openTickets } };
}

/* ======================================================================
 * Customer
 * ==================================================================== */
export async function customerDashboard(userId: string) {
  const uid = new Types.ObjectId(userId);
  const today = todayIST();
  const [activeRentals, upcomingDeliveries, pendingBills, openTickets, unread, recentOrders, rentals, nextBill, endingSoon] = await Promise.all([
    Rental.countDocuments({ customer: uid, status: { $in: LIVE_RENTAL } }),
    Delivery.countDocuments({ customer: uid, status: { $nin: ['delivered', 'completed'] }, scheduledDate: { $gte: today } }),
    Payment.aggregate<{ n: number; amount: number }>([{ $match: { customer: uid, status: { $in: ['pending', 'failed'] }, purpose: { $ne: 'order' } } }, { $group: { _id: null, n: { $sum: 1 }, amount: { $sum: '$amountPaise' } } }]),
    MaintenanceTicket.countDocuments({ customer: uid, status: { $in: ['open', 'assigned', 'in_progress', 'waiting_for_customer'] } }),
    Notification.countDocuments({ user: uid, readAt: null }),
    Order.find({ customer: uid }, { orderNumber: 1, status: 1, paymentStatus: 1, 'pricing.payableNowPaise': 1, deliveryDate: 1, createdAt: 1 }).sort({ createdAt: -1 }).limit(5).lean(),
    Rental.find({ customer: uid, status: { $nin: ['cancelled'] } }, { rentalNumber: 1, status: 1, startDate: 1, endDate: 1, monthlyRentPaise: 1, product: 1 })
      .sort({ status: 1, endDate: 1 })
      .limit(6)
      .populate({ path: 'product', select: 'name slug images' })
      .lean(),
    Payment.findOne({ customer: uid, status: 'pending', purpose: 'monthly_rent' }, { amountPaise: 1, dueDate: 1, paymentNumber: 1 }).sort({ dueDate: 1 }).lean(),
    Rental.countDocuments({ customer: uid, status: 'active', endDate: { $lte: addDays(today, 14) } }),
  ]);
  return {
    kpis: { activeRentals, upcomingDeliveries, pendingPayments: pendingBills[0]?.n ?? 0, pendingPaymentsPaise: pendingBills[0]?.amount ?? 0, openTickets, unreadNotifications: unread, endingSoon },
    nextBill,
    recentOrders,
    rentals,
  };
}
