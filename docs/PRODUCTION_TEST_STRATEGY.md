# APIForge — Production Test Strategy

## 1. Test Pyramid & Scope

### Backend (`server/tests/` — Vitest + Supertest)
- `auth.test.ts` — Registration, bcrypt hashing, login, `/auth/me`, logout, validation errors.
- `security.test.ts` — Invalid/expired JWT (`401`), logout `RevokedToken` reuse (`401`), JWT `exp` duration matching `JWT_EXPIRES_IN`, CORS origin rejection (`403`), CSRF missing/mismatched/valid tokens (`403`/`201`), `Cache-Control: no-store` on `/auth/csrf`, brute-force auth rate limiting (`429`), oversized headers/body (`400`/`413`), `X-Request-Id` validation, `sanitizeLogPath`, 500 error logging, and `pruneExpiredRevokedTokens`.
- `urlSecurity.test.ts` & `requestExecution.test.ts` — Protocol/port/credential checks, IPv4/IPv6/metadata/decimal IP blocking, DNS rebinding pinning, redirect SSRF, timeouts (`504`), response size cap (`413`), all HTTP methods, auth precedence.
- `collections.test.ts` — Collections, nested folders, circular nesting prevention, safe folder deletion, saved requests, duplicate requests, cross-user `404` isolation, `?include=details`.
- `environments.test.ts` — Environment CRUD, AES-256-GCM encryption/tamper detection, active environment management, variable resolution, cross-user `404` isolation.
- `history.test.ts` — Automatic recording (2xx, non-2xx, timeout, network error), recursive JSON/form/raw sanitization, pagination/filters, stats, `requiresAuthReentry`, cross-user `404` isolation.
- `health.test.ts` — Liveness (`200`), readiness (`200` connected / `503` disconnected without leaking DB URLs).

### Frontend (`src/tests/` — Vitest + React Testing Library)
- `apiClientAndAuth.test.tsx` — `credentials: 'include'`, `401` handling, `/auth/me` session restore, logout, in-memory `/auth/csrf` fallback.
- `localStorageMigration.test.ts` — Per-user isolation, partial failure retry without duplicates, colliding name preservation, legacy key retention.
- `httpClientAndPersistence.test.tsx` — `/requests/execute` response mapping, `AppContext` collection & environment persistence, export secret stripping.
- `uiComponents.test.tsx` — `ErrorBoundary` crash recovery without stack leakage, `AuthScreen` mode switching & error display, `resolveRequestVariables`.

---

## 2. Verification Commands

```bash
# Frontend (root)
npm run typecheck
npm run build
npm test

# Backend (server/)
npm run build
npm run lint
npm test
npx prisma validate
```
