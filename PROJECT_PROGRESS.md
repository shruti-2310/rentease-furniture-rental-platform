# RentEase: Project Progress

Legend: [x] done and verified · [~] partially done · [ ] pending

_Last updated: 2026-11-26 (Phase 5 backend complete)_

## Phase 0: Setup & foundation ✅
- [x] Monorepo folders: `frontend/`, `backend/`, `docs/`
- [x] Frontend: Next.js 16.4.6, React 19.3, TypeScript, Tailwind 4, shadcn/ui (Radix, 26 primitives), TanStack Query, RHF, Zod, Recharts, lucide, next-themes, sonner
- [x] Design tokens (forest/beige/off-white/charcoal/sage) for light and dark, Fraunces + Geist fonts
- [x] Theme switcher (light/dark/system), persisted in localStorage
- [x] API client: same-origin proxy, cookie credentials, envelope unwrapping, single silent refresh retry
- [x] Backend: Express 5, TypeScript, Mongoose 9, Zod-validated env, pino logger
- [x] Security middleware: helmet, CORS allow-list, rate limit, body limits, NoSQL operator stripping
- [x] Consistent response/error envelope, central error handler, Zod `validate()` middleware
- [x] Integer-paise money utils + tests
- [x] DB connection with in-memory replica-set fallback for dev (transactions supported)
- [x] Vitest + Supertest harness (6 tests passing)
- [x] Docs: README, PRD, ARCHITECTURE, DATABASE, API (conventions), USER_GUIDE (stub), DEPLOYMENT
- [x] `.env.example` files, `.gitignore`, Dockerfiles, docker-compose
- [x] Verified: backend typecheck, tests, frontend typecheck/lint/build, browser → Next proxy → API → DB health chain

## Phase 1: Database models + Auth/RBAC ✅
- [x] 41 Mongoose models (all collections from docs/DATABASE.md plus Counter, CmsBlock, Announcement, BrowsingEvent); indexes build cleanly; integer-paise and enum validation
- [x] Counter (sequential numbers), AuditLog (`audit()`, transaction-aware), PlatformSetting (`getSettings()`)
- [x] Notification service (in-app plus optional email) and mailer adapter (console / SMTP)
- [x] Register / login / logout / refresh (hashed, rotating tokens, reuse detection with a 10s parallel-tab grace window) / me / change password (signs out other sessions)
- [x] Vendor application (transactional user + vendor creation, pending status, admins notified, audit log)
- [x] Referral codes on signup (referral record; rewards come in Phase 3)
- [x] `authenticate`, `optionalAuth`, `authorize(roles)`, `requireVendor({approvedOnly})`, `assertOwnership`
- [x] Auth rate limit (20 per 15 min), bcrypt cost 12, constant-time login for unknown emails, suspended-account blocking, tokens invalidated on password change
- [x] Profile update, addresses CRUD with ownership, city/area validation, single default
- [x] Public service-area endpoints; boot-time bootstrap of India → Gujarat → Ahmedabad (10 areas) + Gandhinagar (2 areas)
- [x] Notifications API (list, unread count, mark read, read all)
- [x] `create-admin` script; dev-only admin in in-memory mode
- [x] Validation errors with dotted paths for nested fields
- [x] Frontend: login, register, become-a-vendor (multi-section) pages with RHF + Zod; server errors mapped to fields
- [x] Frontend: `proxy.ts` guards (anonymous → login with `?next`, wrong role → own panel, signed-in users kept off auth pages); safe `next` handling (no open redirects)
- [x] Frontend: PanelShell confirms the session via `/auth/me`; role landing pages show real account data and vendor application status
- [x] Tests: 28 passing (auth, RBAC 401/403, forged tokens, NoSQL injection, rotation + reuse, logout, password change, vendor application, address ownership, models)
- [x] Live check through the Next proxy: register → cookies → panel access → role redirects → vendor apply → admin notified → logout
- [x] Forgot/reset password (API in Phase 5, pages added after Phase 8) and email verification (added after Phase 8). See the Phase 8 follow-up below

