import { Types } from 'mongoose';
import { formatDateOnly } from '../../utils/dates';
import { User } from '../users/user.models';
import { Vendor } from '../vendors/vendor.models';
import { Product } from '../catalog/catalog.models';
import { InventoryUnit } from '../inventory/inventory.models';
import { Order } from '../commerce/commerce.models';
import { Rental, ReturnRequest } from '../rentals/rental.models';
import { Commission, Payment, Refund } from '../payments/payment.models';
import { DamageClaim, MaintenanceTicket } from '../operations/operations.models';

export interface ReportColumn {
  key: string;
  label: string;
  /** Integer paise; rendered as rupees in CSV and UI. */
  money?: boolean;
}
export interface Report {
  title: string;
  columns: ReportColumn[];
  rows: Array<Record<string, string | number | null>>;
  totals?: Record<string, number>;
}
export interface ReportRange {
  from: Date;
  to: Date; // exclusive
  vendorId?: Types.ObjectId; // vendor-scoped reports
}

export const REPORT_TYPES = ['revenue', 'rentals', 'orders', 'customers', 'vendors', 'inventory', 'maintenance', 'returns', 'damage-claims', 'cities', 'payments'] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

const MAX_ROWS = 5000;
const d = (v?: Date | null) => (v ? formatDateOnly(new Date(v)) : '');
const inRange = (r: ReportRange, field = 'createdAt'): Record<string, unknown> => ({ [field]: { $gte: r.from, $lt: r.to } });
const vendorScope = (r: ReportRange, field = 'vendor'): Record<string, unknown> => (r.vendorId ? { [field]: r.vendorId } : {});
const nameOf = (v: unknown, key = 'name') => ((v as Record<string, string> | null)?.[key] ?? '') as string;

function sumCols(rows: Report['rows'], cols: ReportColumn[]) {
  return Object.fromEntries(cols.filter((c) => c.money).map((c) => [c.key, rows.reduce((a, r) => a + (Number(r[c.key]) || 0), 0)]));
}

