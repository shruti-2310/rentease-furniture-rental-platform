# RentEase: Database Design (MongoDB / Mongoose)

Conventions:
- Every collection has `createdAt` and `updatedAt` timestamps.
- Money is integer paise (`*Paise`). Rates are basis points (`*Bps`, 100 = 1%).
- References are `ObjectId` refs. Unbounded histories, such as payments, status logs and notifications, live in their own collections and are never embedded in parent documents.
- Status fields are string enums. Status changes that matter also write an `AuditLog` entry.

Legend: **U** = unique index, **I** = index, **TTL** = expiring index.

## Identity

### User
| Field | Type | Notes |
|---|---|---|
| name | string | required |
| email | string | **U**, lowercase |
| phone | string | **U** (sparse) |
| passwordHash | string | bcrypt, `select: false` |
| role | enum | `customer` · `vendor` · `delivery` · `admin` (**I**) |
| status | enum | `active` · `suspended` · `pending` |
| avatarUrl | string | |
| emailVerifiedAt | Date | set from the emailed link; seeded and admin-created accounts start verified |
| referralCode | string | **U** (sparse) |
| referredBy | ref User | |
| preferredCity | ref ServiceArea | |
| lastLoginAt | Date | |

### Session (refresh tokens)
`user` (**I**), `tokenHash` (**U**), `family` (**I**), `expiresAt` (**TTL**), `revokedAt`, `replacedBy`, `userAgent`, `ip`

### PasswordReset and EmailVerification (one-time links)
Same shape for both: `user` (**I**), `tokenHash` (**U**, SHA-256 of the emailed token; the token itself is never stored), `expiresAt` (**TTL**: 30 minutes for resets, 24 hours for verification), `usedAt`. Asking for a new link invalidates older unused ones.

### Vendor
`user` (**U**), `businessName`, `slug` (**U**), `legalName`, `gstin`, `pan`, `contactEmail`, `contactPhone`, `address{...}`, `serviceAreas[ref ServiceArea]` (**I**), `status` enum `pending|approved|rejected|suspended` (**I**), `rejectionReason`, `commissionBps` (overrides the platform default), `bankDetails{accountName, accountNumberLast4, ifsc}` (the full number is never stored in plain text), `businessType` enum `furniture|appliances|both` (null for vendors created before it existed), `servicesOffered[]` enum `installation|assembly|repair|relocation|cleaning`, `ratingAvg`, `ratingCount`, `approvedAt`, `approvedBy`

### DeliveryStaff
`user` (**U**), `vendor` (ref, optional: null means platform staff), `serviceAreas[]`, `vehicleNumber`, `status` `available|busy|off_duty|inactive`

### Address
`user` (**I**), `label`, `fullName`, `phone`, `line1`, `line2`, `landmark`, `area` (ref ServiceArea), `city` (ref ServiceArea), `postalCode`, `isDefault`

## Catalog

### Category
`name`, `slug` (**U**), `parent` (ref Category, null for top-level, **I**), `group` enum `furniture|appliances|essentials`, `imageUrl`, `description`, `isVisible`, `displayOrder`

### Product
| Field | Type | Notes |
|---|---|---|
| vendor | ref Vendor | **I** |
| category / subcategory | ref Category | **I** |
| name, slug | string | slug **U** |
| description | string | |
| brand | string | **I** |
| condition | enum | `new` · `like_new` · `good` · `fair` |
| images | [{url, publicId, alt}] | max 10 |
| specifications | [{key, value}] | |
| depositPaise | int | refundable |
| deliveryChargePaise | int | |
| installationAvailable / installationChargePaise | bool / int | |
| minTenureMonths / maxTenureMonths | int | |
| extensionPolicy | {allowed, maxExtensionMonths} | |
| earlyReturnPolicy | {allowed, minMonthsBeforeReturn, feeBps, noticeDays} | |
| status | enum | `draft` · `pending_approval` · `approved` · `rejected` · `suspended` · `archived` (**I**) |
| rejectionReason | string | |
| cityIds | [ref ServiceArea] | **I** (denormalised from vendor coverage, for filtering) |
| minMonthlyPaise | int | **I**: cheapest active plan, for sort/filter (kept up to date by the plan service) |
| tenures | [int] | **I**: tenures with an active plan (the "rental duration" filter) |
| ratingAvg, ratingCount, rentalCount, viewCount | numbers | popularity sort |