## Phase 2: Catalog & vendor onboarding (Workflow 2): backend ✅
- [x] Service areas admin CRUD with hierarchy rules, in-use protection, audit
- [x] Categories: public tree with counts, admin CRUD (2 levels, group inheritance, visibility, order, image), delete protection
- [x] Storage adapter: local (dev) / Cloudinary (signed REST, untested until keys are provided); magic-byte checks, 5 MB / 10 files, fixed folders, `UPLOAD_DIR`; only our own URLs accepted in image fields
- [x] Vendor self-profile (coverage cities synced to products, bank account stored as last 4 digits only)
- [x] Admin vendor management: list/detail, approve / reject / suspend / reactivate with reasons, commission override; notifications and audit
- [x] Vendor products: create draft, edit, plans (tenure-range checks, discount calculation), submit with completeness checks, archive/restore, safe delete
- [x] Re-review rule: content edits on live listings go back to pending; price/policy edits stay live
- [x] Admin product moderation: approve / reject / suspend / reinstate (needs an approved vendor and a complete listing)
- [x] Public catalog: full-text search, filters (category, subcategory, group, city, price, brand, condition, tenure, availability, vendor), 6 sorts, pagination, brand facets, price range
- [x] Product detail (plans with totals, vendor, cities, view counting, browsing history) and similar products
- [x] Suspended vendors' listings disappear from the marketplace automatically
- [x] Fresh-DB race fixed: the server waits for all collections and indexes before serving
- [x] Tests: 48 passing (20 new for the full Workflow 2, filters, isolation, uploads, hierarchy)
- [x] UI: admin approvals and vendor product forms (Phase 6)
- [x] UI: catalog pages (Phase 7)

## Phase 3: Inventory, cart, checkout, orders (Workflows 1 & 7): backend ✅
- [x] Inventory units (bulk add with generated serials), stock summary (total/available/reserved/rented/inspection/maintenance/damaged/unavailable), manual status changes with guards
- [x] Reservation engine: per-unit locking through write conflicts inside transactions, turnaround buffer, checkout holds with expiry, maintenance/blocked periods, end-date moves (for extensions)
- [x] Availability check and day-level calendar (public counts only)
- [x] Pricing engine in integer paise: rent, contract value, refundable deposit (separate, untaxed), delivery (area/city override), installation, coupon allocation, GST per line
- [x] Calculator endpoint with plan comparison
- [x] Coupons: fixed/percent, cap, minimum, global and per-user limits, validity window, user-specific, vendor-specific; atomic redemption; released when unpaid orders expire
- [x] Referrals: referee welcome coupon at signup; referrer reward on the referee's first paid order
- [x] Delivery slots per city with atomic capacity counters, lead and advance window (IST), default slots bootstrapped
- [x] Cart: server-priced lines, availability per line, city, coupon apply/remove with reasons
- [x] Checkout preview (exact-date stock check, slot) and transactional order placement (holds, items per unit, snapshots, commission rate snapshot, pending payment, cart cleared)
- [x] Payment gateway adapter plus a clearly labelled MOCK gateway (`isSimulated` everywhere); failure, retry, success; idempotent completion
- [x] On payment: holds become rental reservations, Rental (pending) per unit, commission records, notifications (customer + vendor)
- [x] Vendor booking confirm/reject (reason required; per-item full refund on reject); order status derived from items
- [x] Customer cancellation policy (free before 24h, otherwise a 10% first-month fee), refunds recorded (simulated), units and slot released; admin cancel
- [x] Background jobs: release expired holds, auto-cancel unpaid orders
- [x] Settings reads made write-free and cached (a shared write would have serialised every booking)
- [x] Tests: 69 passing, including 6-way concurrent booking of 1 unit (exactly 1 wins, 3 rounds, run 3×), client price tampering ignored, slot capacity, partial refunds, expiry
- [x] UI for cart, checkout and bookings: done in Phases 6–7

