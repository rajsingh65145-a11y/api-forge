# APIForge — Performance Audit

## 1. Measured Frontend Bundle Optimization

Implemented route-level code splitting via `React.lazy()` and `Suspense` in `src/App.tsx` for secondary routes (`CollectionsPage`, `HistoryPage`, `EnvironmentsPage`, `SettingsPage`), keeping `WorkspacePage` eager.

### Before (`npm run build` on `staging` `24341f1`)
- Single JS bundle: `dist/assets/index-CB0kwj2h.js` — **`374.55 kB`** (`111.63 kB` gzipped)
- Single CSS bundle: `dist/assets/index-Cp_lElRb.css` — **`41.92 kB`** (`6.35 kB` gzipped)

### After (`npm run build` on `prod-readiness`)
- Main entry JS: `dist/assets/index-DI5jUip0.js` — **`356.04 kB`** (`108.31 kB` gzipped) (**-18.51 kB** initial JS)
- Main entry CSS: `dist/assets/index-CQf5Vn5l.css` — **`35.35 kB`** (`5.74 kB` gzipped) (**-6.57 kB** initial CSS)
- Split route chunks loaded on demand:
  - `CollectionsPage`: `10.73 kB` JS (`3.32 kB` gzip) + `2.32 kB` CSS
  - `EnvironmentsPage`: `5.81 kB` JS (`1.93 kB` gzip) + `2.68 kB` CSS
  - `HistoryPage`: `3.89 kB` JS (`1.53 kB` gzip) + `1.58 kB` CSS
  - `SettingsPage`: `2.03 kB` JS (`0.74 kB` gzip)

---

## 2. Backend N+1 Hydration Elimination

### Before
- `AppContext.refreshCollections()` executed `1 + N` HTTP/DB requests (`GET /collections` + `N × GET /collections/:id`).
- `AppContext.refreshEnvironments()` executed `1 + M` HTTP/DB requests (`GET /environments` + `M × GET /environments/:id`).

### After
- Added `?include=details` support to `GET /api/v1/collections` and `GET /api/v1/environments`.
- `AppContext.tsx` now fetches all collections with folders/requests in **1 request** and all environments with decrypted variables in **1 request** (plus `/environments/active` and `/history`), reducing bootstrap roundtrips from `4 + N + M` to a constant **4 requests**.

---

## 3. Resource & Latency Safeguards
- **Execution Engine**: Upstream timeout capped at `30,000 ms`; response body streamed with `5 MB` cap (`413` if exceeded); max `5` redirect hops.
- **History Storage**: Request/response bodies truncated at `64 KB`; `GET /api/v1/history` uses DB-level pagination (`limit` max `100`) and indexed filters.
- **Environment Variable Sync**: `350 ms` debounce in `AppContext.tsx` prevents per-keystroke API storms.