Text index on `name`, `brand`, `description`. Compound index `{status, category, minMonthlyPaise}`.

### RentalPlan
`product` (**I**), `tenureMonths` enum 3/6/9/12/18/24, `monthlyRentPaise`, `discountBps` (display only; the rent itself is authoritative), `isActive`. **U** `{product, tenureMonths}`

### InventoryUnit
`product` (**I**), `vendor` (**I**), `serialNumber` (**U** per vendor), `condition`, `status` enum `available|reserved|rented|inspection|maintenance|damaged|retired` (**I**), `lockVersion` (int, bumped inside booking transactions), `notes`

### Reservation (unit calendar)
`unit` (**I**), `product` (**I**), `kind` enum `hold|rental|maintenance|blocked`, `start`, `end` (half-open), `status` `active|released|completed`, `orderItem`, `rental`, `maintenanceTicket`, `expiresAt` (for holds). Index `{unit, status, start, end}`.

## Commerce

### Cart
`user` (**U**), `items[{product, plan(tenureMonths), quantity, startDate, package?}]` (bounded: max 30), `couponCode`, `city`

### Wishlist
`user` + `product`, **U** `{user, product}`

### Order
`orderNumber` (**U**, e.g. `RE-2611-000123`), `customer` (**I**), `address` (snapshot), `city` (**I**), `deliverySlot` (ref TimeSlot) + `deliveryDate`, `status` enum `pending_payment|placed|confirmed|partially_confirmed|scheduled|delivered|cancelled` (**I**), `pricing{rentPaise, depositPaise, deliveryPaise, installationPaise, discountPaise, taxPaise, payableNowPaise, contractValuePaise}`, `coupon{code, discountPaise}`, `termsAcceptedAt`, `paymentStatus`, `cancellationReason`

### OrderItem
`order` (**I**), `vendor` (**I**), `product`, `unit` (assigned InventoryUnit), `reservation`, `productSnapshot{name, image, brand}`, `tenureMonths`, `monthlyRentPaise`, `depositPaise`, `deliveryPaise`, `installation`, `commissionBps` (snapshot), `status` enum `pending|confirmed|rejected|cancelled|delivered`, `rejectionReason`, `startDate`, `endDate`

### Rental
`rentalNumber` (**U**), `orderItem` (**U**), `customer` (**I**), `vendor` (**I**), `product`, `unit`, `status` enum `pending|confirmed|scheduled|active|extension_requested|return_requested|pickup_scheduled|inspection_pending|completed|cancelled|disputed` (**I**), `startDate`, `endDate` (**I**, for expiry jobs), `monthlyRentPaise`, `depositPaise`, `depositStatus` `held|partially_refunded|refunded|forfeited`, `agreement{terms, acceptedAt, version}`, `activatedAt`, `completedAt`

### RentalEvent (timeline)
`rental` (**I**), `type`, `fromStatus`, `toStatus`, `actor` (ref User), `note`, `meta`

### RentalExtension
`rental` (**I**), `requestedMonths`, `newEndDate`, `monthlyRentPaise`, `additionalRentPaise`, `status` `pending|approved|rejected|cancelled`, `decidedBy`, `decisionNote`

### ReturnRequest
`rental` (**U** while open), `type` `end_of_term|early`, `preferredPickupDate`, `earlyReturnFeePaise`, `status` `requested|confirmed|rejected|pickup_scheduled|completed|cancelled`, `reason`

## Money

### Payment
`paymentNumber` (**U**), `customer` (**I**), `order` / `rental` (**I**), `purpose` `order|monthly_rent|extension|late_fee|damage|early_return`, `amountPaise`, `gateway` (`mock`, …), `isSimulated` (bool, true for mock), `gatewayRef`, `status` `pending|processing|successful|failed|refunded|partially_refunded` (**I**), `failureReason`, `dueDate` (for monthly rent)

### Refund
`payment` (**I**), `rental`, `kind` `deposit|cancellation|other`, `amountPaise`, `deductions[{reason, amountPaise, damageClaim}]`, `status` `pending|processed|failed`, `processedBy`

### Commission
`orderItem` (**U**), `vendor` (**I**), `grossPaise`, `commissionBps`, `commissionPaise`, `netVendorPaise`, `period` (YYYY-MM, **I**), `settlement` (ref)

### VendorSettlement
`vendor` (**I**), `period`, `grossPaise`, `commissionPaise`, `refundsPaise`, `netPayablePaise`, `status` `pending|processing|paid|on_hold`, `paidAt`, `reference`