## Phase 4: Rental lifecycle (Workflows 1-end, 3 & 4): backend ✅
- [x] Delivery staff accounts (vendor teams + platform staff), activation/deactivation (blocks login)
- [x] Vendor confirm auto-creates the delivery task; assign (own or platform staff only), reschedule (moves the slot place)
- [x] Staff delivery flow with enforced order, failure reasons, proof photos and receiver name; scoped task list (today/upcoming) with no prices
- [x] Activation from the actual delivery date (end date and reservation move if late); unit → rented; order → scheduled → delivered
- [x] Rental timeline (RentalEvent) + audit on every transition, guarded against concurrent changes
- [x] Extensions: policy caps, availability after the end date, plan-based rate, vendor/admin decision re-checked at approval, reservation moved
- [x] Returns: end-of-term vs early (policy: allowed, minimum months, notice, fee), cancel; vendor confirm creates the pickup
- [x] Pickups: scheduling with staff, picked-up with photos (unit → inspection), inspection checklist and grade
- [x] Damage claims: opened at inspection (photos + estimate), unit → damaged, deposit untouched until authorised (customer consent or admin-resolved dispute)
- [x] Disputes: customer opens, admin resolves with a decided amount
- [x] Deposit settlement: early fee, late fee (grace days, per-day %), authorised damage, unpaid rent; refund (simulated) or balance-due bill; unit status by grade; order completion
- [x] Monthly rent billing job (idempotent, extension rate), rent payments with commission, expiry reminders job
- [x] Vendor settlements: monthly generation (rebuild while pending, locked once paid), mark paid with reference, vendor revenue summary
- [x] Tests: 84 passing (15 new: full delivery → activation → extension → billing → late return → settlement; damage → dispute → authorised deduction; settlements)
- [x] Delivery reschedule, balance-due bill when damage > deposit, and customer accepting a claim: tests added in Phase 8
- [x] UI: dashboards (Phase 6)

