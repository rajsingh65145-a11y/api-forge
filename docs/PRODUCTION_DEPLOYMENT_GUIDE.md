# APIForge — Production Deployment Guide

This guide defines the **separate production architecture** (strictly isolated from staging). Do not connect production to `apiforge-staging-db` or reuse staging secrets.

---

## 1. Architecture (Option A — Same-Origin Proxy)

```text
User Browser
  │
  ▼
Vercel Production Frontend (main branch)
  │  /api/v1/* rewrite
  ▼
Render Production Backend (main branch, server/)
  │
  ▼
Production PostgreSQL (Non-expiring managed DB)
```

---

## 2. Production Database Setup
1. Provision a dedicated production PostgreSQL database (recommended `$0` option: **Neon Free**; see `docs/PRODUCTION_DATABASE_STRATEGY.md`).
2. Require TLS (`?sslmode=require`) and configure connection pooling.
3. Never run `prisma migrate dev` or `prisma migrate reset` against production.

---

## 3. Render Production Backend (`apiforge-prod-api`)
- **Branch**: `main`
- **Root Directory**: `server`
- **Build Command**: `npm ci --include=dev && npx prisma generate && npm run build`
- **Start Command**: `npx prisma migrate deploy && npm start`
- **Health Check Path**: `/api/v1/health/ready`
- **Secrets**: Generate brand-new `JWT_SECRET` (32+ chars) and `ENVIRONMENT_ENCRYPTION_KEY` (64 hex chars, backed up in a secure vault).

---

## 4. Vercel Production Frontend
- **Branch**: `main`
- **Root Directory**: `.`
- **Build Command**: `npm run build`
- **Output Directory**: `dist`
- **Environment Variable (Production scope)**: `VITE_API_URL=/api/v1`
- **`vercel.json` Rewrite**: Point `/api/v1/(.*)` to `https://<your-prod-render-service>.onrender.com/api/v1/$1` **before** `/(.*) -> /index.html`.
