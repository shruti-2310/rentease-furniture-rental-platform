# RentEase: Deployment

Target setup: **frontend on Vercel**, **backend on Render** (or AWS), **database on MongoDB Atlas**.

## 1. MongoDB Atlas
1. Create a cluster. Atlas clusters are replica sets, so transactions work.
2. Create a database user and allow the backend's outbound IPs (on Render, its static outbound IPs).
3. Copy the connection string into `MONGODB_URI` (database name `rentease`).

## 2. Backend (Render web service)
- Root directory: `backend`
- Build command: `npm ci && npm run build`
- Start command: `npm start`
- Environment variables (see `backend/.env.example`):

| Var | Production value |
|---|---|
| `NODE_ENV` | `production` |
| `MONGODB_URI` | Atlas string (**required**; there is no in-memory fallback in production) |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | 64+ random characters each, **different**. The server refuses to start with the `change-me` defaults. |
| `CORS_ORIGINS` | your Vercel domain |
| `STORAGE_DRIVER` + `CLOUDINARY_*` | `cloudinary` with your keys |
| `MAIL_DRIVER` + `SMTP_*` | `smtp` with your provider |

Health check path: `/api/v1/health`

## 3. Frontend (Vercel)
- Root directory: `frontend`
- Environment variable: `BACKEND_URL=https://<your-render-service>.onrender.com`
- Next.js rewrites `/api/v1/*` to the backend, so cookies are first-party on the Vercel domain.

## 4. After the first deploy
- Run the seed script **only** against non-production databases.
- **Demo deployment** (a public showcase with sample data): run the seed once from your own machine, with `MONGODB_URI` pointing at the demo database and `NODE_ENV` left at `development` (`npm run seed` in `backend`). The demo illustrations ship with the code in `backend/assets/demo` and are served at `/uploads/seed/*`, so the deployed server shows them even though its disk starts empty. Then set a strong admin password with `npm run create-admin`. Never point the seed at a database with real customers.
- Leave `E2E_TEST_HOOKS` unset (or `false`) on every deployed server. The API refuses to start in production with it set to `true`.
- Create the first admin account with `npm run create-admin` (added in Phase 1). Never use the demo credentials in production.

## 5. Docker (optional)
`docker-compose.yml` runs Mongo (single-node replica set), the backend and the frontend:
```bash
JWT_ACCESS_SECRET=... JWT_REFRESH_SECRET=... docker compose up --build
```
