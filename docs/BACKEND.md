# Backend Architecture & Security Guide

The APIForge backend lives in `server/` and is built with **Node.js**, **Express**, **TypeScript**, **Zod**, and **Prisma ORM**.

---

## Modular Structure

- `src/config/env.ts` — Startup Zod validation for all environment variables.
- `src/lib/prisma.ts` — Singleton `PrismaClient` instance.
- `src/middleware/` — Cross-cutting request pipeline (`requestId`, `requestLogger`, `cors`, `csrf`, `rateLimiter`, `auth`, `validate`, `errorHandler`).
- `src/routes/` — Versioned `/api/v1` routers (`health`, `auth`, `collections`, `folders`, `requests`, `history`, `environments`).
- `src/controllers/` — Thin HTTP handlers extracting validated inputs and calling `sendSuccess`.
- `src/services/` — Business logic (`auth`, `collection`, `folder`, `savedRequest`, `requestExecution`, `history`, `environment`).
- `src/validators/` — Zod schemas for params, query strings, and request bodies.
- `src/utils/` — Pure/reusable helpers (`jwt`, `encryption`, `urlSecurity`, `historySanitizer`, `variableResolver`, `logger`, `appError`, `apiResponse`).

---

## Request Pipeline (`src/app.ts`)

```text
Incoming Request
  ├─ requestIdMiddleware (validates X-Request-Id or generates UUID)
  ├─ requestLogger (structured JSON access log on finish; test env skipped)
  ├─ helmet()
  ├─ cors() (strict CLIENT_URL allowlist, credentials: true)
  ├─ express.json({ limit: '1mb' }) & cookieParser()
  ├─ apiRateLimiter (300 req / 15 min per IP)
  ├─ requireCsrf (state-changing methods with auth cookie)
  ├─ /api/v1/* routes (authRateLimiter / executionRateLimiter / requireAuth / validate)
  └─ notFoundHandler -> errorHandler
```

---

## Authentication, JWT Revocation & CSRF

1. **Login / Register** (`POST /api/v1/auth/login`, `POST /api/v1/auth/register`):
   - Passwords are hashed with `bcrypt` (12 salt rounds).
   - Signs a JWT containing `{ sub, email, jti }` with `JWT_EXPIRES_IN` (default `1d`).
   - Sets HTTP-only `apiforge_token` cookie and readable `apiforge_csrf` cookie.
2. **Session Verification** (`requireAuth` in `src/middleware/auth.middleware.ts`):
   - Verifies JWT signature & expiration.
   - Checks `RevokedToken` table by `jti`; rejects revoked tokens with `401`.
   - Loads user from PostgreSQL; attaches `req.user`.
3. **Logout** (`POST /api/v1/auth/logout`):
   - Persists `{ jti, userId, expiresAt }` into `RevokedToken`.
   - Clears both `apiforge_token` and `apiforge_csrf` cookies.
4. **CSRF** (`src/middleware/csrf.middleware.ts`):
   - Enforced on `POST`, `PUT`, `PATCH`, `DELETE` when `apiforge_token` cookie is present (exempts `/auth/login` and `/auth/register`).
   - Compares `apiforge_csrf` cookie and `X-CSRF-Token` header via `crypto.timingSafeEqual`.
   - `GET /api/v1/auth/csrf` issues a fresh token with `Cache-Control: no-store`.

---

## Request Execution Engine & SSRF Protection

Handled by `POST /api/v1/requests/execute` (`requestExecution.service.ts` + `urlSecurity.ts`):

- **Methods**: `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD`, `OPTIONS`.
- **Body Types**: `none`, `json`, `raw`, `form-data` (uses Node `FormData` + `Request` for boundary generation).
- **Restricted Headers**: Blocks overriding `host`, `content-length`, `connection`, `keep-alive`, `transfer-encoding`, `te`, `trailer`, `upgrade`, `proxy-authorization`, `proxy-connection`, and `expect`.
- **SSRF Controls**:
  - Allows only `http:` and `https:`; rejects embedded URL credentials.
  - Blocks privileged ports (`< 1024` except `80`/`443`) and database/admin ports.
  - Blocks `localhost`, `.local`, `.internal`, cloud metadata hosts, IPv4 loopback/RFC1918/link-local/CGNAT/multicast/reserved, IPv6 loopback/ULA/link-local, and IPv4-mapped/NAT64 IPv6 bypasses.
  - Resolves DNS once via `dns.lookup(..., { all: true, verbatim: true })`, rejects if any returned IP is restricted, pins the validated IP(s) via custom `lookup`, preserves TLS SNI `servername`, and verifies `socket.remoteAddress` on connect.
  - Handles redirects manually (max `5` hops), re-validating every `Location` target and stripping sensitive headers on cross-origin redirects.
- **Limits**: Timeout `100..30000` ms (`504` on timeout); streaming response cap `5 MB` (`413` if exceeded).

---

## History Sanitization & Secret Encryption

- **History Sanitization** (`src/utils/historySanitizer.ts`):
  - Redacts sensitive request/response headers, URL query params, and `params` entries to `"[REDACTED]"`.
  - Stores only `authType`, never credentials.
  - Recursively sanitizes JSON bodies, URL-encoded forms, multipart entries, and conservatively redacts raw text; uses `[UNPARSABLE_BODY_REDACTED]` / `[BINARY_BODY_REDACTED]` fallbacks when needed; truncates bodies at `64 KB`.
- **Environment Variable Encryption** (`src/utils/encryption.ts`):
  - Variables with `isSecret: true` are encrypted with **AES-256-GCM** using `ENVIRONMENT_ENCRYPTION_KEY` (32-byte / 64-hex key) and a random 12-byte IV per write (`enc:v1:<iv>:<authTag>:<ciphertext>`).

---

## Observability, Health & Error Handling

- **Health Endpoints**:
  - `GET /api/v1/health` — Liveness (`200`, no DB dependency).
  - `GET /api/v1/health/ready` — Readiness (`200` if `SELECT 1` succeeds, `503` if DB is unreachable).
- **Rate Limiting** (`src/middleware/rateLimiter.ts`):
  - `apiRateLimiter`: 300 req / 15 min per IP.
  - `authRateLimiter`: 10 req / 15 min per IP (`/auth/register`, `/auth/login`).
  - `executionRateLimiter`: 60 req / 1 min per authenticated `req.user.id` (`/requests/execute`).
- **Error Handling** (`src/middleware/errorHandler.ts`):
  - Maps `AppError`, `ZodError`, JWT errors, Prisma `P2002`/`P2025`/`P2003`, malformed JSON, and `entity.too.large` (`413`).
  - Logs unhandled `500` errors with `requestId` to `stderr`; never returns stack traces to clients.
- **Graceful Shutdown** (`src/server.ts`):
  - Handles `SIGINT`, `SIGTERM`, `unhandledRejection`, and `uncaughtException` with `server.close()`, `prisma.$disconnect()`, and `SHUTDOWN_TIMEOUT_MS` force-exit timer.