const BUILDERS: Record<ReportType, (r: ReportRange) => Promise<Report>> = {
  /** Revenue by month from commission records (rent, delivery, installation). */
  async revenue(r) {
    const fromP = formatDateOnly(r.from).slice(0, 7);
    const toP = formatDateOnly(new Date(r.to.getTime() - 1)).slice(0, 7);
    const rows = await Commission.aggregate([
      { $match: { period: { $gte: fromP, $lte: toP }, ...vendorScope(r) } },
      { $group: { _id: '$period', gross: { $sum: '$grossPaise' }, commission: { $sum: '$commissionPaise' }, net: { $sum: '$netVendorPaise' }, payments: { $addToSet: '$payment' } } },
      { $sort: { _id: 1 } },
    ]);
    const columns = [
      { key: 'month', label: 'Month' },
      { key: 'payments', label: 'Payments' },
      { key: 'gross', label: 'Gross revenue', money: true },
      { key: 'commission', label: 'Platform commission', money: true },
      { key: 'net', label: 'Vendor earnings', money: true },
    ];
    const out = rows.map((x) => ({ month: x._id, payments: x.payments.length, gross: x.gross, commission: x.commission, net: x.net }));
    return { title: 'Revenue', columns, rows: out, totals: sumCols(out, columns) };
  },

  async rentals(r) {
    const rows = await Rental.find({ ...inRange(r), ...vendorScope(r) })
      .sort({ createdAt: -1 })
      .limit(MAX_ROWS)
      .populate({ path: 'product', select: 'name' })
      .populate({ path: 'customer', select: 'name' })
      .populate({ path: 'vendor', select: 'businessName' })
      .lean();
    const columns = [
      { key: 'rental', label: 'Rental' }, { key: 'created', label: 'Created' }, { key: 'product', label: 'Product' }, { key: 'customer', label: 'Customer' },
      { key: 'vendor', label: 'Vendor' }, { key: 'status', label: 'Status' }, { key: 'start', label: 'Start' }, { key: 'end', label: 'End' }, { key: 'tenure', label: 'Months' },
      { key: 'monthly', label: 'Monthly rent', money: true }, { key: 'deposit', label: 'Deposit', money: true }, { key: 'depositStatus', label: 'Deposit status' },
    ];
    const out = rows.map((x) => ({
      rental: x.rentalNumber, created: d(x.createdAt), product: nameOf(x.product), customer: nameOf(x.customer), vendor: nameOf(x.vendor, 'businessName'),
      status: x.status, start: d(x.startDate), end: d(x.endDate), tenure: x.tenureMonths, monthly: x.monthlyRentPaise, deposit: x.depositPaise, depositStatus: x.depositStatus,
    }));
    return { title: 'Rentals', columns, rows: out, totals: sumCols(out, columns) };
  },

  async orders(r) {
    const rows = await Order.find({ ...inRange(r), ...(r.vendorId ? { vendors: r.vendorId } : {}) }).sort({ createdAt: -1 }).limit(MAX_ROWS).populate({ path: 'customer', select: 'name' }).lean();
    const columns = [
      { key: 'order', label: 'Order' }, { key: 'created', label: 'Created' }, { key: 'customer', label: 'Customer' }, { key: 'city', label: 'City' }, { key: 'status', label: 'Status' },
      { key: 'payment', label: 'Payment' }, { key: 'delivery', label: 'Delivery date' }, { key: 'rent', label: 'First-month rent', money: true }, { key: 'discount', label: 'Discount', money: true },
      { key: 'deposit', label: 'Deposit', money: true }, { key: 'tax', label: 'GST', money: true }, { key: 'payable', label: 'Paid at checkout', money: true }, { key: 'coupon', label: 'Coupon' },
    ];
    const out = rows.map((x) => ({
      order: x.orderNumber, created: d(x.createdAt), customer: nameOf(x.customer), city: x.address?.cityName ?? '', status: x.status, payment: x.paymentStatus, delivery: d(x.deliveryDate),
      rent: x.pricing.rentPaise, discount: x.pricing.discountPaise, deposit: x.pricing.depositPaise, tax: x.pricing.taxPaise, payable: x.pricing.payableNowPaise, coupon: x.coupon?.code ?? '',
    }));
    return { title: 'Orders', columns, rows: out, totals: sumCols(out, columns) };
  },

  async customers(r) {
    const users = await User.find({ role: 'customer', ...inRange(r) }).sort({ createdAt: -1 }).limit(MAX_ROWS).lean();
    const ids = users.map((u) => u._id);
    const [stats, paid] = await Promise.all([
      Rental.aggregate<{ _id: Types.ObjectId; rentals: number; active: number }>([
        { $match: { customer: { $in: ids } } },
        { $group: { _id: '$customer', rentals: { $sum: 1 }, active: { $sum: { $cond: [{ $in: ['$status', ['active', 'extension_requested', 'return_requested', 'pickup_scheduled']] }, 1, 0] } } } },
      ]),
      Payment.aggregate<{ _id: Types.ObjectId; paid: number }>([
        { $match: { customer: { $in: ids }, status: { $in: ['successful', 'partially_refunded'] } } },
        { $group: { _id: '$customer', paid: { $sum: { $subtract: ['$amountPaise', '$refundedPaise'] } } } },
      ]),
    ]);
    const columns = [
      { key: 'name', label: 'Name' }, { key: 'email', label: 'Email' }, { key: 'phone', label: 'Phone' }, { key: 'joined', label: 'Joined' }, { key: 'status', label: 'Status' },
      { key: 'rentals', label: 'Rentals' }, { key: 'active', label: 'Active' }, { key: 'paid', label: 'Net paid', money: true },
    ];
    const out = users.map((u) => {
      const s = stats.find((x) => x._id.equals(u._id));
      return { name: u.name, email: u.email, phone: u.phone ?? '', joined: d(u.createdAt), status: u.status, rentals: s?.rentals ?? 0, active: s?.active ?? 0, paid: paid.find((x) => x._id.equals(u._id))?.paid ?? 0 };
    });
    return { title: 'Customers', columns, rows: out, totals: sumCols(out, columns) };
  },

  async vendors(r) {
    const vendors = await Vendor.find({}).sort({ businessName: 1 }).limit(MAX_ROWS).lean();
    const fromP = formatDateOnly(r.from).slice(0, 7);
    const toP = formatDateOnly(new Date(r.to.getTime() - 1)).slice(0, 7);
    const [rev, rentals, products] = await Promise.all([
      Commission.aggregate<{ _id: Types.ObjectId; gross: number; commission: number; net: number }>([{ $match: { period: { $gte: fromP, $lte: toP } } }, { $group: { _id: '$vendor', gross: { $sum: '$grossPaise' }, commission: { $sum: '$commissionPaise' }, net: { $sum: '$netVendorPaise' } } }]),
      Rental.aggregate<{ _id: Types.ObjectId; n: number }>([{ $match: inRange(r) }, { $group: { _id: '$vendor', n: { $sum: 1 } } }]),
      Product.aggregate<{ _id: Types.ObjectId; n: number }>([{ $match: { status: 'approved' } }, { $group: { _id: '$vendor', n: { $sum: 1 } } }]),
    ]);
    const columns = [
      { key: 'vendor', label: 'Vendor' }, { key: 'status', label: 'Status' }, { key: 'products', label: 'Live products' }, { key: 'rentals', label: 'New rentals' },
      { key: 'rating', label: 'Rating' }, { key: 'gross', label: 'Gross revenue', money: true }, { key: 'commission', label: 'Commission', money: true }, { key: 'net', label: 'Vendor earnings', money: true },
    ];
    const out = vendors.map((v) => {
      const x = rev.find((y) => y._id.equals(v._id));
      return { vendor: v.businessName, status: v.status, products: products.find((p) => p._id.equals(v._id))?.n ?? 0, rentals: rentals.find((p) => p._id.equals(v._id))?.n ?? 0, rating: v.ratingAvg ?? 0, gross: x?.gross ?? 0, commission: x?.commission ?? 0, net: x?.net ?? 0 };
    });
    return { title: 'Vendors', columns, rows: out, totals: sumCols(out, columns) };
  },

  /** Stock and utilisation per product (point in time, not date-filtered). */
  async inventory(r) {
    const rows = await InventoryUnit.aggregate([
      { $match: vendorScope(r) },
      {
        $group: {
          _id: '$product',
          total: { $sum: { $cond: [{ $ne: ['$status', 'retired'] }, 1, 0] } },
          available: { $sum: { $cond: [{ $eq: ['$status', 'available'] }, 1, 0] } },
          rented: { $sum: { $cond: [{ $eq: ['$status', 'rented'] }, 1, 0] } },
          maintenance: { $sum: { $cond: [{ $eq: ['$status', 'maintenance'] }, 1, 0] } },
          damaged: { $sum: { $cond: [{ $eq: ['$status', 'damaged'] }, 1, 0] } },
        },
      },
      { $lookup: { from: 'products', localField: '_id', foreignField: '_id', as: 'p' } },
      { $unwind: '$p' },
      { $lookup: { from: 'vendors', localField: 'p.vendor', foreignField: '_id', as: 'v' } },
      { $unwind: '$v' },
      { $sort: { 'p.name': 1 } },
      { $limit: MAX_ROWS },
    ]);
    const columns = [
      { key: 'product', label: 'Product' }, { key: 'vendor', label: 'Vendor' }, { key: 'total', label: 'Units' }, { key: 'available', label: 'Available' },
      { key: 'rented', label: 'Rented' }, { key: 'maintenance', label: 'Maintenance' }, { key: 'damaged', label: 'Damaged' }, { key: 'utilization', label: 'Utilisation %' },
    ];
    const out = rows.map((x) => ({ product: x.p.name, vendor: x.v.businessName, total: x.total, available: x.available, rented: x.rented, maintenance: x.maintenance, damaged: x.damaged, utilization: x.total ? Math.round((x.rented / x.total) * 100) : 0 }));
    return { title: 'Inventory & utilisation', columns, rows: out };
  },

  async maintenance(r) {
    const rows = await MaintenanceTicket.find({ ...inRange(r), ...vendorScope(r) }, { responses: 0 })
      .sort({ createdAt: -1 })
      .limit(MAX_ROWS)
      .populate({ path: 'product', select: 'name' })
      .populate({ path: 'vendor', select: 'businessName' })
      .populate({ path: 'assignee', select: 'name' })
      .lean();
    const columns = [
      { key: 'ticket', label: 'Ticket' }, { key: 'created', label: 'Created' }, { key: 'product', label: 'Product' }, { key: 'vendor', label: 'Vendor' }, { key: 'category', label: 'Category' },
      { key: 'status', label: 'Status' }, { key: 'assignee', label: 'Technician' }, { key: 'resolved', label: 'Resolved' }, { key: 'hours', label: 'Hours to resolve' },
    ];
    const out = rows.map((t) => ({
      ticket: t.ticketNumber, created: d(t.createdAt), product: nameOf(t.product), vendor: nameOf(t.vendor, 'businessName'), category: t.category, status: t.status, assignee: nameOf(t.assignee),
      resolved: d(t.resolvedAt), hours: t.resolvedAt ? Math.round((new Date(t.resolvedAt).getTime() - new Date(t.createdAt).getTime()) / 3_600_000) : null,
    }));
    return { title: 'Maintenance', columns, rows: out };
  },

  async returns(r) {
    const rows = await ReturnRequest.find({ ...inRange(r), ...vendorScope(r) }).sort({ createdAt: -1 }).limit(MAX_ROWS).populate({ path: 'rental', select: 'rentalNumber depositPaise depositRefundedPaise settlement' }).lean();
    const columns = [
      { key: 'rental', label: 'Rental' }, { key: 'requested', label: 'Requested' }, { key: 'type', label: 'Type' }, { key: 'status', label: 'Status' }, { key: 'pickup', label: 'Pickup date' },
      { key: 'earlyFee', label: 'Early-return fee', money: true }, { key: 'lateFee', label: 'Late fee', money: true }, { key: 'deposit', label: 'Deposit', money: true }, { key: 'refunded', label: 'Refunded', money: true },
    ];
    const out = rows.map((x) => {
      const rental = x.rental as unknown as { rentalNumber?: string; depositPaise?: number; depositRefundedPaise?: number; settlement?: { lateFeePaise?: number } } | null;
      return { rental: rental?.rentalNumber ?? '', requested: d(x.createdAt), type: x.type, status: x.status, pickup: d(x.preferredPickupDate), earlyFee: x.earlyReturnFeePaise, lateFee: rental?.settlement?.lateFeePaise ?? 0, deposit: rental?.depositPaise ?? 0, refunded: rental?.depositRefundedPaise ?? 0 };
    });
    return { title: 'Returns', columns, rows: out, totals: sumCols(out, columns) };
  },

  async 'damage-claims'(r) {
    const rows = await DamageClaim.find({ ...inRange(r), ...vendorScope(r) }).sort({ createdAt: -1 }).limit(MAX_ROWS).populate({ path: 'vendor', select: 'businessName' }).populate({ path: 'customer', select: 'name' }).lean();
    const columns = [
      { key: 'claim', label: 'Claim' }, { key: 'created', label: 'Opened' }, { key: 'vendor', label: 'Vendor' }, { key: 'customer', label: 'Customer' }, { key: 'status', label: 'Status' },
      { key: 'claimed', label: 'Claimed', money: true }, { key: 'approved', label: 'Approved', money: true }, { key: 'authorisedBy', label: 'Deduction authorised by' },
    ];
    const out = rows.map((c) => ({ claim: c.claimNumber, created: d(c.createdAt), vendor: nameOf(c.vendor, 'businessName'), customer: nameOf(c.customer), status: c.status, claimed: c.claimedPaise, approved: c.approvedPaise, authorisedBy: c.deductionAuthorizedBy ?? '' }));
    return { title: 'Damage claims', columns, rows: out, totals: sumCols(out, columns) };
  },

  async cities(r) {
    const rows = await Rental.aggregate([
      { $match: { ...inRange(r), status: { $ne: 'cancelled' }, ...vendorScope(r) } },
      { $group: { _id: '$city', rentals: { $sum: 1 }, monthly: { $sum: '$monthlyRentPaise' }, deposits: { $sum: '$depositPaise' } } },
      { $lookup: { from: 'serviceareas', localField: '_id', foreignField: '_id', as: 'c' } },
      { $unwind: { path: '$c', preserveNullAndEmptyArrays: true } },
      { $sort: { rentals: -1 } },
    ]);
    const columns = [{ key: 'city', label: 'City' }, { key: 'rentals', label: 'Rentals' }, { key: 'monthly', label: 'Monthly rent (sum)', money: true }, { key: 'deposits', label: 'Deposits held', money: true }];
    const out = rows.map((x) => ({ city: x.c?.name ?? 'Unknown', rentals: x.rentals, monthly: x.monthly, deposits: x.deposits }));
    return { title: 'City-wise performance', columns, rows: out, totals: sumCols(out, columns) };
  },

  async payments(r) {
    const rows = await Payment.find(inRange(r), { gatewayRef: 0 }).sort({ createdAt: -1 }).limit(MAX_ROWS).populate({ path: 'customer', select: 'name' }).lean();
    const refunds = await Refund.aggregate<{ n: number; amount: number }>([{ $match: { processedAt: { $gte: r.from, $lt: r.to } } }, { $group: { _id: null, n: { $sum: 1 }, amount: { $sum: '$amountPaise' } } }]);
    const columns = [
      { key: 'payment', label: 'Payment' }, { key: 'created', label: 'Created' }, { key: 'customer', label: 'Customer' }, { key: 'purpose', label: 'Purpose' }, { key: 'status', label: 'Status' },
      { key: 'amount', label: 'Amount', money: true }, { key: 'deposit', label: 'of which deposit', money: true }, { key: 'tax', label: 'of which GST', money: true }, { key: 'refunded', label: 'Refunded', money: true },
      { key: 'gateway', label: 'Gateway' }, { key: 'simulated', label: 'Simulated' },
    ];
    const out = rows.map((p) => ({
      payment: p.paymentNumber, created: d(p.createdAt), customer: nameOf(p.customer), purpose: p.purpose, status: p.status, amount: p.amountPaise, deposit: p.depositPaise,
      tax: p.taxPaise, refunded: p.refundedPaise, gateway: p.gateway, simulated: p.isSimulated ? 'yes' : 'no',
    }));
    return { title: `Payments (refunds in period: ${refunds[0]?.n ?? 0}, ₹${((refunds[0]?.amount ?? 0) / 100).toFixed(2)})`, columns, rows: out, totals: sumCols(out, columns) };
  },
};

/** Vendors may only run reports scoped to their own data. */
export const VENDOR_REPORTS: ReportType[] = ['revenue', 'rentals', 'orders', 'inventory', 'maintenance', 'returns', 'damage-claims', 'cities'];

export function buildReport(type: ReportType, range: ReportRange) {
  return BUILDERS[type](range);
}

/** RFC 4180 CSV; money in rupees with 2 decimals; formula-like cells are neutralised for spreadsheets. */
export function toCsv(report: Report): string {
  const esc = (v: unknown) => {
    let s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // CSV injection guard
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = report.columns.map((c) => esc(c.money ? `${c.label} (INR)` : c.label)).join(',');
  const lines = report.rows.map((row) => report.columns.map((c) => esc(c.money ? ((Number(row[c.key]) || 0) / 100).toFixed(2) : row[c.key])).join(','));
  return `﻿${[header, ...lines].join('\r\n')}\r\n`;
}
