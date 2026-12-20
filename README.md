# RentEase: Furniture & Appliance Rental Marketplace

> Rent Smart. Live Better.

RentEase is a multi-vendor rental marketplace. Customers rent furniture and appliances on monthly plans. Vendors manage inventory and bookings. Delivery staff handle deliveries, pickups and inspections, and a super admin runs the platform.

**Status:** all eight build phases are complete. See [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md). Tests: 119 API tests and 21 Playwright E2E tests covering the seven workflows, email verification and password reset ([docs/TESTING.md](docs/TESTING.md)).

## Stack

| Layer | Tech |
|---|---|
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, shadcn/ui (Radix), TanStack Query, React Hook Form + Zod, Recharts, next-themes |
| Backend | Node.js, Express 5, TypeScript, Mongoose 9, Zod, JWT (httpOnly cookies), bcrypt, pino |
| Database | MongoDB (replica set, so multi-document transactions work) |
| Tests | Vitest + Supertest (API), Playwright (E2E) |

## Repository layout

```
rentease/
├── frontend/        Next.js app (public site + customer/vendor/delivery/admin panels)
├── backend/         Express REST API (/api/v1)
├── docs/            PRD, architecture, database, API, user guide, deployment
├── docker-compose.yml   optional local stack
└── PROJECT_PROGRESS.md  feature checklist
```

## Quick start (local)

Requirements: Node.js 20 or newer and npm. **You do not need to install MongoDB.**

```bash
# 1. Backend
cd backend
cp .env.example .env        # leave MONGODB_URI empty to use an in-memory DB
npm install
npm run dev                 # http://localhost:5000/api/v1/health

# 2. Frontend (new terminal)
cd frontend
cp .env.example .env.local
npm install
npm run dev                 # http://localhost:3000
```

When `MONGODB_URI` is empty and `NODE_ENV` is not `production`, the API starts an **in-memory MongoDB replica set**. All data is lost when the server restarts. For data that persists, set `MONGODB_URI` to one of these:

- a MongoDB Atlas cluster (free tier works), or
- `docker compose up -d mongo`, then `MONGODB_URI=mongodb://localhost:27017/rentease?replicaSet=rs0&directConnection=true`

### Demo data and accounts (development only)

In in-memory mode the API loads a demo marketplace at every boot. It takes about 10–20 seconds and is turned off with `SEED_DEMO=false`. For a real database, run `npm run seed`, or `npm run seed -- --reset` to drop the database first. Seeding refuses to run in production.

The demo data includes:
- 19 categories and 36 products with original illustrations
- 5 vendors (1 pending approval), 5 customers and 3 delivery staff
- 7 room and move-in packages, coupons, FAQs and testimonials
- orders and rentals created through the real workflows: active rentals, a completed return with deposit refund, a damage claim awaiting review, an extension request, a return request, bookings awaiting confirmation, a scheduled delivery, maintenance tickets, monthly bills and reviews

| Role | Email | Password |
|---|---|---|
| Super admin | `admin@rentease.dev` | `DevAdmin@123` |
| Customer | `riya@customer.rentease.dev` (also `aarav@`, `ananya@`, `vikram@`, `sneha@` on the same domain) | `Demo@1234` |
| Vendor | `shanti@vendor.rentease.dev` (also `coolair@`, `urbannest@`, `gujhome@`; `newco@` is pending) | `Vendor@1234` |
| Delivery staff | `ravi@staff.rentease.dev` (also `imran@`, `pooja@`) | `Staff@1234` |

These credentials exist only in development data. Never create them in production.

**Development-only admin:** in in-memory mode the server creates `admin@rentease.dev` / `DevAdmin@123` on every boot and prints it in the log. It is never created when `MONGODB_URI` is set or when `NODE_ENV=production`. For a real database, use `npm run create-admin -- --email you@example.com --password '<strong password>' --name 'Your Name'`.

The frontend never calls the API cross-origin. Next.js rewrites `/api/v1/*` and `/uploads/*` to `BACKEND_URL`, so auth cookies stay first-party.

## Scripts

| Where | Command | What it does |
|---|---|---|
| backend | `npm run dev` | API with hot reload |
| backend | `npm run typecheck` / `npm run build` | type-check / compile to `dist/` |
| backend | `npm test` | Vitest + Supertest against an in-memory DB |
| backend | `npm run seed` | demo data (`-- --reset` drops the database first; refused in production) |
| frontend | `npm run dev` / `npm run build` | Next.js dev / production build |
| frontend | `npm run typecheck` / `npm run lint` | route typegen + tsc / ESLint |
| frontend | `npm run test:e2e` | Playwright E2E for the seven workflows; starts the API and the built site for you (run `npm run build` first) |

## Development-mode substitutes for external services

| Service | Default (dev) | Production switch |
|---|---|---|
| Database | in-memory replica set | `MONGODB_URI` |
| Image storage | local `backend/uploads/` | `STORAGE_DRIVER=cloudinary` + `CLOUDINARY_*` |
| Email | printed to the server log | `MAIL_DRIVER=smtp` + `SMTP_*` |
| Payments | **MOCK** gateway, shown as a simulation in the UI and never reported as a real payment | gateway adapter (integration-ready interface) |

## Documentation

- [Product requirements](docs/PRD.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Database design](docs/DATABASE.md)
- [API documentation](docs/API_DOCUMENTATION.md)
- [User guide](docs/USER_GUIDE.md)
- [Testing](docs/TESTING.md)
- [Deployment](docs/DEPLOYMENT.md)
