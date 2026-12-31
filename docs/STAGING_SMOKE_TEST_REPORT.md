# APIForge — Staging Smoke Test Report (Phase 8.4B)

**Environment**: Staging (`staging` branch)  
**Frontend URL**: `https://api-forge-git-staging-rajsingh65145-2123s-projects.vercel.app` (Vercel Hobby)  
**Backend URL**: `https://apiforge-staging-api.onrender.com` (Render Free, Singapore)  
**Database**: `apiforge-staging-db` / `apiforge_staging` (Render Managed PostgreSQL Free, Singapore, expires **January 30, 2027**)

---

## 1. Deployment Verification

- **Database**: `apiforge-staging-db` is `available` (PostgreSQL 18, Free `$0/mo`).
- **Migrations**: All 5 Prisma migrations applied cleanly via `npx prisma migrate deploy`.
- **Backend Health & Readiness**:
  - `GET /api/v1/health` → `200 OK`
  - `GET /api/v1/health/ready` → `200 OK` (`database: "connected"`)
- **Frontend Proxy (Option A)**:
  - `vercel.json` rewrites `/api/v1/*` to `https://apiforge-staging-api.onrender.com/api/v1/$1` before the SPA fallback.
  - `VITE_API_URL=/api/v1` configured for Vercel **Preview**.

---

## 2. Smoke Test Cases & Results

| # | Test Case | Status | Verification Summary |
|---|---|---|---|
| 1 | Frontend-to-backend proxy & SPA routing | **PASS** | App loaded (`200 OK`), `/collections`, `/history`, `/environments`, `/settings` navigated & reloaded cleanly without 404. |
| 2 | Registration, login, session restore, logout | **PASS** | Registered temporary users via UI & API (`201`), refreshed browser (`/auth/me -> 200`), signed out (`200`), verified `/auth/me -> 401` after sign-out. |
| 3 | Cookie flags, JWT revocation & CSRF | **PASS** | `apiforge_token` has `HttpOnly`, `Secure`, `SameSite=Strict`; reusing logged-out JWT returned `401`; mutating request without `X-CSRF-Token` returned `403`; untrusted CORS origin returned `403`. |
| 4 | Collections, folders & saved requests CRUD | **PASS** | Created collection (`201`), folder (`201`), saved request (`201`), and duplicated request (`201`). |
| 5 | Cross-user ownership isolation | **PASS** | User B received `404` when attempting to read/delete User A's collection, folder, or saved request. |
| 6 | Environment CRUD & encrypted secrets | **PASS** | Created environment (`201`), created `isSecret: true` variable (`201`), retrieved decrypted value for authorized owner, set active environment (`200`). |
| 7 | Environment variable persistence & substitution | **PASS** | After fixing `kv-...` debounce/reconciliation bug (`24341f1`), `BASE_URL` persisted across page reload and `GET {{BASE_URL}}/posts/1` resolved & executed (`200 OK`). |
| 8 | GET & POST request execution | **PASS** | Executed `GET /posts/1` (`200`) and `POST /posts` (`201`) via `/api/v1/requests/execute`. |
| 9 | SSRF protection | **PASS** | `http://127.0.0.1:4000/api/v1/health` and `http://169.254.169.254/latest/meta-data/` both blocked with `403` and displayed security error in `ResponseViewer`. |
| 10 | History recording, sanitization & deletion | **PASS** | Executed requests recorded in PostgreSQL; `password`, `apiKey`, and `Bearer` tokens redacted; `requiresAuthReentry: true` verified; history cleared cleanly. |
| 11 | Browser `localStorage` JWT check | **INDIRECT PASS** | Browser worker sandbox blocks direct `localStorage` reads; verified register/login responses return no JWT in body and authenticated requests send no `Authorization` header (HttpOnly cookie only). |
| 12 | Browser console & network health | **PASS** | Zero uncaught JS console errors; zero unexpected 4xx/5xx network errors after `24341f1`. |

---

## 3. Bugs Discovered & Fixed During Smoke Testing

- **Bug**: Adding a new variable in `/environments` created a temporary client ID (`kv-...`) in React state while `KeyValueTable` triggered `updateEnvironmentVariables` on every keystroke, causing `PATCH /api/v1/environments/:id/variables/kv-...` to fail with `404` and wipe the draft row.
- **Fix** (`24341f1` on `staging` in [src/context/AppContext.tsx](file:///c:/Users/DELL/Documents/api-forge/src/context/AppContext.tsx)): Added `350ms` per-environment debounced sync (`syncEnvironmentVariables`) that reconciles local draft rows against authoritative backend variables by `id` or `key`, creates missing variables via `POST`, updates changed ones via `PATCH`, and preserves unsaved empty-key drafts.

---

## 4. Remaining Limitations

- **Render Free Cold Starts**: `apiforge-staging-api` spins down after 15 minutes of inactivity (~30–60s cold start on first request).
- **Render Free PostgreSQL 30-Day Expiry**: `apiforge-staging-db` expires on **January 30, 2027** and does not include automated backups on the Free tier. Export backups manually via `pg_dump` before expiry.
- **Vercel Preview Deployment Protection**: External unauthenticated HTTP clients (outside a logged-in Vercel browser session) receive Vercel's SSO gate when hitting the Preview URL directly.

---

## 5. Final Staging Readiness Assessment

**STAGING READY (Approved for Staging Use on `$0/mo` Free Tier)**

All core authentication, CSRF, CORS, SSRF, secret encryption, collection/folder/request CRUD, environment variable substitution, and history sanitization flows are verified end-to-end on the live staging infrastructure. Production deployment should not proceed without user approval and paid/always-on infrastructure planning (especially database backups and eliminating 30-day DB expiry / 15-min cold starts).
