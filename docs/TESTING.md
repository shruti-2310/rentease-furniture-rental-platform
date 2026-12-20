# Testing RentEase

There are two suites:

| Suite | Tool | Where | What it covers |
|---|---|---|---|
| API | Vitest + Supertest | `backend/tests/` | Business rules, money maths, permissions, concurrency, the seed, error format, dashboard KPIs (119 tests) |
| End-to-end | Playwright (Chrome) | `frontend/e2e/` | The seven workflows from the brief, plus email verification and password reset, through the real UI (21 tests) |

Neither suite needs MongoDB installed. Both use an in-memory MongoDB replica set.

## API tests

```bash
cd backend
npm test                       # all files, about 2 minutes
npx vitest run tests/lifecycle.test.ts   # one file
```

`tests/setup.ts` starts the in-memory replica set and sets `NODE_ENV=test`. Each file starts from an empty database. `tests/helpers.ts` has helpers to sign in as each role and to build products, orders and rentals.

| File | Focus |
|---|---|
| `auth.test.ts` | Register and login, role checks, refresh-token rotation, vendor application, address ownership, service areas, email verification |
| `catalog.test.ts` | Categories, uploads, Workflow 2 (vendor onboarding to a live product), public catalogue filters |
| `booking.test.ts` | Inventory, pricing, Workflow 1 (cart to rental), double-booking protection, vendor rejection with refunds, unpaid-order expiry, slot capacity, referrals |
| `concurrency.test.ts` | Six bookings racing for one unit, three times over; exactly one wins each time |
| `lifecycle.test.ts` | Delivery to an active rental, extension, return, inspection, damage claim to dispute to deduction, a claim larger than the deposit, settlements, delivery reschedule |
| `dashboards.test.ts` | Dashboards for every role, reports, admin tools |
| `engagement.test.ts` | Workflow 5 (maintenance), password reset, reviews, wishlist, recommendations, packages, site content |
| `money.test.ts` | Integer-paise, GST and percentage maths |
| `models.test.ts` | Every collection registered with its indexes, money and tenure rules, unique email, draft defaults |
| `seed.test.ts` | Demo seed, plus gzip on large responses |
| `health.test.ts` | Health check, 404 format, input sanitising, rate-limit exemption, E2E hooks off by default |

## End-to-end tests

```bash
cd frontend
npx playwright install chrome   # first time only, if Chrome is not installed
npm run build                   # E2E runs against the production build
npm run test:e2e
npm run test:e2e:report         # open the HTML report after a run
```

`playwright.config.ts` starts both servers for you:

- the API with `E2E_TEST_HOOKS=true`, `SEED_DEMO=true` and an in-memory database, on port 5000
- `next start` on port 3000.

If servers are already running on those ports, Playwright reuses them, except on CI.

**Use a fresh API for each full run.** The admin spec resolves the seeded damage claim. On a reused API where that claim was already decided, that one test skips itself and says why. Everything else creates its own unique customer, vendor and product, so it can run again and again.

| Spec | Workflows | What it does |
|---|---|---|
| `customer-journey.spec.ts` | 1, 7, 3, 5, 4 | Follows one bed rental from start to finish. A new customer registers and rents the bed: browse, plan, availability calendar, cart, address, slot, simulated payment. The vendor confirms and assigns Ravi. Ravi delivers, which makes the rental active. The customer extends and the vendor approves. A repair ticket goes from assigned to in progress to resolved, and the customer is notified. The customer returns the bed; it is picked up and inspected, and the deposit is refunded in full. The vendor's stock counts are checked at every step (available, then reserved, rented, inspection, available again). |
| `vendor-onboarding.spec.ts` | 2 | A business applies and the admin approves it. The vendor lists a product with photos, plans and two units and submits it. Before approval it is hidden; after the admin approves it, it is live in the marketplace. |
| `admin-operations.spec.ts` | 6 | Overview KPIs and the approval queue. Suspends a product (hidden from shoppers) and reinstates it. Drills into an order. Then a damage claim: the admin reviews it, the customer disputes, and the admin resolves it (the claim is settled and the refund issued). Finally commissions and a CSV report download. |
| `account-recovery.spec.ts` | Sign-in and accounts | A new customer verifies their email. A resend makes the first link stop working, and the banner goes away once verified. Forgot password → emailed link → new password; the old password is refused. An unknown email gets the same answer, and a used reset link is refused. |

Tests in a spec share state, so they run in order with one worker. A failed run keeps a trace, screenshots and the page snapshot in `frontend/test-results/`. Open a trace with `npx playwright show-trace <path>/trace.zip`.

### Test-only API hooks

Two rules would otherwise force the suite to wait days:

- staff can complete a delivery or pickup only on its scheduled day
- early returns have a minimum term.

When the API starts with `E2E_TEST_HOOKS=true`, it mounts `/api/v1/__e2e__`, which moves dates instead of waiting:

| Hook | Effect |
|---|---|
| `POST /__e2e__/orders/:orderNumber/due-today` | Sets the order's deliveries and pickups to today |
| `GET /__e2e__/mail?to=` | The newest email sent to that address. The dev mailer only logs mail, so the suite reads verification and reset links here |
| `POST /__e2e__/rentals/:rentalNumber/age` | Body `{ "days": n }` moves the rental and its reservation n days into the past. Body `{ "endsInDays": n }` makes the rental end n days from today. |

Safeguards:

- `E2E_TEST_HOOKS` defaults to `false`.
- The API **refuses to start** with `NODE_ENV=production` and `E2E_TEST_HOOKS=true`.
- `health.test.ts` checks that the hooks return 404 when the flag is off.
- Never set this flag on a shared or staging server.

`E2E_TEST_HOOKS=true` (like `NODE_ENV=test`) also raises the API rate limits. The whole suite comes from one IP and would otherwise hit the production limits of 600 requests per 15 minutes, and 20 for auth.

## Before a release

```bash
cd backend  && npm run typecheck && npm test
cd frontend && npm run lint && npm run typecheck && npm run build && npm run test:e2e
```
