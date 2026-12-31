# APIForge — Production Environment Variables

Never reuse local or staging secrets in production. Never commit `.env` files to Git.

---

## Backend Production Variables (Render `apiforge-prod-api`)

| Variable | Required | Production Value / Guidance |
|---|---|---|
| `DATABASE_URL` | **Yes** | Production PostgreSQL URL with `?sslmode=require` (and pooler params if applicable) |
| `JWT_SECRET` | **Yes** | Newly generated 32+ character high-entropy random secret |
| `ENVIRONMENT_ENCRYPTION_KEY` | **Yes** | Newly generated 64-hex-character key (AES-256-GCM); **back up securely offline** |
| `NODE_ENV` | **Yes** | `production` |
| `CLIENT_URL` | **Yes** | Exact production Vercel origin (e.g., `https://<prod-app>.vercel.app`) |
| `JWT_EXPIRES_IN` | No (default `1d`) | `1d` |
| `COOKIE_SAME_SITE` | No | `strict` (for Option A same-origin Vercel proxy) |
| `COOKIE_DOMAIN` | No | Omit for Option A |
| `SHUTDOWN_TIMEOUT_MS` | No (default `10000`) | `10000` |
| `PORT` | Managed | Supplied automatically by Render |

---

## Frontend Production Variables (Vercel Production Scope)

| Variable | Required | Production Value |
|---|---|---|
| `VITE_API_URL` | **Yes** | `/api/v1` (with Option A `vercel.json` proxy rewrite) |