## Phase 5: Maintenance, notifications, reviews, wishlist, packages (Workflow 5): backend ✅
- [x] Maintenance tickets: create (photos, preferred date, serviceable rentals only, open limit), vendor/admin assignment to technicians, enforced status workflow, message thread, customer close/reopen, rental timeline + audit, auto-close job
- [x] Technician view through delivery-staff accounts (assigned tickets only, visit address)
- [x] Unit blocking for maintenance: inventory blocks API from Phase 3 (in-home repairs don't block the unit)
- [x] Notifications: in-app for every lifecycle event plus email (console / SMTP) honouring user preferences (since Phase 1, extended here)
- [x] Forgot / reset password: hashed single-use 30-minute tokens, no account enumeration, all sessions revoked
- [x] Reviews: verified-rental badge (published immediately), unverified held for moderation, one per product, edit/delete, public summary with breakdown, masked names, vendor view, admin publish/hide, product + vendor rating aggregates
- [x] Wishlist: add/remove (idempotent), list with availability, id list
- [x] Room and move-in packages: admin CRUD, per-tenure pricing (tenures common to all items), bundle discount only for complete sets, add whole package to cart, discounted rent carried into order items and rentals
- [x] Rule-based recommendations: wishlist and browsing signals by category/subcategory, popularity fallback, exclusions
- [x] CMS blocks (FAQs, testimonials, banners, pages) and role-targeted announcements (optional in-app broadcast)
- [x] Tests: 98 passing (14 new)
- [x] UI: dashboards (Phase 6); public pages in Phase 7

## Phase 6: Dashboards (Workflow 6) ✅
- [x] Shared dashboard shell: collapsible sidebar (remembered), mobile drawer, breadcrumbs, notification bell, theme toggle, profile menu, auth guard per role
- [x] Shared building blocks: KPI cards, charts with a table view, URL-synced lists (search, filters, pagination), detail sheets, confirm/reason actions, generic forms (₹ and % inputs), status badges with icon + label
- [x] Customer dashboard: overview, rentals (extend, return, dispute, accept claim, pay), orders (cancel quote, payment retry), payments, maintenance, wishlist, reviews, addresses, profile + preferences, support, notifications
- [x] Vendor dashboard: overview with charts, business profile, products (create, edit, plans, submit, archive), inventory, coupons, bookings, rentals, deliveries, returns + inspection, extensions, maintenance, damage reports, staff, revenue, reviews, reports, notifications
- [x] Delivery staff panel: today, tasks, delivery flow (photo + receiver), pickups with inspection, technician tickets, notifications, profile
- [x] Super admin panel (28 sections): KPIs and 7 charts, customers, vendors + approvals, staff, product moderation, categories, inventory, packages, orders, rentals, deliveries, pickups, maintenance, damage claims, disputes, payments, refunds, settlements, commissions, service areas, coupons, reviews, notifications, announcements, reports, CMS, audit logs, settings
- [x] Reports: 11 types with date filters and CSV export (admin); vendor-scoped subset
- [x] Admin tools: suspend/activate users (sessions revoked), audit log, system settings
- [x] Checks: lint + typecheck clean, production build passes, light/dark and 390px mobile verified with screenshots, UI click-through across roles (approve vendor → confirm booking → assign staff → staff sees task)
- [x] Tests: 110 passing (12 new)
- [x] Global search: product search in the site navbar (Phase 7)

## Phase 7: Customer website ✅
- [x] Site layout: sticky navbar with search, delivery-city selector (remembered, synced to the cart), cart count, wishlist, account menu, theme toggle, mobile drawer; footer
- [x] Homepage: hero with search, shop by category, picked for you (personal recommendations), most rented, how it works, packages, new arrivals, why RentEase, testimonials and FAQs (CMS), vendor call to action
- [x] Catalog: URL-synced filters (group, category/subcategory, monthly rent, plan length, in stock, condition, brand facets), sort, pagination, mobile filter drawer, quick view dialog with add to cart, empty/error/loading states
- [x] Product page: gallery, plan picker, quantity, installation, live price breakdown from the API, availability for the chosen plan and city, plan comparison table, 6-week availability calendar, specs, policies, reviews (summary, sort, write a review when eligible), similar products
- [x] Packages: list with kind/audience filters, detail with per-tenure bundle pricing, included items, add whole package to cart
- [x] Cart: change plan and quantity, remove, empty, delivery city, coupons (offers shown as chips), blocking errors and warnings per line, summary
- [x] Checkout (4 steps): address (pick or add), delivery date and slot, review (server preview, notes, terms), simulated payment with retry, confirmation with order tracking link
- [x] Guests are sent to sign in and back; staff and vendor accounts get a clear message instead of a cart
- [x] Checks: lint + typecheck clean, production build passes; browser click-through on the production build (sign in → add to cart → checkout → pay → confirmation → empty cart; package to cart); 390px mobile + dark mode with no horizontal scroll; no hydration errors over repeated page loads
- [x] Fixes found while testing: hydration race between header and page (shared session/cart/city values now wait for hydration), extra /customer requests after sign-in (removed redundant router.refresh), table caption overflow on mobile

## Phase 8: Seed, tests, polish ✅
- [x] Seed (done early, before Phase 6): 19 categories, 36 products with original SVG art, 5 vendors, 5 customers, 3 staff, 7 packages, coupons, CMS; orders and rentals in every state created through the real services; demo accounts per role (dev only, documented in README); auto-loads in in-memory mode, `npm run seed [-- --reset]` for real DBs; covered by tests (102 passing)
- [x] API tests for remaining gaps: delivery reschedule (slot capacity moves, ownership, history, notification, locked once on the way); customer accepts a damage claim larger than the deposit (balance due, deposit forfeited, damage payment); compression; health probe exempt from rate limiting. **115 passing**
- [x] Playwright E2E for the 7 workflows, through the real UI on the production build. **18 passing** (`npm run test:e2e`):
  - `customer-journey` (W1, W7, W3, W5, W4): one bed rental from registration to deposit refund, with the vendor's stock counts checked at each step
  - `vendor-onboarding` (W2): apply → approve → product with photos, plans, units → submit → approve → live
  - `admin-operations` (W6): overview, approvals, suspend/reinstate a product, order drill-down, damage claim → dispute → resolution, commissions, CSV report
- [x] Test-only date hooks (`E2E_TEST_HOOKS=true`) so "scheduled day" and minimum-term rules can be tested without waiting. Off by default, refused in production, 404 test when off
- [x] Final docs: user guide for all four roles, `docs/TESTING.md`, API doc (rate limits, compression, test hooks), README status/scripts, deployment note, `.env.example`
- [x] Performance pass:
  - gzip for API responses over 1 KB
  - lazy loading and async decoding for list and thumbnail images (main product and package photos stay eager)
  - indexes reviewed: every hot query (catalogue, reservations, tasks, tickets, rentals, payments) already indexed
  - uploads served with a 7-day cache
- [x] Fixes found while testing: the global API rate limit (600 per 15 min) also throttled `/health`, so a busy client could make the service look down; health is now exempt

### Phase 8 follow-up: account recovery and email verification ✅
- [x] Pages: "Forgot password?" on sign-in, `/forgot-password` (same answer whether or not the account exists), `/reset-password` (link from the email; signs out other devices), `/verify-email`
- [x] Email verification: link emailed on customer and vendor signup (single use, 24 h, stored hashed; a resend invalidates older links). Every panel shows a banner with "Resend link" until it is verified. Sign-in is not blocked. Seeded, dev and `create-admin` accounts start verified
- [x] API: `POST /auth/verify-email`, `POST /auth/resend-verification`; new `EmailVerification` collection (TTL index)
- [x] Tests: 2 API tests (link, resend, single use, sign-in required to resend), **117 passing**. New E2E spec `account-recovery` (verify with resend and stale link, forgot → reset → old password refused, used link refused), **21 passing**

### Assignment-document gap check ✅
The original assignment document was re-checked line by line. Four gaps were found and fixed:

- [x] KPI: customer retention rate. Admin and vendor dashboards show renting customers, retained customers (more than one order, or an approved extension) and the retention %
- [x] KPI: maintenance resolution time. Average hours from ticket creation to resolution over the last 90 days (admin: platform; vendor: own tickets)
- [x] Vendor business data ("Skill type / Services offered"): vendors pick what they rent out (furniture, appliances, both) and their services (installation, assembly, repair, relocation, cleaning) at signup; editable under Profile → What you offer; shown to admins; new public partner page `/vendors/<slug>` (services, cities, rating, price range, products), linked from every product page
- [x] Page load measured with Lighthouse 12 against the production build, and fixed:
  - every public page has its own Suspense boundary, so the home hero is in the first HTML instead of a hidden streamed block
  - the products list, product page, packages list, package page and partner page render their first data on the server, so products and photos paint without waiting for the app to hydrate and fetch. The visitor's city is mirrored to a cookie so the server renders for it
  - city-dependent lists wait until the city is known, so they fetch once instead of twice
  - first-row photos load eagerly with high priority; other list photos are lazy
- [x] Tests: 2 new API tests for the KPIs (**119 passing**); vendor-onboarding E2E extended for business type, services and the public page (**21 passing**)

Lighthouse 12, devtools throttling, production build. The host machine is slow (benchmark index 877, while Lighthouse's 4x mobile CPU slowdown assumes a faster machine), so the mobile numbers are pessimistic.

| Page | Desktop LCP | Mobile LCP before | Mobile LCP now |
|---|---|---|---|
| Home | 1.0 s | 3.3 s | 2.4 s |
| Sign in | 0.7 s | — | 2.5 s |
| Product page | 1.4 s | 2.5 s | 2.4 s |
| Package page | 1.2 s | — | 2.3 s |
| Products list | 1.6 s | 9.6–12.1 s | 4.4 s |
| Packages list | 2.2 s | 8.2–8.5 s | 5.0 s |
| Partner page | 1.4 s | 8.9–9.2 s | 4.8 s |

Every page loads under 3 seconds on desktop. On throttled mobile the single pages are under 3 seconds. On the three list pages the photos have downloaded by about 1.5 s, but they appear at 4–5 s, because the slow CPU is still busy running the app's JavaScript.
