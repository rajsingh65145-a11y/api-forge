# Deployment Guide

Recommended architecture:
- **Frontend**: Vercel (static Vite SPA)
- **Backend**: Render (Node.js Web Service)
- **Database**: Managed PostgreSQL (Render PostgreSQL, Neon, or Supabase)

---

## 1. Database (Managed PostgreSQL)

1. Provision a managed PostgreSQL 14+ instance with a dedicated `apiforge` database.
2. Enable TLS (`?sslmode=require` in `DATABASE_URL`).
3. Enable automated daily backups (and PITR if available).
4. If using connection pooling (e.g., PgBouncer), configure `DATABASE_URL` with appropriate pool settings (`?connection_limit=10`) and use a direct connection URL for running Prisma migrations if required by your provider.
5. Apply committed migrations from `server/`:
   ```bash
   npx prisma migrate deploy
   ```

---

## 2. Backend (Render Web Service)

- **Root Directory**: `server`
- **Runtime**: Node.js 20+
- **Build Command**:
  ```bash
  npm ci && npx prisma generate && npm run build
  ```
- **Start Command**:
  ```bash
  npx prisma migrate deploy && npm start
  ```
- **Environment Variables**: Set `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN=1d`, `ENVIRONMENT_ENCRYPTION_KEY`, `NODE_ENV=production`, `CLIENT_URL`, and optional `COOKIE_SAME_SITE` / `COOKIE_DOMAIN` / `SHUTDOWN_TIMEOUT_MS`.
- **Health Checks**:
  - Liveness: `GET /api/v1/health` (returns `200` when process is alive).
  - Readiness: `GET /api/v1/health/ready` (returns `200` when DB is reachable, `503` otherwise).
- **Proxy Configuration**: `NODE_ENV=production` enables `app.set('trust proxy', 1)` for a single reverse-proxy hop (Render).

---

## 3. Frontend (Vercel)

- **Root Directory**: `.` (project root)
- **Build Command**: `npm run build`
- **Output Directory**: `dist`
- **SPA Routing**: Already configured in `vercel.json` (`/(.*) -> /index.html`).
- **Environment Variables**: Set `VITE_API_URL` to your backend `/api/v1` base URL.
- **Verification**: Confirm the deployed app loads `AuthScreen`, registers/logs in, restores session on refresh via `/auth/me`, and executes requests through the backend.

---

## 4. Domain & Cookie Strategy

APIForge uses an HTTP-only cookie (`apiforge_token`) for authentication and a double-submit CSRF token (`apiforge_csrf` + `X-CSRF-Token`, with an in-memory fallback in `src/services/apiClient.ts` via `GET /api/v1/auth/csrf`).

Choose one of the following three topologies:

### Option A: Same-Origin via Vercel Proxy (Recommended when using default domains)
- Route `/api/v1/*` on Vercel to your Render backend URL via `vercel.json` rewrites, and set `VITE_API_URL=/api/v1`.
- **CORS**: Set `CLIENT_URL` to your Vercel origin.
- **Cookies**: `COOKIE_SAME_SITE=strict` (default in production) works cleanly because all requests are same-origin over HTTPS.
- **CSRF**: `document.cookie` can read `apiforge_csrf` directly.

### Option B: Same-Site Custom Subdomains (e.g., `app.example.com` + `api.example.com`)
- Set `VITE_API_URL=https://api.example.com/api/v1` and `CLIENT_URL=https://app.example.com`.
- **Cookies**: Set `COOKIE_SAME_SITE=lax` (or `strict`) and `COOKIE_DOMAIN=.example.com` over HTTPS (`Secure=true`).
- **CSRF**: `apiforge_csrf` is readable across subdomains when `COOKIE_DOMAIN=.example.com`, and `apiClient.ts` also supports `GET /auth/csrf` in-memory caching.

### Option C: Truly Cross-Site Domains (e.g., `apiforge.vercel.app` + `apiforge-api.onrender.com`)
- Set `VITE_API_URL=https://apiforge-api.onrender.com/api/v1` and `CLIENT_URL=https://apiforge.vercel.app`.
- **Cookies**: Must set `COOKIE_SAME_SITE=none` (requires `NODE_ENV=production` and HTTPS) so the browser sends `apiforge_token` and `apiforge_csrf` on cross-site `credentials: "include"` requests.
- **CSRF**: `document.cookie` on `vercel.app` cannot read cookies set on `onrender.com`; `apiClient.ts` automatically fetches `GET /api/v1/auth/csrf`, caches `csrfToken` in memory, and sends `X-CSRF-Token` alongside the cross-site `apiforge_csrf` cookie.
