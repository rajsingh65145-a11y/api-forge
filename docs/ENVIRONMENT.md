# Environment Variable Reference

All backend environment variables are validated at startup in `server/src/config/env.ts` using Zod. The frontend reads `VITE_API_URL` in `src/services/apiClient.ts`.

Never commit real `.env` files or production secrets to Git.

---

## Backend Variables (`server/.env`)

| Variable | Purpose | Required | Example Placeholder | Development | Production |
|---|---|---|---|---|---|
| `DATABASE_URL` | PostgreSQL connection string | **Yes** | `postgresql://user:pass@host:5432/apiforge?schema=public` | Local PostgreSQL / Docker DB | Managed PostgreSQL with `?sslmode=require` |
| `JWT_SECRET` | Secret key for signing/verifying JWTs (min 32 chars) | **Yes** | `replace-with-32+-char-random-secret` | Random 32+ char local secret | High-entropy random secret stored in host vault |
| `JWT_EXPIRES_IN` | JWT & auth cookie lifetime (`^\d+(s\|m\|h\|d)$`) | No (default `1d`) | `1d` | `1d` | `1d` (or shorter, e.g. `12h`) |
| `ENVIRONMENT_ENCRYPTION_KEY` | 32-byte (64 hex chars) AES-256-GCM key for secret env variables | **Yes** | `0000000000000000000000000000000000000000000000000000000000000000` | Generated 64-hex-char local key | Unique 64-hex-char key backed up securely |
| `PORT` | HTTP port for Express server | No (default `4000`) | `4000` | `4000` | Provided by host (e.g., Render `PORT`) |
| `NODE_ENV` | Runtime mode (`development` \| `production` \| `test`) | No (default `development`) | `development` | `development` | `production` |
| `CLIENT_URL` | Allowed frontend origin(s) for CORS (comma-separated, never `*`) | No (default `http://localhost:5173`) | `http://localhost:5173` | `http://localhost:5173` | Exact frontend HTTPS origin (e.g., `https://app.example.com`) |
| `COOKIE_SAME_SITE` | Override cookie `SameSite` (`strict` \| `lax` \| `none`) | No | `strict` | Omit (defaults to `lax`) | Omit (`strict`), or `lax` / `none` per domain topology (`none` requires `NODE_ENV=production`) |
| `COOKIE_DOMAIN` | Optional cookie `Domain` attribute (e.g. for shared subdomains) | No | `.example.com` | Omit | Set only if sharing cookies across subdomains (e.g., `.example.com`) |
| `SHUTDOWN_TIMEOUT_MS` | Force-exit timeout during graceful shutdown (`1000..60000` ms) | No (default `10000`) | `10000` | `10000` | `10000` |

> **Critical Warning**: Losing `ENVIRONMENT_ENCRYPTION_KEY` will make all encrypted `EnvironmentVariable` values (`isSecret = true`) in PostgreSQL permanently unrecoverable. Back up this key securely outside the database.

---

## Frontend Variables (Root `.env`)

| Variable | Purpose | Required | Example Placeholder | Development | Production |
|---|---|---|---|---|---|
| `VITE_API_URL` | Base URL for backend `/api/v1` endpoints | No (defaults to `http://localhost:4000/api/v1`) | `http://localhost:4000/api/v1` | `http://localhost:4000/api/v1` | Production backend API URL (e.g., `https://api.example.com/api/v1` or `/api/v1` via proxy) |
