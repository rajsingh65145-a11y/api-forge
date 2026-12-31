# APIForge — Backup, Recovery & Incident Operations

## 1. Investigating a Failed Request
1. Capture the `X-Request-Id` response header from the client or browser Network tab.
2. Search backend JSON logs on Render for `"requestId":"<id>"`.
3. Every `500` error log includes `requestId`, `method`, sanitized `path`, `errorName`, and `stack` (never secrets or bodies).

## 2. Monitoring Database Connectivity & Readiness
- Poll `GET /api/v1/health` for process liveness (`200`).
- Poll `GET /api/v1/health/ready` for PostgreSQL connectivity (`200` when connected, `503` when unreachable).
- Monitor `5xx` error rates and `429` rate-limit responses in structured logs.

## 3. Logical Backup & Restore (`pg_dump` / `pg_restore`)
Run from a secure admin environment with `DIRECT_DATABASE_URL`:
```bash
# Backup
pg_dump "$DIRECT_DATABASE_URL" --format=custom --no-owner --no-acl -f apiforge_$(date +%F).dump

# Restore into clean target DB
pg_restore --dbname="$TARGET_DATABASE_URL" --clean --if-exists --no-owner --no-acl apiforge_YYYY-MM-DD.dump
```

## 4. Encryption Key Recovery
- `EnvironmentVariable` rows with `isSecret = true` are encrypted with `ENVIRONMENT_ENCRYPTION_KEY` (`enc:v1:`).
- Restore `ENVIRONMENT_ENCRYPTION_KEY` from your secure vault alongside any database restore; without the exact key, secret variables cannot be decrypted.

## 5. Incident Recovery Checklist
1. Identify failing deployment via Render / Vercel logs and `X-Request-Id`.
2. Roll back Vercel deployment (instant in Vercel dashboard) or Render service to the last known good commit.
3. If a migration caused issues, restore the pre-migration PostgreSQL snapshot/dump before rolling back backend code.
4. If secrets are suspected compromised, rotate `JWT_SECRET` (invalidates all existing sessions immediately) and re-encrypt `EnvironmentVariable` secrets before rotating `ENVIRONMENT_ENCRYPTION_KEY`.
