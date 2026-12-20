/**
 * DEVELOPMENT DEMO DATA.
 *
 *   In-memory mode: runs automatically at boot (disable with SEED_DEMO=false).
 *   Real database:  npm run seed            (adds demo data if not present)
 *                   npm run seed -- --reset (DROPS the database first)
 *
 * Refuses to run when NODE_ENV=production. Every account is fictional and uses
 * documented development-only passwords (see README "Demo accounts").
 */
import fs from 'fs/promises';
import path from 'path';
import mongoose, { Types } from 'mongoose';
import { env } from '../config/env';
import { logger } from '../config/logger';
import type { AuthUser } from '../middleware/auth';
import { addDays, addMonths, formatDateOnly, todayIST } from '../utils/dates';
import { slugify } from '../utils/slug';
import { UPLOAD_ROOT } from '../utils/storage';
import { User, Address } from '../modules/users/user.models';
import { Vendor, DeliveryStaff } from '../modules/vendors/vendor.models';
import { ServiceArea } from '../modules/service-areas/service-area.model';
import { Category, Product, RentalPlan, RoomPackage } from '../modules/catalog/catalog.models';
import { InventoryUnit, Reservation } from '../modules/inventory/inventory.models';
import { Coupon, Order, OrderItem } from '../modules/commerce/commerce.models';
import { Delivery, Pickup } from '../modules/operations/operations.models';
import { Rental, ReturnRequest } from '../modules/rentals/rental.models';
import { Payment } from '../modules/payments/payment.models';
import { CmsBlock, Announcement } from '../modules/platform/platform.models';
import { Review } from '../modules/engagement/engagement.models';
import { hashPassword } from '../modules/auth/auth.service';
import { refreshPlanSummary } from '../modules/catalog/products.service';
import { addItem } from '../modules/cart/cart.service';
import { placeOrder, completeOrderPayment, vendorDecide } from '../modules/orders/orders.service';
import { assignDelivery, staffUpdateDelivery } from '../modules/deliveries/deliveries.service';
import { requestExtension, requestReturn, decideReturn, schedulePickup, staffPickedUp, recordInspection } from '../modules/rentals/lifecycle.service';
import { generateMonthlyBills, completeSimplePayment } from '../modules/payments/billing.service';
import { createTicket, changeStatus } from '../modules/maintenance/maintenance.service';
import { refreshRatings } from '../modules/engagement/engagement.routes';
import { productSvg, type Shape } from './demo-images';
import { CATEGORIES, CUSTOMERS, FAQS, PRODUCTS, STAFF, TESTIMONIALS, VENDORS } from './seed-data';

export const DEMO_PASSWORDS = { customer: 'Demo@1234', vendor: 'Vendor@1234', staff: 'Staff@1234' } as const;

const actorOf = (u: { _id: Types.ObjectId; role: string; name: string; email: string }): AuthUser => ({ id: String(u._id), role: u.role as AuthUser['role'], name: u.name, email: u.email });

async function writeImage(name: string, shape: Shape) {
  const file = `${slugify(name)}.svg`;
  const dir = path.join(UPLOAD_ROOT, 'seed');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, file), productSvg(shape, name), 'utf8');
  return { url: `/uploads/seed/${file}`, publicId: `seed/${file}`, alt: name };
}

/** Delivery dates spread over the booking window, never on Sunday. */
let dateCursor = 0;
function nextDeliveryDate() {
  dateCursor = (dateCursor % 6) + 1;
  let d = addDays(todayIST(), dateCursor + 1);
  if (d.getUTCDay() === 0) d = addDays(d, 1);
  return d;
}

