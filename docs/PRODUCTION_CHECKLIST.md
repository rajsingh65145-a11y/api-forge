# Production Readiness Checklist

Use this checklist before promoting APIForge to staging or production.

---

## 1. Pre-Deployment Checks

- [ ] Frontend `npm run typecheck`, `npm run build`, and `npm test` pass.
- [ ] Backend `npm run build`, `npm run lint`, `npm test`, and `npx prisma validate` pass.
- [ ] `.env` files are excluded from Git (`git check-ignore .env server/.env`).
- [ ] Unique `JWT_SECRET` (32+ chars) and `ENVIRONMENT_ENCRYPTION_KEY` (64 hex chars) generated for target environment.
- [ ] `ENVIRONMENT_ENCRYPTION_KEY` backed up in a secure secret vault.
- [ ] `JWT_EXPIRES_IN` set to `1d` (or stricter).

---

## 2. Staging Verification

- [ ] Managed PostgreSQL provisioned with TLS (`?sslmode=require`) and automated backups enabled.
- [ ] `npx prisma migrate deploy` applied cleanly with zero destructive resets.
- [ ] `GET /api/v1/health` returns `200` and `GET /api/v1/health/ready` returns `200` (`database: "connected"`).
- [ ] `NODE_ENV=production` enabled on backend; `trust proxy` matches reverse proxy hop count (`1` on Render).
- [ ] `CLIENT_URL` set to exact staging frontend origin (never `*`).
- [ ] `COOKIE_SAME_SITE` and `COOKIE_DOMAIN` configured for chosen domain topology.
- [ ] Registration, login, refresh (`/auth/me`), and logout (`RevokedToken` check) verified in browser over HTTPS.
- [ ] CSRF verified: mutating requests succeed via UI and fail (`403`) without `X-CSRF-Token`.
- [ ] SSRF verified: `POST /api/v1/requests/execute` blocks `http://127.0.0.1` / `169.254.169.254` (`403`) while external HTTPS requests succeed.
- [ ] Secret environment variables verified encrypted (`enc:v1:`) in PostgreSQL and redacted in history.

---

## 3. Production Launch & Monitoring Checks

- [ ] Separate production PostgreSQL database, `JWT_SECRET`, and `ENVIRONMENT_ENCRYPTION_KEY` from staging.
- [ ] Health/readiness monitors configured against `GET /api/v1/health/ready`.
- [ ] Structured JSON logs collected and `5xx` error alerts configured (`requestId` visible in logs, zero secrets logged).
- [ ] Rate limiters verified (`authRateLimiter`, `executionRateLimiter`, `apiRateLimiter`).
- [ ] Scheduled `RevokedToken` cleanup job (`DELETE FROM "RevokedToken" WHERE "expiresAt" < NOW()`) configured.
- [ ] Final production smoke test completed (auth, collections, environments, execution, history).