## Operations

### TimeSlot
`city` (**I**), `label` (e.g. "10:00–13:00"), `startMinutes`, `endMinutes`, `capacity`, `daysOfWeek[]`, `isActive`. Slot usage is counted from Delivery documents per date.

### Delivery
`orderItem` (**I**), `rental`, `vendor` (**I**), `staff` (**I**), `scheduledDate` (**I**), `slot`, `address` snapshot, `status` `assigned|accepted|on_the_way|arrived|delivered|failed|rescheduled|completed`, `proofPhotos[]`, `customerConfirmation{name, at, otpVerified}`, `failureReason`

### Pickup
`rental` (**I**), `returnRequest`, `vendor`, `staff` (**I**), `scheduledDate`, `status` `pending|assigned|scheduled|picked_up|inspection_pending|completed`, `proofPhotos[]`, `inspection{checklist[{item, ok, note}], conditionGrade, damageFound, photos[], inspectedBy, at}`

### MaintenanceTicket
`ticketNumber` (**U**), `rental` (**I**), `customer` (**I**), `vendor` (**I**), `product`, `unit`, `category` `not_working|damage|noise|installation|other`, `description`, `photos[]`, `preferredDate`, `assignee` (ref User), `status` `open|assigned|in_progress|waiting_for_customer|resolved|closed|rejected` (**I**), `resolution`, `responses[]` (bounded, max 50, or moved to a separate collection if it grows)

### DamageClaim
`rental` (**I**), `pickup`, `vendor`, `customer`, `description`, `photos[]`, `claimedPaise`, `approvedPaise`, `status` `submitted|under_review|approved|partially_approved|rejected|disputed|settled`, `customerConsentAt`, `decision{by, note, at}`

### Dispute
`rental`, `damageClaim`, `raisedBy`, `against`, `subject`, `description`, `evidence[]`, `status` `open|investigating|resolved|closed`, `resolution`, `assignedAdmin`

## Engagement

- **Review:** `product` (**I**), `customer`, `rental` (proves verified rental), `rating` 1–5, `title`, `body`, `isVerified`, `status` `pending|published|hidden`. **U** `{customer, product}`
- **Coupon:** `code` (**U**, uppercase), `type` `fixed|percent`, `valuePaise | valueBps`, `maxDiscountPaise`, `minOrderPaise`, `usageLimit`, `perUserLimit`, `usedCount`, `validFrom`, `validTo`, `allowedUsers[]`, `vendor` (null means platform-wide), `isActive`
- **CouponRedemption:** `coupon` + `user` + `order`, used for per-user limits
- **Referral:** `referrer`, `referee` (**U**), `status` `pending|rewarded`, `rewardCoupon`
- **Notification:** `user` (**I**), `type`, `title`, `body`, `link`, `readAt`. Index `{user, readAt, createdAt}`
- **BrowsingEvent:** `user`, `product`, `category`, TTL 90 days (feeds recommendations)
- **RoomPackage:** `name`, `slug` (**U**), `kind` `room|move_in`, `audience` `student|professional|family|relocation|null`, `items[{product, quantity}]`, `bundleDiscountBps`, `images[]`, `isActive`
- **Announcement / CmsBlock:** admin content for banners, FAQs and testimonials

## Platform

- **ServiceArea:** a tree with `type` `country|state|city|area`, `name`, `slug`, `parent` (**I**), `postalCodes[]` (**I**), `deliveryAvailable`, `pickupAvailable`, `deliveryChargePaise` (override), `isActive`. Seeded with India → Gujarat → Ahmedabad plus areas (Navrangpura, Satellite, Bopal, Prahlad Nagar, Maninagar, Chandkheda, Thaltej, Vastrapur) and Gandhinagar.
- **AuditLog:** `actor`, `actorRole`, `action` (e.g. `rental.status_changed`), `entityType`, `entityId` (**I**), `before`, `after`, `ip`. Append-only.
- **PlatformSetting:** a single document `key: 'platform'` holding `taxBps` (1800), `defaultCommissionBps` (1500), `lateFee{perDayBps, graceDays}`, `cancellationPolicy{freeBeforeHours, feeBps}`, `holdMinutes` (15), `currency` (INR)
- **Counter:** `{_id: 'order', seq}` for human-readable sequential numbers, atomic `$inc`
