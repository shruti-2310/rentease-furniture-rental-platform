# RentEase: REST API

Base URL: `/api/v1`. In the browser, use the same origin (Next.js proxies the call to the backend).

## Conventions

**Success**
```json
{ "success": true, "data": { }, "meta": { "page": 1, "limit": 20, "total": 134, "totalPages": 7 } }
```

**Error**
```json
{ "success": false, "error": { "code": "BAD_REQUEST", "message": "Validation failed", "details": { "email": ["Invalid email"] } } }
```

| HTTP | code | When |
|---|---|---|
| 400 | BAD_REQUEST | validation failed or malformed input |
| 401 | UNAUTHORIZED | not logged in, or access token expired (call `/auth/refresh`) |
| 403 | FORBIDDEN | wrong role, or the resource is not yours |
| 404 | NOT_FOUND | route or resource missing |
| 409 | CONFLICT | duplicate, or inventory no longer available |
| 422 | UNPROCESSABLE | business rule violated (for example, an extension beyond the maximum tenure) |
| 429 | (rate limiter) | too many requests |
| 500 | INTERNAL_ERROR | unexpected error (details hidden in production) |

- Money fields are integer **paise** (`depositPaise: 150000` means ₹1,500.00).
- Auth: httpOnly cookies `re_access` and `re_refresh`. No tokens appear in response bodies.
- Pagination: `?page=1&limit=20` (maximum limit 100).
- Rate limit: 600 requests per 15 minutes per IP across `/api`. `GET /health` is exempt so uptime probes are never throttled. Limits are raised only for automated tests (`NODE_ENV=test` or `E2E_TEST_HOOKS=true`).
- Responses over 1 KB are gzip-compressed when the client sends `Accept-Encoding: gzip`.

Validation errors use dotted paths for nested fields, for example `"business.address.city": ["Invalid id"]`.

## Implemented endpoints

### System
| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/health` | none | API and database status |

### Auth (`/auth`)
Rate limit: 20 requests per 15 minutes per IP on register, login and change-password.

| Method | Path | Auth | Body | Result |
|---|---|---|---|---|
| POST | `/auth/register` | none | `{ name, email, password, phone?, referralCode? }` | 201 `{ user }`, sets cookies. The role is always `customer`. |
| POST | `/auth/vendor-register` | none | `{ name, email, phone, password, business: { businessName, legalName?, gstin?, pan?, description?, contactEmail?, contactPhone?, address: { line1, line2?, city, postalCode }, serviceAreas: [cityId], businessType: "furniture" \| "appliances" \| "both", servicesOffered?: ("installation" \| "assembly" \| "repair" \| "relocation" \| "cleaning")[] } }` | 201 `{ user, vendorStatus: "pending" }`. Admins are notified. |
| POST | `/auth/login` | none | `{ email, password }` | `{ user }`, sets cookies. 401 with a generic message on bad credentials, 403 if suspended. |
| POST | `/auth/refresh` | refresh cookie | none | Rotates the refresh token. Replaying an old token revokes the whole session family. |
| POST | `/auth/logout` | none | none | Revokes the refresh token and clears cookies. |
| GET | `/auth/me` | access | none | `{ user, vendor: { id, businessName, slug, status, rejectionReason } \| null }` |
| POST | `/auth/change-password` | access | `{ currentPassword, newPassword }` | Signs out all other sessions. |

Cookies: `re_access` (JWT, 15 min, path `/`), `re_refresh` (opaque, 7 days, path `/api/v1/auth`), `re_role` (role hint for page redirects only; it grants nothing). All three are `httpOnly` and `SameSite=Lax`, and `Secure` in production.

Password rule: 8–72 characters, with at least one letter and one number. Phone: an Indian mobile number (`+91` optional).

### Profile and addresses
| Method | Path | Auth | Notes |
|---|---|---|---|
| PATCH | `/users/me` | any role | `{ name?, phone?, avatarUrl?, preferredCity?, notificationPrefs? }` |
| GET | `/addresses` | any role | Own addresses only, default first |
| POST | `/addresses` | any role | `{ label?, fullName, phone, line1, line2?, landmark?, city, area?, postalCode, isDefault? }`. The area must belong to the city. Maximum 10 addresses. The first address becomes the default. |
| PATCH | `/addresses/:id` | owner | Partial update. 404 for other users' addresses. |
| DELETE | `/addresses/:id` | owner | If the default is deleted, the newest remaining address becomes the default. |

### Service areas (public)
| Method | Path | Notes |
|---|---|---|
| GET | `/service-areas/cities` | Active cities, with their state |
| GET | `/service-areas?type=&parent=` | Browse the tree (country → state → city → area) |

### Notifications
| Method | Path | Notes |
|---|---|---|
| GET | `/notifications?page=&limit=&unread=true` | `{ items, unreadCount }` plus pagination meta |
| GET | `/notifications/unread-count` | `{ unreadCount }` |
| PATCH | `/notifications/:id/read` | Own notifications only |
| POST | `/notifications/read-all` | Marks all as read |

### Uploads
| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/uploads/images` | any role | `multipart/form-data` with `purpose` (one of `products`, `categories`, `vendors`, `avatars`, `maintenance`, `deliveries`, `pickups`, `damage`, `disputes`, `packages`) and 1–10 `images` (JPEG/PNG/WebP, max 5 MB each). The real file type is checked from magic bytes. Returns `[{ url, publicId }]`. Rate limit: 100 per 15 min. |

