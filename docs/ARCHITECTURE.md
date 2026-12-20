# RentEase: Technical Architecture

## 1. Overview

```
Browser ──► Next.js (frontend, :3000)
              │  pages: (public), (auth), customer/, vendor/, delivery/, admin/
              │  rewrites /api/v1/* and /uploads/* ─────────────┐
              ▼                                                  ▼
           (same origin, cookies first-party)          Express API (backend, :5000)
                                                         │  /api/v1/<module>
                                                         ▼
                                                   MongoDB replica set
                                                   (transactions for inventory + money)
```

- The browser only ever calls its own origin. Next.js proxies API calls to `BACKEND_URL`, so auth cookies are first-party, `httpOnly`, `SameSite=Lax`, with no CORS credentials juggling in production.
- The backend is the single source of truth for prices, availability and permissions.

## 2. Backend

```
backend/
├── server.ts                 boot: connect DB → createApp() → listen, graceful shutdown
└── src/
    ├── app.ts                middleware pipeline (helmet, cors, json limits, cookies,
    │                         NoSQL sanitize, rate limit, routes, 404, error handler)
    ├── routes.ts             mounts module routers under /api/v1
    ├── config/               env (Zod-validated), db, logger (pino)
    ├── middleware/           auth (JWT), authorize (RBAC), validate (Zod), sanitize, error, upload
    ├── modules/<name>/       one folder per domain module:
    │     ├── <name>.model.ts       Mongoose schema + indexes
    │     ├── <name>.validators.ts  Zod request schemas
    │     ├── <name>.service.ts     business logic (transactions live here)
    │     ├── <name>.controller.ts  HTTP ↔ service mapping only
    │     └── <name>.routes.ts      route table with auth/validate middleware
    ├── utils/                ApiError, response envelope, money (paise), pagination
    ├── jobs/                 scheduled jobs (rental expiry reminders, late fees, reservation expiry)
    ├── templates/            email templates
    └── scripts/seed.ts       development seed data
```

### Conventions

- **Response envelope:** success is `{ success: true, data, meta? }`, error is `{ success: false, error: { code, message, details? } }`.
- **Validation:** every route validates `params`, `query` and `body` with Zod. Handlers read `req.valid.*`, never raw input.
- **Errors:** services throw `ApiError`. Express 5 forwards rejected promises to the central handler.
- **Money:** integer paise (`*Paise` fields). Percentages are basis points (`*Bps`). No floats.
- **Dates:** stored as UTC `Date`. Rental periods are half-open `[start, end)`.
- **Pagination:** `?page=&limit=` (max 100), with `meta: { page, limit, total, totalPages }`.

### Auth

- Access JWT (15 min) and refresh token (7 days) are both httpOnly cookies.
- Refresh tokens are random, stored **hashed** in a `sessions` collection, and **rotated** on every refresh. Reusing an old token revokes the whole session family (theft detection).
- `authenticate` loads the user and rejects suspended accounts. `authorize(...roles)` checks role. Services also check ownership (for example, vendor A cannot read vendor B's orders, and delivery staff only see tasks assigned to them).

### Inventory and double-booking prevention

Every physical item is an `InventoryUnit`. Bookings are `Reservation` documents `{ unit, start, end, kind: rental|maintenance|hold, status }`.

Reserving runs inside `session.withTransaction()`:

1. Find candidate units for the product (status not damaged or retired, in the vendor's coverage).
2. For each candidate, check that no *blocking* reservation overlaps (`start < reqEnd && end > reqStart`).
3. On the chosen unit, `$inc: { lockVersion: 1 }`, then insert the reservation.

Step 3 writes to the unit document, so two concurrent transactions picking the same unit cause a MongoDB **write conflict**. One commits and the other is retried automatically by `withTransaction` and re-checks availability. This gives serializable booking per unit without global locks.

Checkout reservations start as `hold` with `expiresAt`. A job releases expired holds.

### External service adapters

| Concern | Interface | Dev driver | Prod driver |
|---|---|---|---|
| File storage | `StorageDriver.put/delete` | local disk (`/uploads`) | Cloudinary |
| Email | `Mailer.send` | console log | Nodemailer SMTP |
| Payments | `PaymentGateway.createIntent/confirm/refund` | **MOCK** (labelled as such in every response and in the UI) | real gateway adapter |

## 3. Frontend

```
frontend/
├── app/
│   ├── (public)/     home, catalog, product, packages, cart, checkout
│   ├── (auth)/       login, register, vendor registration, forgot password
│   ├── customer/     customer dashboard
│   ├── vendor/       vendor dashboard
│   ├── delivery/     delivery staff panel
│   └── admin/        super admin panel
├── components/ui/    shadcn/ui primitives
├── components/       shared app components (layout shells, data table, KPI card…)
├── features/<x>/     feature-specific components + hooks (TanStack Query)
├── lib/              api client, formatters, utils
├── services/         typed API calls per module
├── types/            shared TS types mirroring API DTOs
└── validations/      Zod form schemas (shared with React Hook Form)
```

- **Data:** TanStack Query for server state. No mock data in the app. Demo data comes only from the seed script.
- **First render of public pages:** the products list, product page, packages, package page and partner page fetch their first data on the server (`lib/server-api.ts`, using `BACKEND_URL` and forwarding the visitor IP for rate limits) and pass it to the client view as TanStack Query `initialData`. The view shows that data until the visitor's city is known, then takes over. The chosen city is mirrored to the `rentease-city` cookie so the server renders for it.
- **Route protection:** `proxy.ts` (Next 16's replacement for middleware) redirects unauthenticated users away from the dashboards. The API still enforces every permission on its own.
- **Theming:** design tokens are CSS variables (`app/globals.css`). `next-themes` sets class-based light/dark mode, persisted in `localStorage` as `rentease-theme`.
- **Typography:** Fraunces (display) and Geist (body).

## 4. Security checklist

helmet headers · CORS allow-list · rate limiting (stricter on auth) · JSON body size limits · NoSQL operator stripping · Zod validation · bcrypt (cost 12) · httpOnly cookies · refresh rotation · RBAC + ownership checks · upload MIME/size validation · secrets only in env · production refuses default secrets · server-side price computation.
