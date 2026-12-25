# 09. Performance Test Report
## ADHYA FANCY GENERAL STORE — Independent QA Audit

- **Measurement Basis**: Live read-only HTTP latency & concurrency measurements on Vercel Edge (`https://adhya-fancy-and-general-store.vercel.app`) and Render FastAPI (`https://e-commerce-platform-application-uzj0.onrender.com`), plus read-only PostgreSQL `EXPLAIN ANALYZE` on `ecom_db_x6ui`.

## 1. Live Vercel Edge & Route Latency (Read-Only Audit, 2026-12-25)

| Route | HTTP Status | Measured TTFB/Load | Cache Status |
|---|---:|---:|---|
| `/` (ISR Storefront) | 200 | `304.2 ms` (single) / `373.8 ms` (bench) | `x-vercel-cache: HIT` |
| `/products` | 200 | `101.2 ms` | Edge |
| `/printing` | 200 | `134.2 ms` | Edge |
| `/customization` | 200 | `100.7 ms` | Edge |
| `/wholesale` | 200 | `130.9 ms` | Edge |
| `/contact` | 200 | `91.1 ms` | Edge |
| `/auth` | 200 | `93.2 ms` | Edge |
| `/admin` | 200 | `97.7 ms` | Edge |
| `/categories/stationery-writing-materials` | 200 | `427.7 ms` | Dynamic SSR |
| `/cart` | 200 | `626.7 ms` | Edge |
| `/wishlist` | 200 | `537.1 ms` | Edge |
| `/media/product-images/.../page_053.webp` | 200 | `133 KB` | `public, max-age=31536000, immutable` |

## 2. Backend Server-Side Timing & PostgreSQL Query Performance
- **FastAPI `Server-Timing` (`app;dur`)**:
  - `GET /api/v1/bff/storefront`: `81.3 ms` cold → **`7.2 ms` cached**
  - `GET /api/v1/products?page=1&page_size=24`: `31.2 ms` cold → **`4.3 ms` cached**
  - `GET /api/v1/categories`: **`3.6 ms` cached**
  - `GET /api/v1/settings`: **`1.2 ms` cached**
- **PostgreSQL `EXPLAIN ANALYZE` (`ecom_db_x6ui`)**: All 6 audited queries execute in **`0.061 ms – 0.424 ms`**.
- **Next.js Bundle Size**: Shared First Load JS = `103 kB`; Homepage `/` = `130 kB`; Admin `/admin` = `140 kB`.

## 3. Controlled Concurrency Measurements

| Target | Concurrency | Success | Error % | Avg | P50 | P95 | RPS |
|---|---:|---:|---:|---:|---:|---:|---:|
| Vercel Edge `/` | 1 | 1/1 | 0.0% | `373.8 ms` | `373.8 ms` | `373.8 ms` | `2.58` |
| Vercel Edge `/` | 10 | 10/10 | 0.0% | `624.4 ms` | `608.1 ms` | `1,592.9 ms` | `6.27` |
| Vercel Edge `/` | 50 | 50/50 | 0.0% | `713.7 ms` | `670.3 ms` | `1,275.0 ms` | `26.56` |
| Render `/bff/storefront` | 10 | 10/10 | 0.0% | `874.4 ms` | `725.7 ms` | `1,379.0 ms` | `7.23` |
| Render `/bff/storefront` | 50 | 50/50 | 0.0% | `2,339.2 ms` | `2,502.8 ms` | `3,563.3 ms` | `13.38` |

## 4. Remaining Performance Bottlenecks
1. **Unnecessary 401 Network Calls (`BUG-026`)**: Unauthenticated loads fire `2x /customers/wishlist -> 401` and `/wholesale` fires `/b2b/quotations -> 401`.
2. **Render Oregon Region RTT (`~700 ms`) & Free-Tier Cold Start Risk (~40–60s)**: While ISR shields `/` from cold starts, interactive authenticated endpoints (login, cart, checkout, admin) still pay India ↔ Oregon RTT and sleep wake-up latency until upgraded to an always-on Singapore/Mumbai instance.
3. **Lighthouse Core Web Vitals (LCP/INP/CLS)**: Marked `BLOCKED` for automated Lighthouse CLI (no headless Chrome Lighthouse runner installed in environment); layout stability and load speeds verified via real browser walkthrough and HTTP timings.
