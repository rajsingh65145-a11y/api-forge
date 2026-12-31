# APIForge — Production Readiness Audit

**Branch**: `prod-readiness` (branched from tested `staging` commit `2e10bad`)  
**Audit Scope**: Full-stack codebase (`src/`, `server/`), Prisma schema & migrations, security controls, performance, tests, and `$0/month` hosting architecture.

---

## 1. Executive Summary

APIForge's core application security (HTTP-only JWT cookies, `RevokedToken` logout invalidation, double-submit CSRF, DNS-pinned SSRF protection, AES-256-GCM secret encryption, and recursive history sanitization) is well-implemented and verified by 68 backend tests and 7 frontend tests. However, **infrastructure limitations on Render Free PostgreSQL (30-day expiry)**, **missing React ErrorBoundary**, **N+1 bootstrap API hydration**, **lack of `RevokedToken` pruning**, and **eagerly bundled frontend routes** must be addressed before production readiness.

---

## 2. Detailed Findings

### Critical / Infrastructure Blockers

#### F-01: Staging PostgreSQL Expires in 30 Days & Has No Automated Backups
- **Severity**: **Critical** (Infrastructure)
- **Impact**: `apiforge-staging-db` on Render Free expires on **January 30, 2027**, after which all user data is deleted unless upgraded to a paid plan (`$6+/mo`).
- **Evidence**: Render dashboard banner observed during Phase 8.4B provisioning; Render Free PostgreSQL docs.
- **Recommended Solution**: Evaluate permanent `$0/month` PostgreSQL alternatives (e.g., **Neon Free** or **Supabase Free** — no 30-day expiry, with documented storage/compute/pause limits) and establish a `pg_dump` backup/restore procedure in `docs/PRODUCTION_DATABASE_STRATEGY.md`.
- **Complexity**: Medium (operational/documentation; no code rewrite required).

#### F-02: Render Free Web Service 15-Minute Idle Spin-Down
- **Severity**: **High** (Infrastructure)
- **Impact**: First request after 15 minutes of inactivity incurs a ~30–60s cold start, which can cause initial `/auth/me` or `/requests/execute` timeouts on the client.
- **Evidence**: Render Free Web Service specification (`750` free instance hours/month, 15-min idle spin-down).
- **Recommended Solution**: Document honestly as a `$0/month` free-tier limitation (cannot be eliminated at `$0` on Render without paid Starter `$7/mo`), and ensure `apiClient.ts` handles transient timeouts gracefully with clear user-facing retry messages.
- **Complexity**: Low.

---

### High-Priority Application Findings

#### F-03: Missing React Error Boundary
- **Severity**: **High**
- **Impact**: An unexpected runtime error in any workspace, collection, history, or environment component crashes the entire React tree to a blank screen with no recovery UI.
- **Evidence**: Inspected `src/main.tsx` and `src/App.tsx`; no `ErrorBoundary` component exists.
- **Recommended Solution**: Implement a reusable `ErrorBoundary` wrapping `AuthenticatedApp` and page routes, preserving APIForge's dark theme and offering a safe reload/reset action without exposing stack traces.
- **Complexity**: Low.

#### F-04: N+1 API & Database Queries on Frontend Bootstrap
- **Severity**: **High** (Performance)
- **Impact**: `AppContext.tsx` calls `GET /collections` followed by `N` parallel `GET /collections/:id` requests, and `GET /environments` followed by `N` parallel `GET /environments/:id` requests on every page load or refresh.
- **Evidence**: `src/context/AppContext.tsx` lines 250–282 (`refreshCollections`, `refreshEnvironments`).
- **Recommended Solution**: Support `?include=details` on `GET /api/v1/collections` and `GET /api/v1/environments` (returning folders/requests and decrypted variables in 1 query each) and update `AppContext.tsx` to use single-request hydration.
- **Complexity**: Medium.

