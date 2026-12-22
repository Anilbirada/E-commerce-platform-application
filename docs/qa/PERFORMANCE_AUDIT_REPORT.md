# Adhya Fancy General Store — Performance Audit Report

**Date:** 2026-12-22 | **Auditor:** Performance Engineering (RSR Technologies)

## Measured Before-and-After Benchmarks (Render PostgreSQL)
| Endpoint / Asset | Before | After | Improvement |
|---|---|---|---|
| `GET /api/v1/health` | 4,795.54 ms | 929.41 ms | 5.1x faster |
| `GET /api/v1/settings` (cached) | 1,118.94 ms | 5.16 ms | 216x faster |
| `GET /api/v1/categories` (cached) | 1,615.70 ms | 13.36 ms | 120x faster |
| `GET /api/v1/products?featured=true&page_size=8` | 2,257.12 ms | 8.71 ms | 259x faster |
| `GET /api/v1/products?q=pen&page_size=12` | 2,806.90 ms | 8.95 ms | 313x faster |
| `GET /api/v1/printing/services` | 1,441.10 ms | 5.51 ms | 261x faster |
| Store Logo (`adhya-logo.png`) | 1.10 MB | 133 KB | -87.6% |

## Key Optimizations Verified
- SQL `COUNT(*)` + `.offset().limit()` pagination in `catalogue.py`; 6 composite PostgreSQL indexes (`0002_performance_indexes`).
- `GZipMiddleware`, Redis/TTL cache with mutation invalidation, connection pooling (`pool_size=10, max_overflow=20, pool_recycle=1800, pool_timeout=30`).
- Batch-loaded `Shipment`/`PickupRecord`/`Invoice` eliminating N+1 queries; single conditional `CASE` query for Admin Dashboard KPIs.
- Non-blocking Homepage Hero, `next/font/google`, lazy-loaded `AiAssistantWidget`, `React.memo` on `ProductCard`, and Vercel same-origin WebP image delivery (`BUG-014` fix).