Every image field elsewhere in the API (`images`, `image`, `logoUrl`) only accepts URLs returned by this endpoint, so arbitrary external URLs are rejected.

### Categories
| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/categories` | none | Visible 2-level tree, with `productCount` for approved products |
| GET | `/categories/:slug` | none | Category with its parent and visible children |
| GET | `/categories/admin/all` | admin | Full tree, including hidden categories |
| POST | `/categories` | admin | `{ name, slug?, parent?, group (top level only), description?, image?, isVisible?, displayOrder? }`. Subcategories inherit the group. Maximum depth is 2. |
| PATCH | `/categories/:id` | admin | Partial update. A group change cascades to subcategories. |
| DELETE | `/categories/:id` | admin | 409 if it has subcategories or products (hide it instead) |

### Service areas (admin)
| Method | Path | Notes |
|---|---|---|
| GET | `/service-areas/admin/all` | All areas, including inactive ones |
| POST | `/service-areas` | `{ name, type, parent, postalCodes?, deliveryAvailable?, pickupAvailable?, deliveryChargePaise?, isActive? }`. The parent must be the type one level up. |
| PATCH | `/service-areas/:id` | Name, PIN codes, availability flags, delivery charge override, `isActive` |
| DELETE | `/service-areas/:id` | 409 if it has children or is used by addresses, vendors or orders |

### Vendors
| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/vendor/profile` | vendor (any status) | Own business profile |
| PATCH | `/vendor/profile` | vendor | Business fields (including `businessType` and `servicesOffered`), address, `serviceAreas` (synced to products' `cityIds`), `bankDetails { accountName, accountNumber, ifsc }`. Only the last 4 digits of the account number are stored. |
| GET | `/vendors/:slug` | none | Public partner page data (approved vendors only): name, description, rating, `businessType`, `servicesOffered`, served cities, joined date. The site shows it at `/vendors/<slug>` with the vendor's products (`GET /products?vendor=<slug>`). |
| GET | `/admin/vendors?status=&search=&city=&page=` | admin | Includes product counts |
| GET | `/admin/vendors/:id` | admin | Includes `productsByStatus` |
| POST | `/admin/vendors/:id/approve` · `/reject` · `/suspend` · `/reactivate` | admin | `{ reason }` is required for reject and suspend. Allowed transitions: pending→approved/rejected, rejected→approved, approved→suspended, suspended→approved. The vendor is notified and the change is audited. |
| PATCH | `/admin/vendors/:id/commission` | admin | `{ commissionBps: 0–5000 \| null }` (null means the platform default) |

### Products: vendor (`/vendor/products`)
Pending vendors can create and edit drafts. Submitting requires an approved vendor.

| Method | Path | Notes |
|---|---|---|
| GET | `/vendor/products?status=&search=&page=` | Includes `planCount`, `unitCount`, `availableUnits` |
| POST | `/vendor/products` | Required: `name`, `description` (20+ chars), `category`, `depositPaise`. Optional: `subcategory` (must belong to the category), `brand`, `condition`, `images[]`, `specifications[{key,value}]`, `deliveryChargePaise`, `installationAvailable`, `installationChargePaise`, `min/maxTenureMonths`, `extensionPolicy`, `earlyReturnPolicy`, `tags`. New products start as `draft`. |
| GET | `/vendor/products/:id` | Includes all plans |
| PATCH | `/vendor/products/:id` | Partial update. Changing **content** (name, description, images, category, subcategory, brand, specifications, condition) on an **approved** product moves it back to `pending_approval` and returns `resubmittedForReview: true`. Price and policy edits stay live. |
| PUT | `/vendor/products/:id/plans` | `{ plans: [{ tenureMonths: 3\|6\|9\|12\|18\|24, monthlyRentPaise, isActive? }] }`. Each plan must be within the product's tenure range, at least one must be active, and tenures must be unique. Tenures left out are deactivated. Each plan's `discountBps` is calculated against the shortest tenure. |
| POST | `/vendor/products/:id/submit` | draft/rejected → `pending_approval`. 422 with `details.issues` if there are no photos or no active plan. |
| POST | `/vendor/products/:id/archive` · `/restore` | Archive hides the product; restore returns it to draft |
| DELETE | `/vendor/products/:id` | Only draft or rejected products, with no orders and no inventory units |

Other vendors' products return 404.

### Products: admin (`/admin/products`)
| Method | Path | Notes |
|---|---|---|
| GET | `/admin/products?status=&vendor=&category=&search=&page=` | |
| GET | `/admin/products/:id` | Includes plans and `unitsByStatus` |
| POST | `/admin/products/:id/approve` · `/reject` · `/suspend` · `/reinstate` | `{ reason }` is required for reject and suspend. Approval needs an approved vendor and a complete listing. The vendor is notified and the change is audited. |

### Products: public (`/products`)
Only `approved` products from `approved` vendors are visible.

`GET /products` query parameters:

| Param | Meaning |
|---|---|
| `q` | full-text search (name, brand, tags, description) |
| `category` / `subcategory` | category slug (a subcategory slug also works for `category`) |
| `group` | `furniture` \| `appliances` \| `essentials` |
| `city` | city id (vendor coverage) |
| `minPrice`, `maxPrice` | cheapest monthly rent, in paise |
| `brand` | comma list, case-insensitive |
| `condition` | comma list of `new,like_new,good,fair` |
| `tenure` | has an active plan for this many months |
| `availability` | `in_stock` \| `all` (default) |
| `vendor` | vendor slug |
| `sort` | `relevance` (default; text score when `q` is set, otherwise popularity) \| `price_asc` \| `price_desc` \| `popular` \| `rating` \| `newest` |
| `page`, `limit` | limit max 48, default 24 |

Response: `data: { items: ProductCard[], facets: { brands: [{name, count}], priceRange: {min, max} \| null } }`, plus `meta`. A card includes the first 2 images, `minMonthlyPaise`, `depositPaise`, `tenures`, rating, `vendor {businessName, slug}`, category, `availableUnits` and `availability`.

| Method | Path | Notes |
|---|---|---|
| GET | `/products/:slug` | Detail: plans (with `totalRentPaise`), vendor, category, cities, specs, policies, availability. Views are counted. For signed-in customers it also records browsing history for recommendations. |
| GET | `/products/:slug/similar` | Up to 8 products: same subcategory within ±40% price first, then the same category |

Availability is currently "has at least one available unit". Date-level availability (reservations and the calendar) arrives in Phase 3.

### Pricing rules (server-side only)
Clients never send prices. Every amount is recalculated on the server, at cart view, preview and order time.

For each line (quantity q, monthly rent m, tenure t):

| Item | Formula |
|---|---|
| First-month rent | m × q |
| Contract value | m × t × q |
| Refundable deposit | product deposit × q. Never taxed or discounted, and shown separately. |
| Delivery | (area override ?? city override ?? product charge) × q |
| Installation | product charge × q, if requested and offered |
| Coupon discount | first-month rent only, capped at that rent, allocated across eligible lines by rent |
| GST | `taxBps` (default 18%) × (rent − discount + delivery + installation) |
| **Payable now** | rent − discount + delivery + installation + GST + deposit |

Later months are billed as monthly rent plus GST (`monthlyRecurringPaise`, billing arrives in Phase 4).
**Commission** = vendor (or platform default) `commissionBps` × (rent − discount). Delivery and installation go to the vendor; deposits are held by the platform.

### Price calculator and availability (public)
| Method | Path | Notes |
|---|---|---|
| POST | `/pricing/quote` | `{ productId, tenureMonths?, quantity?, installation?, cityId?, areaId? }`. Without `tenureMonths`, every plan is priced (plan comparison). Each result has `monthlyRentPaise`, `totalRentPaise`, `depositPaise`, `deliveryPaise`, `installationPaise`, `taxPaise`, `payableNowPaise`, `monthlyRecurringPaise`, `estimatedTotalPaise`. |
| GET | `/products/:slug/availability?tenure=&start=&quantity=` | `{ freeUnits, available, start, end, earliestStart }` |
| GET | `/products/:slug/calendar?from=&days=` | Per day: `{ date, available, total, status: available\|reserved\|maintenance\|unavailable }` (counts only) |

Availability rule: a unit is free for `[start, end)` when no active reservation (rental, unexpired checkout hold, maintenance, block) overlaps that period widened by `turnaroundDays` (default 2) on each side. Damaged, retired, under-inspection and open-ended maintenance units are never bookable.

### Delivery slots
| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/time-slots?city=&date=` | none | `{ date, earliest, latest, slots: [{ _id, label, capacity, remaining, available }] }`. The booking window is from today + `minLeadDays` (1) to today + `maxAdvanceDays` (30), in IST. Default slots run Monday–Saturday. |
| GET/POST/PATCH | `/admin/time-slots` | admin | Per-city windows and capacity |

### Inventory (vendor, `/vendor/inventory`)
| Method | Path | Notes |
|---|---|---|
| POST | `/vendor/inventory` | `{ product, condition?, serialNumbers[] }` or `{ product, count, prefix }`, which generates `PREFIX-0001…` |
| GET | `/vendor/inventory?product=&status=&search=` | Units with their next 3 bookings |
| GET | `/vendor/inventory/summary?product=` | `{ total, available, reserved, rented, inspection, maintenance, damaged, unavailable }` |
| PATCH | `/vendor/inventory/:id` | `{ status: available\|maintenance\|damaged\|retired, notes?, condition? }`. Rented or in-inspection units follow the return workflow instead. A unit with upcoming bookings cannot be retired. |
| POST | `/vendor/inventory/:id/blocks` | `{ start, end, kind: maintenance\|blocked, note? }`. Blocks the period (409 if booked). |
| DELETE | `/vendor/inventory/:id/blocks/:blockId` | Removes a block |
| DELETE | `/vendor/inventory/:id` | Only units that were never booked |
| GET | `/vendor/inventory/calendar/:productId?from=&days=` | Day-level counts |

### Coupons
| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/coupons` | customer | Personal coupons (referral) plus active public promos |
| GET/POST/PATCH | `/admin/coupons` | admin | Platform-wide or vendor-specific. `{ code, type: fixed\|percent, valuePaise\|valueBps, maxDiscountPaise?, minOrderPaise?, usageLimit?, perUserLimit?, validFrom, validTo, allowedUsers? }` |
| GET/POST/PATCH | `/vendor/coupons` | vendor | Limited to the vendor's own items |
| GET | `/admin/coupons/:id/redemptions` · `/vendor/coupons/:id/redemptions` | | Usage history |

Referrals: signing up with a referral code creates a one-time welcome coupon (`WELCOME-…`, ₹500 by default). The referrer gets a `THANKS-…` coupon when the referee's first order is paid.

### Cart (customer, `/cart`)
`GET /cart` returns `{ lines: PricedLine[], totals, coupon, hasErrors, city, couponCode, availabilityFrom, itemCount }`. Each line has `errors[]` (blocking) and `warnings[]`.

| Method | Path | Body |
|---|---|---|
| POST | `/cart/items` | `{ productId, tenureMonths, quantity?, installation? }` (merges with an existing line for the same product and tenure) |
| PATCH | `/cart/items/:itemId` | `{ tenureMonths?, quantity?, installation? }` |
| DELETE | `/cart/items/:itemId` | |
| PUT | `/cart/city` | `{ cityId }` |
| POST · DELETE | `/cart/coupon` | `{ code }`. 422 with the reason if the coupon doesn't apply. |
| DELETE | `/cart` | Empties the cart |

### Checkout and orders (customer)
| Method | Path | Notes |
|---|---|---|
| POST | `/checkout/preview` | `{ addressId, deliveryDate: YYYY-MM-DD, slotId }`. Re-prices with the address's city and area and checks stock for those exact dates. Returns `{ quote, delivery, canPlaceOrder, payment: { gateway, isSimulated } }`. Writes nothing. |
| POST | `/orders` | Same body plus `acceptTerms: true`, `notes?`. In one transaction: books a slot place, holds one unit per quantity (15 min), creates the order, items, coupon redemption and a pending payment, and empties the cart. Returns `{ order, payment, nextAction, holdExpiresAt }`. 409 when stock or the slot ran out. |
| GET | `/orders?status=&page=` · `/orders/:id` | Detail includes items (with rental), payments and refunds |
| POST | `/orders/:id/pay` | New payment attempt for an unpaid order |
| GET | `/orders/:id/cancellation` | `{ allowed, feePaise, refundPaise, reason }` |
| POST | `/orders/:id/cancel` | `{ reason }`. Free until `cancellationPolicy.freeBeforeHours` (24h) before the delivery slot, then a fee of `feeBps` (10%) × first-month rent. Releases units and the slot, cancels rentals and refunds the rest. Not possible once delivery is scheduled. |

Order statuses: `pending_payment` → `placed` → `partially_confirmed`/`confirmed` → (Phase 4) `scheduled` → `delivered` → `completed`, or `cancelled`. Unpaid orders are auto-cancelled about 20 minutes after creation (job), which releases holds, coupon use and the slot place.

### Payments
| Method | Path | Notes |
|---|---|---|
| GET | `/payments` | Own payment history |
| POST | `/payments/:id/mock/confirm` | **Mock gateway only** (`PAYMENT_DRIVER=mock`). `{ outcome: success\|failure, failureReason? }`. Responses include `simulated: true`, and payments are stored with `isSimulated: true`. On success, holds become rental reservations, a `Rental` (status `pending`) is created per unit, and commission, referral reward and notifications follow. |

Payment statuses: `pending`, `processing`, `successful`, `failed`, `refunded`, `partially_refunded`.

### Vendor bookings (`/vendor/bookings`)
| Method | Path | Notes |
|---|---|---|
| GET | `/vendor/bookings?status=` | Paid order items for this vendor, with customer name and phone, delivery date, slot and area |
| GET | `/vendor/bookings/:id` | |
| POST | `/vendor/bookings/:id/confirm` | pending → confirmed (rental confirmed) |
| POST | `/vendor/bookings/:id/reject` | `{ reason }`. Releases the unit, cancels the rental and refunds that item in full (deposit included). |

### Admin orders (`/admin/orders`)
`GET /admin/orders?status=&search=<order no>&customer=&vendor=&city=`, `GET /admin/orders/:id`, `POST /admin/orders/:id/cancel { reason }`.

## Rental lifecycle (Phase 4)

### Lifecycle at a glance
```
paid order ─► rental pending ─(vendor confirms booking)─► confirmed + Delivery task (unassigned)
  ─(vendor assigns staff)─► scheduled ─(staff: accepted → on_the_way → arrived → delivered*)─► ACTIVE
ACTIVE ─(customer)─► extension_requested ─(vendor approve/reject)─► ACTIVE (end date moved on approval)
ACTIVE ─(customer)─► return_requested ─(vendor confirm → Pickup)─(vendor schedules staff)─► pickup_scheduled
  ─(staff: picked up*)─► inspection_pending ─(inspection: clean)─► deposit settled ─► COMPLETED
                                           └(damage)─► claim ─(admin decision + customer consent,
                                                          or dispute → admin resolution)─► settled ─► COMPLETED
* proof photos required; delivery also needs the receiver's name
```
Every transition writes a `RentalEvent` (timeline) and an `AuditLog` record in the same transaction.

**Activation:** the rental starts on the actual delivery date. If that is later than planned, the end date moves too (the reservation is re-checked). The unit becomes `rented`, and the order becomes `scheduled` and then `delivered`.

**Deposit settlement** at the end deducts, in order:
- early-return fee: `earlyReturnPolicy.feeBps` × monthly rent
- late fee: (days after the end date − `lateFee.graceDays`) × `lateFee.perDayBps` × monthly rent
- authorised damage
- unpaid rent bills that were due before the return

The rest is refunded (simulated with the mock gateway). If deductions exceed the deposit, a `damage` payment is created for the balance. Afterwards the unit becomes `available` (grade excellent or good), `maintenance` (fair) or stays `damaged`. The reservation completes, and so does the order once all its rentals are closed.

**Damage rule:** an admin decision alone never deducts money. A deduction happens only after the customer **accepts** the reviewed amount, or after an admin **resolves a dispute** with a decided amount. The claim records which path authorised it (`deductionAuthorizedBy`).

### Customer
| Method | Path | Notes |
|---|---|---|
| GET | `/rentals?status=` · `/rentals/:id` | Detail: product, vendor, unit, `timeline`, extensions, returns, delivery (staff, proof, receiver), pickup, damage claims, disputes, payments, refunds |
| GET | `/rentals/:id/extension-quote?months=` | Checks the policy (`extensionPolicy.maxExtensionMonths`) and that the unit is free after the end date. Rate: the plan for the new total tenure (or the closest shorter one). |
| POST · DELETE | `/rentals/:id/extensions` | `{ months }`. One pending request at a time (409). DELETE cancels it. |
| GET | `/rentals/:id/return-quote?date=` | `{ type: end_of_term\|early, earlyReturnFeePaise, errors[] }`. It is "early" when pickup is more than 7 days before the end date. Rules: `allowed`, `minMonthsBeforeReturn`, `noticeDays`. |
| POST · DELETE | `/rentals/:id/returns` | `{ preferredPickupDate, reason? }`. DELETE cancels until pickup is scheduled. |
| POST | `/damage-claims/:id/accept` | Consent to the reviewed amount, which settles the deposit |
| POST | `/damage-claims/:id/dispute` | `{ subject, description, evidence[] }` opens a dispute (rental → `disputed`) |

### Vendor
| Method | Path | Notes |
|---|---|---|
| GET/POST/PATCH | `/vendor/staff` | Create and manage the vendor's delivery team (`{ name, email, phone, password, vehicleNumber?, serviceAreas? }`). Deactivating a staff member blocks their login. |
| GET | `/vendor/rentals?status=&search=` · `/vendor/rentals/:id` | |
| GET | `/vendor/deliveries?status=\|unassigned&date=` | |
| POST | `/vendor/deliveries/:id/assign` | `{ staffUserId }`: own staff or platform staff only |
| POST | `/vendor/deliveries/:id/reschedule` | `{ date, slotId }`. Moves the slot place too. |
| GET · POST | `/vendor/extensions` · `/:id/approve` · `/:id/reject {reason}` | Approval re-checks availability at decision time |
| GET · POST | `/vendor/returns` · `/:id/confirm` · `/:id/reject {reason}` | Confirm creates the Pickup task |
| GET · POST | `/vendor/pickups` · `/:id/schedule { staffUserId, date?, slotLabel? }` | |
| POST | `/vendor/pickups/:id/inspection` | Same body as the staff inspection (below) |
| GET | `/vendor/damage-claims?status=` | |
| GET | `/vendor/settlements` · `/vendor/revenue?period=YYYY-MM` | `{ grossPaise, commissionPaise, netPaise, settledPaise, pendingPaise }` |

### Delivery staff (`/delivery`)
Staff see only tasks assigned to them, with the recipient's name, phone and address, the slot and the item. Prices and payments are never included.

| Method | Path | Notes |
|---|---|---|
| GET | `/delivery/tasks?scope=today\|upcoming\|all&open=true` | `{ deliveries, pickups, counts }` |
| GET | `/delivery/deliveries/:id` · `/delivery/pickups/:id` | |
| POST | `/delivery/deliveries/:id/status` | `{ status, note?, failureReason?, photos?, customerName? }`. Order: assigned → accepted → on_the_way → arrived → delivered → completed, and any step can go to `failed` (reason required). `delivered` needs a photo and the receiver's name, and only on or after the scheduled date. |
| POST | `/delivery/pickups/:id/picked-up` | `{ photos[≥1], note? }`. Unit → `inspection`. |
| POST | `/delivery/pickups/:id/inspection` | `{ checklist[{item, ok, note?}], conditionGrade: excellent\|good\|fair\|damaged, damageFound, notes?, photos[], estimatedDamagePaise? }`. Damage needs photos and an estimate; grade `damaged` ⇔ `damageFound`. |

### Admin
| Method | Path | Notes |
|---|---|---|
| GET | `/admin/rentals?status=&vendor=&customer=&city=&search=` · `/admin/rentals/:id` | |
| POST | `/admin/extensions/:id/approve` · `/reject` | Override |
| GET | `/admin/damage-claims` · `/:id` | Detail includes the inspection photos and the full rental record |
| POST | `/admin/damage-claims/:id/decide` | `{ approvedPaise (≤ claimed), note }`. 0 rejects the claim and settles the deposit. Otherwise the customer must accept or dispute. |
| GET | `/admin/disputes` · `/:id` | |
| POST | `/admin/disputes/:id/resolve` | `{ resolution, decidedPaise }` (required for damage disputes). Authorises the deduction and settles. |
| GET/POST/PATCH | `/admin/staff` | Platform delivery staff (usable by every vendor) |
| GET | `/admin/deliveries?status=&date=` · `/admin/pickups?status=` | Monitoring |
| GET | `/admin/settlements?period=&vendor=&status=` | |
| POST | `/admin/settlements/generate` | `{ period: YYYY-MM }` builds each vendor's settlement: Σ(rent − commission + delivery + installation) from commission records, plus fees and damage kept from deposits, plus damage balances paid. Pending settlements are rebuilt from scratch on re-run; paid ones never change. |
| POST | `/admin/settlements/:id/mark-paid` | `{ reference }` (payout reference, e.g. NEFT) |

### Monthly billing and reminders (jobs)
- **Rent bills** (hourly job): month N+1 is billed 3 days before it starts, as `monthly_rent` = rent + GST, with a `payment_reminder` notification. Months added by an extension use the extension rate. The job is idempotent. Customers pay through `/payments/:id/mock/confirm` (mock), and commission is recorded on the rent part.
- **Expiry reminder** (hourly job): one notification 7 days before a rental ends.

## Engagement and support (Phase 5)

### Maintenance tickets (Workflow 5)
Workflow: `open → assigned → in_progress ⇄ waiting_for_customer → resolved → closed`, plus `open/assigned → rejected`. Every change notifies the customer, writes to the rental timeline and is audited. Resolved tickets with no customer response close automatically after 7 days (job).

| Method | Path | Who | Notes |
|---|---|---|---|
| POST | `/maintenance` | customer | `{ rentalId, category: not_working\|damage\|noise\|installation\|cleaning\|other, description (10+), photos[≤6], preferredDate? }`. Only for rentals currently with the customer; max 3 open tickets per rental. |
| GET | `/maintenance?status=&rental=` · `/maintenance/:id` | customer | Own tickets with the message thread |
| POST | `/maintenance/:id/responses` | customer | `{ message }`. A reply to `waiting_for_customer` moves the ticket back to `in_progress`. |
| POST | `/maintenance/:id/close` | customer | `{ satisfied, message? }` on a resolved ticket: closes it, or reopens it as `in_progress` |
| GET · POST | `/vendor/maintenance` · `/:id` · `/:id/status` · `/:id/responses` | vendor | Status body: `{ status, message?, resolution?, assigneeUserId? }`. `assigned` needs a technician (own or platform staff); `rejected` and `waiting_for_customer` need a message; `resolved` needs a resolution. |
| same | `/delivery/maintenance…` | technician (delivery staff) | Assigned tickets only, with the visit address. Cannot assign, reject or close. |
| same | `/admin/maintenance…` | admin | All tickets |

### Password reset
| Method | Path | Notes |
|---|---|---|
| POST | `/auth/forgot-password` | `{ email }`. Always returns the same response. If the account exists, emails a link `APP_URL/reset-password?token=…` (valid 30 min, single use, stored hashed; older links are invalidated). |
| POST | `/auth/reset-password` | `{ token, password }`. Sets the password and signs out every session. |

### Email verification
| Method | Path | Notes |
|---|---|---|
| POST | `/auth/verify-email` | `{ token }` from the link `APP_URL/verify-email?token=…` that is emailed at signup. No sign-in needed. Sets `emailVerified: true` on `/auth/me`. Single use, valid 24 h. 400 if invalid, used or expired |
| POST | `/auth/resend-verification` | Signed in. Emails a fresh link and invalidates older ones. 422 if already verified. Same rate limit as sign-in |

### Reviews
| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/reviews/product/:slug?sort=newest\|highest\|lowest&verified=true&page=` | public | `{ items, summary: { average, count, breakdown{5..1} } }`. Reviewer is shown as first name + initial. |
| GET | `/reviews/eligibility/:productId` | customer | `{ canReview, verified, existingReviewId }` |
| POST | `/reviews` | customer | `{ productId, rating 1–5, title?, body? }`. One per product. **Verified** (the customer has or had a rental of it) → published right away with the badge. Unverified → `pending` moderation. |
| PATCH · DELETE | `/reviews/:id` | owner | Editing an unverified review sends it back to moderation |
| GET | `/reviews/mine` | customer | |
| GET | `/vendor/reviews` | vendor | Published reviews of own products |
| GET · POST | `/admin/reviews?status=` · `/:id/publish` · `/:id/hide { note? }` | admin | Product and vendor ratings are recalculated on every change |

### Wishlist and recommendations
| Method | Path | Notes |
|---|---|---|
| GET | `/wishlist` · `/wishlist/ids` | Saved products (unavailable ones are flagged) and an id list for heart icons |
| POST · DELETE | `/wishlist` `{ productId }` · `/wishlist/:productId` | Idempotent |
| GET | `/recommendations?limit=&city=` | Rule-based. For customers, products in the categories and subcategories of wishlisted (+3/+2) and recently viewed (+2/+1) items, plus popularity and rating, excluding wishlisted or currently rented items (`basis: personal`). Otherwise the most popular products (`basis: popular`). |

### Room and move-in packages
| Method | Path | Notes |
|---|---|---|
| GET | `/packages?kind=room\|move_in&audience=student\|professional\|family\|relocation&city=` | Active packages whose items are all available, with `fromMonthlyPaise` and `tenures` |
| GET | `/packages/:slug?city=` | Items plus `options[{ tenureMonths, listMonthlyPaise, monthlyRentPaise, bundleSavingsPaise, depositPaise, payableNowPaise }]` (only tenures every item offers) |
| POST | `/packages/:id/add-to-cart` | `{ tenureMonths }` (customer). Adds every item at that tenure and replaces earlier lines of the same package. |
| GET/POST/PATCH | `/admin/packages` | `{ name, kind, audience?, description?, images?, items[{product, quantity}] (2–15), bundleDiscountBps (≤ 50%), isActive?, displayOrder? }` |

**Bundle discount:** `bundleDiscountBps` × monthly rent of each item, applied only while **all** package items are in the cart at the same tenure. Removing one removes the discount and shows a warning on the line. The discounted rent is stored as `effectiveMonthlyRentPaise` on the order item and becomes the rental's monthly rent.

### Site content and announcements
| Method | Path | Notes |
|---|---|---|
| GET | `/content/cms/:kind` | `faq` \| `testimonial` \| `banner` \| `page`. Published blocks, ordered. |
| GET | `/content/announcements` | Active announcements for "all" plus the viewer's role |
| GET/POST/PATCH/DELETE | `/admin/content/cms` | `{ kind, key, title?, body?, meta?, displayOrder?, isPublished? }` |
| GET/POST/PATCH | `/admin/content/announcements` | `{ title, body, audience, startsAt?, endsAt?, isActive?, notifyUsers? }`. `notifyUsers` also sends an in-app notification to everyone in the audience. |

## Dashboards, reports and admin tools (Phase 6)

### Dashboards
| Method | Path | Role | Returns |
|---|---|---|---|
| GET | `/customer/dashboard` | customer | `kpis` (activeRentals, endingSoon, upcomingDeliveries, pendingPayments, pendingPaymentsPaise, openTickets, unreadNotifications), `nextBill`, `recentOrders`, `rentals` |
| GET | `/vendor/dashboard` | vendor | `kpis` (products, units, active rentals, pending bookings, monthly net/gross revenue, pending payments, open tickets, return/extension requests, unassigned deliveries, plus the retention and repair-time fields below), `charts` (revenue, rentalOrders, utilization, popularProducts), `upcomingDeliveries` |
| GET | `/delivery/dashboard` | delivery | `kpis` (today and upcoming deliveries/pickups, completed this month, failed deliveries, open maintenance) |
| GET | `/admin/dashboard` | admin | `kpis` (totals, MRR, gross and commission this month, pending payments, approvals, tickets, returns, plus the retention and repair-time fields below), `charts` (revenue, rentalGrowth, customerGrowth, ordersByCategory, vendorPerformance, utilization, cityDistribution), `recentOrders`, `recentRegistrations`, `pendingApprovals`, `alerts` |

Retention and repair-time KPIs (admin: whole platform; vendor: own customers and tickets):

- `rentingCustomers`: customers with at least one rental that was not cancelled.
- `retainedCustomers`: those who came back, meaning more than one order or an approved extension.
- `retentionPct`: retained ÷ renting × 100 (0 when nobody has rented yet).
- `resolvedTickets90d`: maintenance tickets resolved in the last 90 days.
- `avgResolutionHours`: average hours from ticket creation to resolution for those tickets (one decimal), or `null` when none were resolved.

Monthly series are zero-filled. Money is in paise.

### Reports
| Method | Path | Notes |
|---|---|---|
| GET | `/admin/reports/:type` | `type`: revenue, rentals, orders, customers, vendors, inventory, maintenance, returns, damage-claims, cities, payments. Query: `from`, `to` (range up to 3 years), `format=csv` |
| GET | `/vendor/reports/:type` | Vendor-scoped subset of the same types, own data only |

CSV is UTF-8 with a BOM and rupee columns with 2 decimals. Cells that a spreadsheet could read as a formula are escaped.

### Admin tools
| Method | Path | Notes |
|---|---|---|
| GET | `/admin/customers`, `/admin/customers/:id` | List with search; detail |
| POST | `/admin/users/:id/suspend` | `{ reason }` required. Revokes all sessions. Not allowed on your own account or on admins |
| POST | `/admin/users/:id/activate` | |
| GET | `/admin/audit-logs` | Paginated, filterable |
| GET/PATCH | `/admin/settings` | Nested partial update |
| GET | `/admin/payments`, `/admin/refunds`, `/admin/commissions`, `/admin/inventory` | Paginated lists; commissions include totals |

### Public
| Method | Path | Notes |
|---|---|---|
| GET | `/content/support` | `{ supportEmail, supportPhone }` |

## Test-only hooks (never in production)

When the API is started with `E2E_TEST_HOOKS=true`, it mounts `/__e2e__` for the Playwright suite. The hooks move delivery, pickup and rental dates so time-bound rules can be tested without waiting. Otherwise the routes do not exist (404), and the API refuses to start in production with the flag set. See [TESTING.md](TESTING.md#test-only-api-hooks).
