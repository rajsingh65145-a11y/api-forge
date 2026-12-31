# Staging Deployment Plan (Phase 8.4 — Confirmed Option A)

Confirmed Architecture:
- **Frontend**: Vercel
- **Backend**: Render Web Service
- **Database**: Render Managed PostgreSQL
- **Topology**: **Option A — Same-origin Vercel API proxy** (`/api/v1/*` -> Render backend)
- **Cookie `SameSite`**: `strict`

---

## 1. Render PostgreSQL Setup

1. Provision a **Render PostgreSQL** instance (PostgreSQL 14+, e.g., 16/17).
2. Create or use the dedicated `apiforge` database.
3. Enable TLS (`?sslmode=require` in `DATABASE_URL`) and automated backups.
4. Use the **Internal Database URL** when connecting from the Render Web Service in the same region, or External Database URL with `?sslmode=require` when running migrations externally.

---

## 2. Render Backend Web Service Configuration

- **Root Directory**: `server`
- **Runtime**: Node.js `>=20.0.0` (enforced in `server/package.json`)
- **Build Command**:
  ```bash
  npm ci --include=dev && npx prisma generate && npm run build
  ```
- **Start Command**:
  ```bash
  npx prisma migrate deploy && npm start
  ```
- **Health Check Path**: `/api/v1/health/ready` (returns `200` when PostgreSQL responds, `503` otherwise)

### Backend Environment Variables (Render)
Required:
- `DATABASE_URL` — Render PostgreSQL connection string (`?sslmode=require`)
- `JWT_SECRET` — Newly generated 32+ character random secret
- `ENVIRONMENT_ENCRYPTION_KEY` — Newly generated 64-hex-character key (backed up securely outside DB)
- `NODE_ENV` — `production`
- `CLIENT_URL` — Exact Vercel staging frontend origin (e.g., `https://<staging-app>.vercel.app`)

Optional (recommended defaults):
- `JWT_EXPIRES_IN` — `1d`
- `PORT` — Assigned by Render
- `COOKIE_SAME_SITE` — `strict` (default in `production`)
- `SHUTDOWN_TIMEOUT_MS` — `10000`
- `COOKIE_DOMAIN` — Omit for Option A

---

## 3. Vercel Frontend Configuration

- **Root Directory**: `.` (repository root)
- **Build Command**: `npm run build` (`tsc -b && vite build`)
- **Output Directory**: `dist`

### Frontend Environment Variables (Vercel)
- `VITE_API_URL` — `/api/v1`

### Exact Future `vercel.json` Proxy Configuration
Once the Render backend URL (`https://<your-render-service>.onrender.com`) is provisioned, update `vercel.json` so `/api/v1/*` is proxied **before** the SPA fallback:

```json
{
  "rewrites": [
    {
      "source": "/api/v1/(.*)",
      "destination": "https://<your-render-service>.onrender.com/api/v1/$1"
    },
    {
      "source": "/(.*)",
      "destination": "/index.html"
    }
  ]
}
```

- Preserves query strings, HTTP methods, and `credentials: "include"` cookies as same-origin.
- `apiforge_token` (`HttpOnly`, `Secure`, `SameSite=strict`) and `apiforge_csrf` (`Secure`, `SameSite=strict`) operate as first-party same-origin cookies.

---

## 4. Migration Deployment Procedure

1. Committed migrations in `server/prisma/migrations/`:
   - `20261231112806_init`
   - `20261231114332_add_folders_and_request_fields`
   - `20261231114900_add_history_response_and_indexes`
   - `20261231115747_add_environment_variable_is_secret`
   - `20261231122327_add_revoked_tokens`
2. Production/staging uses `npx prisma migrate deploy` (never `prisma migrate dev` or `prisma migrate reset`).

---

## 5. Staging Smoke Testing Steps

1. Confirm `GET https://<render-backend>/api/v1/health` returns `200`.
2. Confirm `GET https://<render-backend>/api/v1/health/ready` returns `200` with `database: "connected"`.
3. Confirm `GET https://<vercel-domain>/api/v1/health/ready` returns `200` through the Vercel proxy.
4. Register a temporary user on the Vercel staging UI, refresh the page, and verify `/api/v1/auth/me` restores the session.
5. Create a collection, saved request, and environment with a secret variable (`isSecret: true`).
6. Execute `GET https://jsonplaceholder.typicode.com/posts/1` and verify `200` response and history recording.
7. Test SSRF protection (`http://127.0.0.1:4000/api/v1/health`) and verify `403`.
8. Sign out and verify `401` if reusing the revoked session token.
9. Clean up the temporary test user.

---

## 6. Rollback Considerations

- **Vercel**: Instant rollback to previous deployment in Vercel dashboard.
- **Render**: Redeploy previous commit/build in Render dashboard.
- **PostgreSQL**: Restore from Render PostgreSQL snapshot before rolling back backend if a future migration changes schema destructively.