export async function seedDemoData(opts: { force?: boolean } = {}) {
  if (env.isProd) throw new Error('Refusing to seed demo data in production');
  if (!opts.force && (await User.exists({ email: VENDORS[0].email }))) {
    logger.info('[seed] Demo data already present, skipping');
    return;
  }
  const started = Date.now();
  const today = todayIST();
  const admin = await User.findOne({ role: 'admin' }).lean();
  if (!admin) throw new Error('Create an admin first (dev admin or npm run create-admin)');
  const adminActor = actorOf(admin);

  /* ---------- Locations ---------- */
  const cities = Object.fromEntries((await ServiceArea.find({ type: 'city' }).lean()).map((c) => [c.name, c])) as Record<string, { _id: Types.ObjectId }>;
  const areas = Object.fromEntries((await ServiceArea.find({ type: 'area' }).lean()).map((a) => [a.name, a]));

  /* ---------- Categories ---------- */
  const catIds: Record<string, Types.ObjectId> = {};
  let order = 0;
  for (const c of CATEGORIES) {
    const image = await writeImage(`category ${c.name}`, c.shape);
    const top = await Category.create({ name: c.name, slug: slugify(c.name), group: c.group, description: c.description, image, displayOrder: order++ });
    catIds[c.name] = top._id;
    let sub = 0;
    for (const child of c.children ?? []) {
      const s = await Category.create({ name: child, slug: slugify(child), group: c.group, parent: top._id, displayOrder: sub++ });
      catIds[child] = s._id;
    }
  }

  /* ---------- Vendors, staff, customers ---------- */
  const vendorPwd = await hashPassword(DEMO_PASSWORDS.vendor);
  const vendors: Record<string, { id: Types.ObjectId; user: AuthUser }> = {};
  for (const v of VENDORS) {
    const u = await User.create({ name: v.owner, email: v.email, phone: v.phone, passwordHash: vendorPwd, role: 'vendor', status: 'active', emailVerifiedAt: new Date() });
    const doc = await Vendor.create({
      user: u._id, businessName: v.businessName, slug: slugify(v.businessName), legalName: `${v.businessName} Pvt Ltd`, gstin: v.gstin, description: v.description, businessType: v.businessType, servicesOffered: v.services,
      contactEmail: v.email, contactPhone: v.phone, address: { line1: v.line1, city: cities.Ahmedabad._id, postalCode: v.postalCode },
      serviceAreas: v.cities.map((c) => cities[c]._id), status: v.status,
      ...(v.status === 'approved' ? { approvedAt: addDays(new Date(), -120), approvedBy: admin._id, bankDetails: { accountName: v.businessName, accountNumberLast4: '4321', ifsc: 'HDFC0001234' } } : {}),
    });
    vendors[v.key] = { id: doc._id, user: actorOf(u) };
  }

  const staffPwd = await hashPassword(DEMO_PASSWORDS.staff);
  const staff: Record<string, AuthUser> = {};
  for (const s of STAFF) {
    const u = await User.create({ name: s.name, email: s.email, phone: s.phone, passwordHash: staffPwd, role: 'delivery', status: 'active', emailVerifiedAt: new Date() });
    await DeliveryStaff.create({ user: u._id, vendor: s.vendor ? vendors[s.vendor].id : null, vehicleNumber: s.vehicle, serviceAreas: [cities.Ahmedabad._id, cities.Gandhinagar._id] });
    staff[s.vendor ?? 'platform'] = actorOf(u);
  }
  const staffFor = (vendorKey: string) => staff[vendorKey] ?? staff.platform;

  const customerPwd = await hashPassword(DEMO_PASSWORDS.customer);
  const customers: Array<{ actor: AuthUser; addressId: string }> = [];
  for (const [i, c] of CUSTOMERS.entries()) {
    const u = await User.create({ name: c.name, email: c.email, phone: c.phone, passwordHash: customerPwd, role: 'customer', status: 'active', emailVerifiedAt: new Date(), referralCode: `${c.name.split(' ')[0].toUpperCase()}${1000 + i}`, preferredCity: cities.Ahmedabad._id });
    const a = await Address.create({ user: u._id, label: 'Home', fullName: c.name, phone: c.phone, line1: c.line1, area: areas[c.area]?._id, city: cities.Ahmedabad._id, postalCode: c.postalCode, isDefault: true });
    customers.push({ actor: actorOf(u), addressId: String(a._id) });
  }

  /* ---------- Products, plans, inventory ---------- */
  const productIds: Record<string, Types.ObjectId> = {};
  const productVendor: Record<string, string> = {};
  for (const p of PRODUCTS) {
    const v = VENDORS.find((x) => x.key === p.vendor)!;
    const shape = CATEGORIES.find((c) => c.name === p.category)!.shape;
    const tenures = Object.keys(p.plans).map(Number).sort((a, b) => a - b);
    const doc = await Product.create({
      vendor: vendors[p.vendor].id,
      category: catIds[p.category],
      subcategory: p.sub ? catIds[p.sub] : undefined,
      name: p.name,
      slug: slugify(p.name),
      description: `${p.name} by ${p.brand}. Professionally cleaned, sanitised and quality-checked before every delivery, with free maintenance for the whole rental.`,
      brand: p.brand,
      condition: p.condition,
      images: [await writeImage(p.name, shape), await writeImage(`${p.name} detail`, shape)],
      specifications: p.specs.map(([key, value]) => ({ key, value })),
      depositPaise: p.deposit * 100,
      deliveryChargePaise: p.delivery * 100,
      installationAvailable: Boolean(p.installation),
      installationChargePaise: (p.installation ?? 0) * 100,
      minTenureMonths: tenures[0],
      maxTenureMonths: 24,
      extensionPolicy: { allowed: true, maxExtensionMonths: 12 },
      earlyReturnPolicy: { allowed: true, minMonthsBeforeReturn: 2, feeBps: 5000, noticeDays: 7 },
      status: 'approved',
      approvedAt: addDays(new Date(), -100),
      approvedBy: admin._id,
      cityIds: v.cities.map((c) => cities[c]._id),
      tags: p.tags ?? [],
    });
    const shortest = p.plans[tenures[0] as 3]!;
    await RentalPlan.insertMany(
      tenures.map((t) => {
        const rent = p.plans[t as 3]! * 100;
        return { product: doc._id, tenureMonths: t, monthlyRentPaise: rent, discountBps: Math.floor(((shortest * 100 - rent) * 10000) / (shortest * 100)) };
      }),
    );
    await refreshPlanSummary(doc._id);
    const prefix = slugify(p.name).replace(/-/g, '').slice(0, 6).toUpperCase();
    await InventoryUnit.insertMany(Array.from({ length: p.units }, (_, i) => ({ product: doc._id, vendor: vendors[p.vendor].id, serialNumber: `${prefix}-${String(i + 1).padStart(4, '0')}`, condition: p.condition, status: 'available' })));
    productIds[p.name] = doc._id;
    productVendor[p.name] = p.vendor;
  }
  // A unit in the workshop, to show maintenance stock.
  await InventoryUnit.updateOne({ product: productIds['L-Shaped Sectional Sofa'] }, { $set: { status: 'maintenance', notes: 'Re-upholstery' } });

  /* ---------- Packages ---------- */
  const pkg = async (name: string, kind: 'room' | 'move_in', audience: 'student' | 'professional' | 'family' | 'relocation' | null, items: string[], bps: number, description: string, shape: Shape, displayOrder: number) =>
    RoomPackage.create({ name, slug: slugify(name), kind, audience: audience ?? undefined, description, items: items.map((n) => ({ product: productIds[n], quantity: 1 })), bundleDiscountBps: bps, images: [await writeImage(`package ${name}`, shape)], displayOrder });
  await pkg('Complete Bedroom', 'room', null, ['Sheesham Wood Queen Bed with Storage', 'Orthopedic Memory Foam Mattress (Queen)', 'Three Door Wardrobe with Mirror', 'Study Table with Bookshelf'], 1000, 'Bed, mattress, wardrobe and a study table: everything a bedroom needs.', 'bed', 1);
  await pkg('Living Room Starter', 'room', null, ['Velvet Three Seater Sofa', 'Round Coffee Table', '43" 4K Smart LED TV'], 800, 'A comfortable sofa, a coffee table and a smart TV.', 'sofa', 2);
  await pkg('Kitchen Essentials Pack', 'room', null, ['Double Door Refrigerator 265 L', '25 L Convection Microwave', 'RO + UV Water Purifier'], 700, 'Fridge, microwave and safe drinking water.', 'fridge', 3);
  await pkg('Student Starter Kit', 'move_in', 'student', ['Metal Frame Single Bed', 'Single Foam Mattress', 'Foldable Study Desk', 'LED Study Lamp', 'Induction Cooktop with Cookware Set'], 1200, 'Everything for a hostel or PG room on a student budget.', 'desk', 4);
  await pkg('Working Professional Setup', 'move_in', 'professional', ['Sheesham Wood Queen Bed with Storage', 'Orthopedic Memory Foam Mattress (Queen)', 'Compact Two Seater Sofa', 'Ergonomic Mesh Office Chair', 'Top Load Washing Machine 6.5 kg'], 1000, 'A comfortable 1BHK with a proper work-from-home corner.', 'office_chair', 5);
  await pkg('Family Home Package', 'move_in', 'family', ['Teak Finish King Bed', 'Six Seater Dining Set', 'Velvet Three Seater Sofa', 'Double Door Refrigerator 265 L', 'Front Load Washing Machine 7 kg', '43" 4K Smart LED TV'], 1200, 'Furnish a whole family apartment in one go.', 'table', 6);
  await pkg('Relocation Quick Move', 'move_in', 'relocation', ['Sofa Cum Bed with Storage', 'Single Door Refrigerator 190 L', '32" HD Smart LED TV', 'Top Load Washing Machine 6.5 kg'], 900, 'Just moved to the city? The basics, delivered fast.', 'washer', 7);

  /* ---------- Coupons, content ---------- */
  const now = new Date();
  await Coupon.insertMany([
    { code: 'WELCOME10', description: '10% off your first month (up to ₹500)', type: 'percent', valueBps: 1000, maxDiscountPaise: 50000, minOrderPaise: 50000, perUserLimit: 1, validFrom: addDays(now, -30), validTo: addDays(now, 90), createdBy: admin._id },
    { code: 'FLAT500', description: '₹500 off when first-month rent is ₹2,000+', type: 'fixed', valuePaise: 50000, minOrderPaise: 200000, perUserLimit: 2, usageLimit: 500, validFrom: addDays(now, -10), validTo: addDays(now, 60), createdBy: admin._id },
    { code: 'COOLSUMMER', description: '15% off CoolAir appliances', type: 'percent', valueBps: 1500, maxDiscountPaise: 75000, vendor: vendors.coolair.id, validFrom: addDays(now, -5), validTo: addDays(now, 45), createdBy: vendors.coolair.user.id },
    { code: 'EXPIRED20', description: 'Old festive offer', type: 'percent', valueBps: 2000, validFrom: addDays(now, -90), validTo: addDays(now, -30), createdBy: admin._id },
  ]);
  await CmsBlock.insertMany([
    ...FAQS.map(([key, title, body], i) => ({ kind: 'faq', key, title, body, displayOrder: i })),
    ...TESTIMONIALS.map(([key, title, body, rating], i) => ({ kind: 'testimonial', key, title, body, meta: { rating }, displayOrder: i })),
  ]);
  await Announcement.insertMany([
    { title: 'Now delivering in Gandhinagar', body: 'Furniture and appliances are now available across Gandhinagar.', audience: 'all', createdBy: admin._id },
    { title: 'Settlements move to the 5th', body: 'Vendor payouts for each month will be processed on the 5th of the following month.', audience: 'vendor', createdBy: admin._id },
  ]);

  /* ---------- Orders and rentals, through the real services ---------- */
  const placePaid = async (customer: (typeof customers)[number], lines: Array<[string, number]>) => {
    for (const [name, tenure] of lines) await addItem(customer.actor.id, { productId: String(productIds[name]), tenureMonths: tenure, quantity: 1, installation: false });
    const date = nextDeliveryDate();
    const { slotsForDate } = await import('../modules/timeslots/timeslots.service');
    const slots = (await slotsForDate(String(cities.Ahmedabad._id), date)).filter((s) => s.available);
    const placed = await placeOrder(customer.actor, { addressId: customer.addressId, deliveryDate: formatDateOnly(date), slotId: String(slots[dateCursor % slots.length]._id), acceptTerms: true });
    await completeOrderPayment(placed.payment.id, 'success', customer.actor);
    return (await OrderItem.find({ order: placed.order._id }).lean()).map((i) => ({ itemId: String(i._id), vendorKey: VENDORS.find((v) => vendors[v.key].id.equals(i.vendor))!.key, product: i.productSnapshot?.name ?? '' }));
  };

  const confirm = (it: { itemId: string; vendorKey: string }) => vendorDecide(vendors[it.vendorKey].user, vendors[it.vendorKey].id, it.itemId, 'confirm');

  const deliverNow = async (it: { itemId: string; vendorKey: string }, receiver: string) => {
    await confirm(it);
    const d = await Delivery.findOne({ orderItem: it.itemId }).lean();
    const st = staffFor(it.vendorKey);
    await assignDelivery(vendors[it.vendorKey].user, vendors[it.vendorKey].id, String(d!._id), st.id);
    await Delivery.updateOne({ _id: d!._id }, { $set: { scheduledDate: today } });
    for (const status of ['accepted', 'on_the_way', 'arrived'] as const) await staffUpdateDelivery(st, String(d!._id), { status });
    await staffUpdateDelivery(st, String(d!._id), { status: 'delivered', photos: [{ url: '/uploads/seed/category-beds.svg', alt: 'Delivered' }], customerName: receiver });
    return String(d!.rental);
  };

  /** Pretends a rental started `months` ago (dates, reservation, delivery and order move back together). */
  const backdate = async (rentalId: string, months: number) => {
    const r = await Rental.findById(rentalId).lean();
    const start = addMonths(today, -months);
    const end = addMonths(start, r!.tenureMonths);
    await Rental.updateOne({ _id: rentalId }, { $set: { startDate: start, endDate: end, activatedAt: start } });
    await Reservation.updateOne({ _id: r!.reservation }, { $set: { start, end } });
    await Delivery.updateOne({ rental: rentalId }, { $set: { scheduledDate: start } });
    await OrderItem.updateOne({ _id: r!.orderItem }, { $set: { startDate: start, endDate: end } });
    await Order.updateOne({ _id: r!.order }, { $set: { deliveryDate: start } });
    await Order.collection.updateOne({ _id: r!.order }, { $set: { createdAt: addDays(start, -3) } });
    await Rental.collection.updateOne({ _id: new Types.ObjectId(rentalId) }, { $set: { createdAt: addDays(start, -3) } });
  };

  const [riya, aarav, ananya, vikram, sneha] = customers;

  // Active rentals of different ages.
  const r1 = await placePaid(riya, [['Sheesham Wood Queen Bed with Storage', 12], ['Orthopedic Memory Foam Mattress (Queen)', 12]]);
  const riyaBed = await deliverNow(r1[0], 'Riya Shah');
  const riyaMattress = await deliverNow(r1[1], 'Riya Shah');
  await backdate(riyaBed, 4);
  await backdate(riyaMattress, 4);

  const a1 = await placePaid(aarav, [['1.5 Ton Inverter Split AC', 6], ['43" 4K Smart LED TV', 12]]);
  const aaravAc = await deliverNow(a1[0], 'Aarav Trivedi');
  const aaravTv = await deliverNow(a1[1], 'Aarav Trivedi');
  await backdate(aaravAc, 2);
  await backdate(aaravTv, 5);

  const n1 = await placePaid(ananya, [['Front Load Washing Machine 7 kg', 12], ['Velvet Three Seater Sofa', 12]]);
  const ananyaWasher = await deliverNow(n1[0], 'Ananya Iyer');
  const ananyaSofa = await deliverNow(n1[1], 'Ananya Iyer');
  await backdate(ananyaWasher, 3);
  await backdate(ananyaSofa, 1);

  const v1 = await placePaid(vikram, [['Compact Two Seater Sofa', 6]]);
  const vikramSofa = await deliverNow(v1[0], 'Vikram Rao');
  await backdate(vikramSofa, 5);

  // Rentals that ended and were returned (one clean, one with damage awaiting review).
  const v2 = await placePaid(vikram, [['Ergonomic Mesh Office Chair', 3]]);
  const vikramChair = await deliverNow(v2[0], 'Vikram Rao');
  const s1 = await placePaid(sneha, [['Round Coffee Table', 3]]);
  const snehaTable = await deliverNow(s1[0], 'Sneha Kapoor');
  for (const id of [vikramChair, snehaTable]) await backdate(id, 3);

  // Monthly rent bills for everything so far: all paid except the newest bill of a few rentals.
  for (let i = 0; i < 24 && (await generateMonthlyBills(today)) > 0; i++);
  const leaveUnpaid = new Set([riyaBed, aaravTv].map(String));
  const bills = await Payment.find({ purpose: 'monthly_rent', status: 'pending' }).sort({ dueDate: 1 }).lean();
  const latestByRental = new Map<string, string>();
  for (const b of bills) latestByRental.set(String(b.rental), String(b._id));
  for (const b of bills) {
    if (leaveUnpaid.has(String(b.rental)) && latestByRental.get(String(b.rental)) === String(b._id)) continue;
    const owner = customers.find((c) => c.actor.id === String(b.customer))!;
    await completeSimplePayment(String(b._id), 'success', owner.actor);
  }

  const returnAndInspect = async (rentalId: string, customer: (typeof customers)[number], vendorKey: string, damage?: number) => {
    const rr = await requestReturn(customer.actor, rentalId, formatDateOnly(addDays(today, 1)), 'Rental period complete');
    await decideReturn(vendors[vendorKey].user, vendors[vendorKey].id, String(rr._id), true);
    const p = await Pickup.findOne({ rental: rentalId }).lean();
    const st = staffFor(vendorKey);
    await schedulePickup(vendors[vendorKey].user, vendors[vendorKey].id, String(p!._id), st.id, formatDateOnly(addDays(today, 1)));
    await Pickup.updateOne({ _id: p!._id }, { $set: { scheduledDate: today } });
    await staffPickedUp(st, String(p!._id), [{ url: '/uploads/seed/category-chairs.svg', alt: 'Collected' }]);
    await recordInspection(st, { staffUserId: st.id }, String(p!._id), {
      checklist: [
        { item: 'Structure and frame', ok: !damage },
        { item: 'Surface and finish', ok: true },
        { item: 'All parts present', ok: true },
      ],
      conditionGrade: damage ? 'damaged' : 'good',
      damageFound: Boolean(damage),
      notes: damage ? 'Deep scratch and a cracked leg' : 'Good condition',
      photos: damage ? [{ url: '/uploads/seed/category-tables.svg', alt: 'Damage' }] : [],
      estimatedDamagePaise: damage,
    });
  };
  await returnAndInspect(vikramChair, vikram, 'urbannest');
  await returnAndInspect(snehaTable, sneha, 'urbannest', 120000);

  // History: the workflows above ran "now", so move money and sign-ups back to when they would
  // have happened (bill due month / backdated order month) so trends and reports look realistic.
  const { Commission } = await import('../modules/payments/payment.models');
  for (const c of await Commission.find({}).lean()) {
    const p = await Payment.findById(c.payment, { purpose: 1, dueDate: 1, order: 1 }).lean();
    let when: Date | undefined;
    if (p?.purpose === 'monthly_rent' && p.dueDate) when = p.dueDate;
    else if (p?.order) when = (await Order.findById(p.order, { createdAt: 1 }).lean())?.createdAt;
    if (!when) continue;
    await Commission.updateOne({ _id: c._id }, { $set: { period: formatDateOnly(when).slice(0, 7) } });
    await Payment.collection.updateOne({ _id: c.payment }, { $set: { paidAt: when, createdAt: when } });
  }
  for (const [i, c] of customers.entries()) {
    await User.collection.updateOne({ _id: new Types.ObjectId(c.actor.id) }, { $set: { createdAt: addMonths(today, -(5 - i)) } });
  }

  // Orders at earlier stages, for the vendor and admin queues.
  await placePaid(sneha, [['Double Door Refrigerator 265 L', 12]]); // awaiting vendor confirmation
  await placePaid(riya, [['Arc Floor Lamp', 6]]); // awaiting vendor confirmation
  const c1 = await placePaid(aarav, [['RO + UV Water Purifier', 12]]);
  await confirm(c1[0]); // confirmed, delivery not assigned yet
  const c2 = await placePaid(ananya, [['Six Seater Dining Set', 12]]);
  await confirm(c2[0]);
  const d2 = await Delivery.findOne({ orderItem: c2[0].itemId }).lean();
  await assignDelivery(vendors.shanti.user, vendors.shanti.id, String(d2!._id), staffFor('shanti').id); // scheduled, upcoming staff task

  // An extension request and a return request waiting for vendors.
  await requestExtension(vikram.actor, vikramSofa, 3);
  await requestReturn(aarav.actor, aaravAc, formatDateOnly(addDays(today, 10)), 'Summer is over');

  // Maintenance tickets.
  const t1 = await createTicket(ananya.actor, { rentalId: ananyaWasher, category: 'noise', description: 'The washing machine makes a loud rattling noise during the spin cycle.', photos: [] });
  await changeStatus(vendors.coolair.user, { vendorId: vendors.coolair.id }, String(t1._id), 'assigned', { assigneeUserId: staffFor('coolair').id, message: 'Imran will visit tomorrow morning.' });
  await changeStatus(staffFor('coolair'), { assigneeId: staffFor('coolair').id }, String(t1._id), 'in_progress', {});
  await createTicket(riya.actor, { rentalId: riyaBed, category: 'damage', description: 'One of the storage hinges is loose and the lid does not stay open.', photos: [] });

  // Reviews: verified ones from renters plus one unverified waiting for moderation.
  const review = async (customer: (typeof customers)[number], productName: string, rating: number, title: string, body: string, verifiedRental?: string) => {
    const p = await Product.findById(productIds[productName], { vendor: 1 }).lean();
    await Review.create({ product: p!._id, vendor: p!.vendor, customer: customer.actor.id, rental: verifiedRental, isVerified: Boolean(verifiedRental), rating, title, body, status: verifiedRental ? 'published' : 'pending' });
    await refreshRatings(p!._id);
  };
  await review(riya, 'Sheesham Wood Queen Bed with Storage', 5, 'Solid and roomy', 'Sturdy bed with lots of storage. Delivery team assembled it in 20 minutes.', riyaBed);
  await review(riya, 'Orthopedic Memory Foam Mattress (Queen)', 4, 'Comfortable', 'Firm in a good way. Arrived sealed and clean.', riyaMattress);
  await review(aarav, '1.5 Ton Inverter Split AC', 5, 'Cools fast', 'Installed the same day. Electricity bill is lower than my old AC.', aaravAc);
  await review(aarav, '43" 4K Smart LED TV', 4, 'Great picture', 'Picture quality is excellent; remote is a bit basic.', aaravTv);
  await review(ananya, 'Velvet Three Seater Sofa', 5, 'Looks premium', 'Exactly like the photos and very comfortable.', ananyaSofa);
  await review(vikram, 'Ergonomic Mesh Office Chair', 4, 'Back pain gone', 'Good lumbar support for long work days.', vikramChair);
  await review(sneha, 'Compact Two Seater Sofa', 2, 'Not what I expected', 'Haven’t rented it, but the colour looks different in person.');

  logger.info(
    `[seed] Demo data ready in ${((Date.now() - started) / 1000).toFixed(1)}s: ${CATEGORIES.length} categories, ${PRODUCTS.length} products, ${VENDORS.length} vendors, ${CUSTOMERS.length} customers, ${STAFF.length} staff, ` +
      `${await Order.countDocuments()} orders, ${await Rental.countDocuments()} rentals, ${await ReturnRequest.countDocuments()} returns`,
  );
}

/* ---------- CLI: npm run seed [-- --reset] ---------- */
if (require.main === module) {
  (async () => {
    const { connectDB, disconnectDB } = await import('../config/db');
    const { ensureBaseData } = await import('./bootstrap');
    if (env.isProd) throw new Error('Refusing to seed demo data in production');
    if (!env.MONGODB_URI) throw new Error('Set MONGODB_URI. In in-memory mode the server seeds itself at boot.');
    await connectDB();
    if (process.argv.includes('--reset')) {
      logger.warn('[seed] --reset: dropping the database');
      await mongoose.connection.dropDatabase();
      await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
    }
    await ensureBaseData();
    if (!(await User.exists({ role: 'admin' }))) {
      const { DEV_ADMIN } = await import('./dev-accounts');
      await User.create({ name: DEV_ADMIN.name, email: DEV_ADMIN.email, passwordHash: await hashPassword(DEV_ADMIN.password), role: 'admin', status: 'active', emailVerifiedAt: new Date() });
    }
    await seedDemoData();
    await disconnectDB();
  })().catch(async (err) => {
    console.error(err);
    process.exit(1);
  });
}
