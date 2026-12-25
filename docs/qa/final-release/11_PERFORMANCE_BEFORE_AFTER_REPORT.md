# 11. Performance Before & After Report
## ADHYA FANCY GENERAL STORE

| Metric | Initial Baseline (Before Performance Engineering) | Final Production State |
|---|---|---|
| **Vercel Homepage `/` TTFB (1 user)** | `914.6 ms` (empty 8.9 KB client shell) | **`304–374 ms`** (20.1 KB ISR pre-rendered HTML, `x-vercel-cache: HIT`) |
| **Vercel Homepage `/` (50 concurrent)** | Uncached client shell | **`50/50 (0% err)`**, P50 `670.3 ms`, **`26.56 RPS`** |
| **Blocking Startup API Calls (Anonymous)** | `5` cross-continent calls + `1` broken `127.0.0.1:8000` script | **`0` blocking calls** (ISR hydrated + zero `401` background calls) |
| **FastAPI `/api/v1/bff/storefront` Server Time** | `1,307.7 ms` cold | **`7.2 ms` cached** (`Server-Timing: app;dur=7.2`) |
| **FastAPI `/api/v1/products` Server Time** | `1,340.8 ms` cold | **`4.3 ms` cached** |
| **PostgreSQL `EXPLAIN ANALYZE` Queries** | `0.061 ms – 0.424 ms` | `0.061 ms – 0.424 ms` (indexed) |
| **Static & Uploaded Image Caching** | None / ephemeral 404 | `public, max-age=31536000, immutable` (Vercel CDN + DB-backed `stored_media`) |
| **Shared JS Bundle Size** | `103 kB` | `103 kB` (`46/46` routes compiled) |

*Note: Automated Lighthouse CLI Core Web Vitals (LCP/INP/CLS) remain `BLOCKED` in this local environment without headless Chrome Lighthouse CLI; real HTTP TTFB, server-timing, and concurrency numbers are reported verbatim above.*