#### F-05: Unbounded `RevokedToken` Table Growth
- **Severity**: **Medium–High** (Database Reliability)
- **Impact**: Every logout inserts a row into `RevokedToken`, and expired rows (`expiresAt < NOW()`) are never pruned automatically.
- **Evidence**: `server/prisma/schema.prisma` (`RevokedToken` model) and `server/src/controllers/auth.controller.ts` (`logout`).
- **Recommended Solution**: Add a lightweight, non-blocking periodic cleanup task in `server.ts` (e.g., every 6 hours with `.unref()`) running `prisma.revokedToken.deleteMany({ where: { expiresAt: { lt: new Date() } } })`.
- **Complexity**: Low.

---

### Medium-Priority Findings

#### F-06: Eagerly Bundled Frontend Route Pages
- **Severity**: **Medium** (Performance)
- **Impact**: All 5 pages (`WorkspacePage`, `CollectionsPage`, `HistoryPage`, `EnvironmentsPage`, `SettingsPage`) load in a single `374.55 kB` JS bundle (`111.63 kB` gzipped) even when viewing only `AuthScreen` or Workspace.
- **Evidence**: `src/App.tsx` static imports; `npm run build` output (`dist/assets/index-*.js`).
- **Recommended Solution**: Use `React.lazy()` and `Suspense` for secondary routes (`/collections`, `/history`, `/environments`, `/settings`) and measure before/after chunk sizes.
- **Complexity**: Low.

#### F-07: Silent Error Swallowing in Several Async `AppContext` Mutations
- **Severity**: **Medium** (Reliability / UX)
- **Impact**: `setActiveEnvironmentId`, `deleteCollection`, `deleteFolder`, `deleteSavedRequest`, `deleteHistoryEntry`, `clearHistory`, and `syncEnvironmentVariables` either swallow errors or leave callers unhandled on network failure.
- **Evidence**: `src/context/AppContext.tsx` (`setActiveEnvironmentId` empty `catch {}`, `syncEnvironmentVariables` silent `catch {}`).
- **Recommended Solution**: Surface a lightweight `syncError` state or return `ActionResult` consistently so failed mutations can be reported cleanly without breaking optimistic UI.
- **Complexity**: Low–Medium.

#### F-08: In-Memory Rate Limiter Store
- **Severity**: **Medium** (Scalability)
- **Impact**: `express-rate-limit` uses default `MemoryStore`; counters reset on Render instance restart/spin-down and are not shared across multiple horizontal instances.
- **Evidence**: `server/src/middleware/rateLimiter.ts`.
- **Recommended Solution**: Acceptable for single-instance `$0` free-tier deployment; document Redis/external store requirement before horizontal scaling.
- **Complexity**: Low (documentation; no paid Redis dependency added).

#### F-09: Frontend Test Coverage Gaps
- **Severity**: **Medium** (QA)
- **Impact**: Frontend has 7 tests covering `apiClient`, `AuthContext`, `localStorageMigration`, `httpClient`, and `AppContext` basic persistence, but lacks component tests for `AuthScreen`, `ErrorBoundary`, `RequestBuilder` variable resolution, and `HistoryPage` filtering.
- **Evidence**: `src/tests/` directory (`3` test files, `7` tests).
- **Recommended Solution**: Add focused Vitest + React Testing Library tests for `AuthScreen`, `ErrorBoundary`, `RequestBuilder` / `ResponseViewer` error states, and `HistoryPage`.
- **Complexity**: Medium.

---

### Verified Low-Risk / Passing Controls
- **XSS**: Zero occurrences of `dangerouslySetInnerHTML`, `eval(`, or `innerHTML` in `src/`.
- **SSRF**: `urlSecurity.ts` + `requestExecution.service.ts` enforce protocol, port, credentials, IPv4/IPv6 CIDR, DNS pinning, socket `remoteAddress` check, redirect revalidation, `5 MB` response cap, and `30s` max timeout.
- **Secrets**: `ENVIRONMENT_ENCRYPTION_KEY` (AES-256-GCM with random 12-byte IV) and `historySanitizer.ts` (recursive JSON + form + raw redaction) are verified by automated tests and live staging smoke tests.
- **Ownership**: All user-owned Prisma queries scope by `userId: req.user.id` and return `404` on cross-user access.
