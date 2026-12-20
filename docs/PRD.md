# RentEase: Product Requirements Document

**Product:** RentEase, a multi-vendor furniture and appliance rental marketplace
**Tagline:** Rent Smart. Live Better.
**Launch market:** Ahmedabad, Gujarat, India. The system supports any number of cities.

## 1. Problem

People who move often, such as students, working professionals and relocating families, do not want to buy furniture and appliances. Rental businesses with stock have no shared marketplace, no reliable availability tracking and no tooling for the full rental lifecycle (delivery, extension, return, inspection, deposit refund).

## 2. Goals

1. Customers can find, price, book and manage rentals end to end without calling anyone.
2. Vendors can list inventory, set rental plans and run bookings, deliveries, maintenance and settlements from one panel.
3. The platform guarantees that no physical unit is double-booked for overlapping dates.
4. All money is computed on the server, in integer paise. Every financial or rental status change is auditable.

**Non-goals for v1:** a real payment gateway (an integration-ready adapter plus a clearly labelled mock), native mobile apps, and ML recommendations (we use rule-based ones).

## 3. Roles

| Role | Summary |
|---|---|
| Customer | browse, cart, checkout, manage rentals, extensions, returns, maintenance, reviews |
| Vendor | business profile, products, inventory units, rental plans, bookings, delivery/pickup coordination, maintenance, damage reports, revenue |
| Delivery staff | assigned deliveries and pickups only, status updates, proof photos, inspection checklist, damage reporting |
| Super admin | everything: users, vendor approval, catalog moderation, orders/rentals, payments/refunds/settlements, disputes, service areas, coupons, CMS, reports, audit logs, settings |

The backend enforces permissions on every route and every resource (ownership checks), not just in the UI.

## 4. Core lifecycles

**Order:** Cart → Checkout → Order Created (inventory reserved) → Vendor Confirmation → Delivery Scheduled → Delivered → Rental Activated.

**Rental:** Active → (Extension Requested) → Return Requested → Pickup Scheduled → Inspection Pending → Deposit Settlement → Completed. The other states are `Pending`, `Confirmed`, `Scheduled`, `Cancelled` and `Disputed`.

**Inventory unit:** Available → Reserved → Rented → Inspection → Available, or → Maintenance / Damaged → Available once resolved.

## 5. Business rules

1. A product cannot be booked for a period when no unit is free for that whole period.
2. A unit's reservations never overlap. This is enforced inside a database transaction.
3. Security deposits are held in a ledger separate from rental revenue.
4. Approved extensions extend the unit reservation. An extension is rejected if the unit is booked afterwards.
5. Return requests follow the product's early-return policy (minimum tenure, notice period, early-return fee).
6. Late fees use configurable rules: a per-day rate as a percentage of monthly rent, plus a grace period.
7. Maintenance windows block unit availability.
8. Damaged units stay unavailable until the damage is resolved.
9. Vendor commission is calculated per order item from the commission rate in force at order time (snapshot).
10. Important financial and status changes write an AuditLog entry.
11. Cancellation and refund amounts follow the configurable cancellation policy.
12. Clients never send prices, deposits, discounts, commissions or totals. The server recomputes everything.
13. Disputed damage charges are never deducted automatically. They need an admin decision, recorded with evidence.

## 6. Pricing model

- Every product has one or more **rental plans**, one per tenure (3, 6, 9, 12, 18 or 24 months), each with its own monthly rent. Longer tenures usually cost less per month.
- **Security deposit:** a refundable, product-level amount, shown separately from rental charges everywhere.
- **Delivery charge:** product-level, optionally overridden per service area.
- **Tax:** GST on rent and delivery, at a configurable rate in basis points. No tax on the refundable deposit.
- **Coupons:** fixed or percentage, with minimum order value, maximum discount, usage limits (global and per user), validity window, optional user restriction.
- **Packages:** the sum of the included products' plan prices for the chosen tenure, minus an optional bundle discount.

Estimated payable amount = first month's rent + delivery + GST on those, minus discount, plus refundable deposit. The checkout summary also shows the total contract value (monthly rent × tenure).

## 7. Feature scope

See [PROJECT_PROGRESS.md](../PROJECT_PROGRESS.md) for the full checklist across the customer site, the four dashboards, the advanced features (room and move-in packages, plan comparison, availability calendar, extensions, referrals and coupons, notifications, recommendations), reports, and security.

## 8. Success criteria

The acceptance criteria are section 21 of the master brief: all four roles work independently, the seven end-to-end workflows pass, reports come from real records, light/dark themes and responsive layouts work, and there are no non-functional buttons or fake success messages.
