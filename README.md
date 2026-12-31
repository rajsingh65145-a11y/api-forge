# APIForge

**Build. Test. Explore.**

APIForge is a full-stack API development and testing platform built with React, TypeScript, Vite, Node.js, Express, Prisma, and PostgreSQL.

---

## Key Features

- **Server-Side API Execution Engine**: Executes `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD`, and `OPTIONS` requests with custom headers, query parameters, `none`/`json`/`raw`/`form-data` bodies, and Bearer/Basic/API Key auth.
- **SSRF-Protected Transport**: Blocks localhost, private IPv4/IPv6 ranges, link-local/cloud metadata endpoints, unsafe ports, URL credentials, DNS rebinding, and redirect-based SSRF.
- **Collections & Folders**: Cloud-persisted collections, nested folders, saved requests, request duplication, and JSON import/export (`apiforge-collections` v1.0).
- **Environments & Encrypted Secrets**: Manage environments, active environment selection, `{{variable}}` placeholder resolution, and AES-256-GCM encryption at rest for secret variables.
- **Request History**: Automatic execution recording with sanitized headers, URLs, query parameters, and recursive JSON/form/raw body redaction, plus filtering, stats, and safe re-run support.
- **Authentication & Security**: HTTP-only JWT cookies with server-side logout revocation (`RevokedToken`), double-submit CSRF protection, strict CORS, and tiered rate limiting.
- **Safe LocalStorage Migration**: Idempotent per-user migration of legacy LocalStorage collections and environments on first sign-in.

---

## Screenshots

_Screenshots placeholder: add workspace, collections, history, and environments screenshots here._

---

## Technology Stack

- **Frontend**: React 19, TypeScript, Vite 6, React Router 7, Lucide React
- **Backend**: Node.js, Express 4, TypeScript, Zod, Helmet, CORS, `express-rate-limit`, `bcrypt`, `jsonwebtoken`
- **Database**: PostgreSQL, Prisma ORM 6
- **Testing**: Vitest, React Testing Library, Supertest

---

## Architecture Overview

```text
React + Vite (Browser)
  │  HTTP-only Cookie (apiforge_token) + X-CSRF-Token
  ▼
Express API (/api/v1)
  ├─ Request ID & Structured JSON Logger
  ├─ CORS + Helmet + Rate Limiters + CSRF Middleware
  ├─ Auth / Collections / Folders / Requests / History / Environments
  └─ Execution Engine (DNS-pinned HTTP/HTTPS + SSRF Guard)
  │
  ▼
PostgreSQL (Prisma ORM)
```

---

## Project Structure

```text
api-forge/
├── docs/                  # Backend, database, env, deployment, and checklist docs
├── server/                # Express + TypeScript + Prisma backend
│   ├── prisma/            # Prisma schema and migrations
│   ├── src/
│   │   ├── config/        # Zod-validated environment configuration
│   │   ├── controllers/   # Thin HTTP request handlers
│   │   ├── lib/           # Prisma client singleton
│   │   ├── middleware/    # Auth, CSRF, rate limit, request ID, logger, errors
│   │   ├── routes/        # Versioned /api/v1 route definitions
│   │   ├── services/      # Business logic & SSRF-safe execution engine
│   │   ├── types/         # Auth & Express type extensions
│   │   ├── utils/         # JWT, encryption, SSRF, sanitization, variable resolver
│   │   ├── validators/    # Zod request schemas
│   │   ├── app.ts         # Express app factory
│   │   └── server.ts      # HTTP server & graceful shutdown
│   └── tests/             # Backend Vitest + Supertest suite
├── src/                   # React + TypeScript + Vite frontend
│   ├── components/        # Auth, layout, common, and workspace UI
│   ├── context/           # AuthContext and AppContext
│   ├── hooks/             # LocalStorage hook
│   ├── pages/             # Workspace, Collections, History, Environments, Settings
│   ├── services/          # apiClient and httpClient
│   ├── tests/             # Frontend Vitest + RTL suite
│   ├── types/             # Frontend TypeScript interfaces
│   └── utils/             # Request utils, transfer, LocalStorage migration
├── .env.example           # Frontend environment variable template
├── package.json           # Frontend scripts and dependencies
└── vercel.json            # SPA rewrite configuration
```

---

## Prerequisites

- **Node.js** 20+ (tested on Node v26.4.0) and **npm**
- **PostgreSQL** 14+ (or Docker running a PostgreSQL 17 container)

---

## Local Development Setup

### 1. Configure Environment Variables

Frontend (root):
```bash
cp .env.example .env
```

Backend (`server/`):
```bash
cp server/.env.example server/.env
```
Update `DATABASE_URL`, `JWT_SECRET` (32+ chars), and `ENVIRONMENT_ENCRYPTION_KEY` (64 hex chars) in `server/.env`. See [docs/ENVIRONMENT.md](docs/ENVIRONMENT.md).

### 2. Install Dependencies

```bash
# Root (frontend)
npm install

# Backend
cd server
npm install
```

### 3. Database Setup & Prisma Migrations

Ensure PostgreSQL is running and the `apiforge` database exists:
```bash
cd server
npx prisma validate
npx prisma generate
npx prisma migrate dev
```

### 4. Run Frontend and Backend

In two terminals:
```bash
# Terminal 1 — Backend (http://localhost:4000)
cd server
npm run dev

# Terminal 2 — Frontend (http://localhost:5173)
npm run dev
```

---

## Testing & Production Build Commands

### Frontend (from project root)
```bash
npm run typecheck   # TypeScript check
npm test            # Vitest + React Testing Library
npm run build       # tsc -b && vite build -> dist/
```

### Backend (from `server/`)
```bash
npm run typecheck   # tsc --noEmit
npm run lint        # ESLint
npm test            # Vitest + Supertest
npx prisma validate # Validate Prisma schema
npm run build       # Compile TypeScript -> dist/
npm start           # Run compiled server
```

---

## Security Features

- **HTTP-only JWT Cookies + Revocation**: `apiforge_token` is never stored in LocalStorage; logout revokes the token `jti` in PostgreSQL (`RevokedToken`).
- **CSRF Protection**: Double-submit cookie (`apiforge_csrf`) + `X-CSRF-Token` header verified with `crypto.timingSafeEqual`.
- **SSRF Protection**: Protocol/port/credential checks, IPv4/IPv6 private & metadata CIDR blocking, DNS pinning, and per-hop redirect revalidation.
- **Secret Encryption**: Secret environment variables encrypted at rest using AES-256-GCM (`enc:v1:`).
- **History Sanitization**: Redacts sensitive headers, URL params, and nested JSON/form/raw body secrets before persistence.

---

## Current Limitations

- `RevokedToken` rows accumulate until pruned by a scheduled cleanup job (`DELETE FROM "RevokedToken" WHERE "expiresAt" < NOW()`).
- Rate limiting uses `express-rate-limit`'s in-memory store (single-instance scope).
- Nested folder UI, secret variable UI toggle, and paginated history/stats UI controls are wired in `AppContext` but not yet exposed in the existing frontend UI.
- Collection export/import operates on `ApiCollection` JSON without exporting decrypted environment secrets.
