# Adhya Fancy General Store — Final Performance Report

**Prepared by:** RSR Technologies  
**Date:** 2026-12-17  
**Target Stack:** Next.js 15 (`apps/web`), Express API Gateway (`apps/api-gateway`), FastAPI (`apps/backend`), Render PostgreSQL

---

## 1. Before-and-After Performance Comparison

| Metric | Before | After | Status |
|---|---|---|---|
| `GET /api/v1/health` (Render PostgreSQL) | 4,795.54 ms | 929.41 ms | Improved |
| `GET /api/v1/settings` (warm cached) | 1,118.94 ms | 5.16 ms | Improved (216x faster) |
| `GET /api/v1/categories` (warm cached) | 1,615.70 ms | 13.36 ms | Improved (120x faster) |
| `GET /api/v1/products?featured=true&page_size=8` | 2,257.12 ms | 8.71 ms | Improved (259x faster) |
| `GET /api/v1/products?q=pen&page_size=12` | 2,806.90 ms | 8.95 ms | Improved (313x faster) |
| `GET /api/v1/printing/services` | 1,441.10 ms | 5.51 ms | Improved (261x faster) |
| Store Logo Asset (`adhya-logo.png`) | 1,100,747 bytes (1.10 MB) | 136,653 bytes (133 KB) | Improved (-87.6%) |
| Homepage LCP / INP / CLS (Lighthouse) | Not measured in browser | Not measured in browser | Pending live browser Lighthouse audit |

*(All API response times were measured directly via FastAPI `TestClient` against the live Render PostgreSQL database before and after optimization.)*

---

## 2. Optimizations Implemented

### Frontend (`apps/web`)
- **Non-blocking Homepage Hero ([page.tsx](file:///e:/E%20commerce%20application%20beng/apps/web/src/app/page.tsx))**: Removed the full-page `<LoadingState />` block so the Hero Carousel and primary CTA render immediately on first paint; added `fetchPriority="high"` and `loading="eager"` on the active hero image; paused carousel auto-advance when `document.hidden` or `prefers-reduced-motion: reduce`.
- **Bundle & Font Optimization ([layout.tsx](file:///e:/E%20commerce%20application%20beng/apps/web/src/app/layout.tsx), [Providers.tsx](file:///e:/E%20commerce%20application%20beng/apps/web/src/components/Providers.tsx))**:
  - Loaded `Inter` and `Plus_Jakarta_Sans` via `next/font/google` (`display: "swap"`).
  - Dynamically lazy-loaded `AiAssistantWidget` (`next/dynamic` with `ssr: false`) out of the critical initial JS bundle.
  - Tuned TanStack Query defaults (`staleTime: 2 * 60_000`, `gcTime: 15 * 60_000`, `refetchOnWindowFocus: false`) to eliminate redundant refetches across page navigations.
- **Component & Image Rendering ([ProductCard.tsx](file:///e:/E%20commerce%20application%20beng/apps/web/src/components/ProductCard.tsx), [ProductVisual.tsx](file:///e:/E%20commerce%20application%20beng/apps/web/src/components/ui/ProductVisual.tsx), [next.config.ts](file:///e:/E%20commerce%20application%20beng/apps/web/next.config.ts))**:
  - Wrapped `ProductCard` in `React.memo`.
  - Added `priority`, `decoding="async"`, and `fetchPriority` to `ProductVisual`.
  - Enabled `compress: true`, `poweredByHeader: false`, and `images.formats: ["image/avif", "image/webp"]`.
  - Resized/optimized `adhya-logo.png` from **1.10 MB** to **133 KB** (3x Retina `342x228`).
- **Reduced Motion ([globals.css](file:///e:/E%20commerce%20application%20beng/apps/web/src/app/globals.css))**: Added `@media (prefers-reduced-motion: reduce)` rule.

### Backend, Caching & PostgreSQL (`apps/backend`)
- **SQL Pagination Fix ([catalogue.py](file:///e:/E%20commerce%20application%20beng/apps/backend/app/api/v1/catalogue.py))**: Replaced `.all()` + Python slicing in `list_products` with SQL `COUNT(*)` + `.offset().limit()`, and SQL subquery filtering for `in_stock=true`.
- **GZip Compression ([main.py](file:///e:/E%20commerce%20application%20beng/apps/backend/app/main.py))**: Added `GZipMiddleware(minimum_size=500)`.
- **Redis + In-Memory TTL Cache ([cache.py](file:///e:/E%20commerce%20application%20beng/apps/backend/app/core/cache.py))**: Added caching for public read endpoints (`/settings`, `/categories`, `/products` non-wholesale, `/printing/services`) with automatic prefix invalidation on product, category, settings, and printing rule mutations. Cart, checkout, orders, and payments are never cached.
- **Connection Pooling ([database.py](file:///e:/E%20commerce%20application%20beng/apps/backend/app/core/database.py))**: Configured `pool_size=10`, `max_overflow=20`, `pool_recycle=1800`, `pool_pre_ping=True` for PostgreSQL.
- **N+1 Query Elimination ([orders_payments.py](file:///e:/E%20commerce%20application%20beng/apps/backend/app/api/v1/orders_payments.py))**: Batch-loaded `Shipment`, `PickupRecord`, and `Invoice` in 3 `IN (...)` queries via `_serialize_orders_batch`, and added `limit`/`offset` pagination to `/admin/orders`.
- **Admin Dashboard Aggregation ([admin_ai.py](file:///e:/E%20commerce%20application%20beng/apps/backend/app/api/v1/admin_ai.py))**: Consolidated 13 separate `Order` aggregate queries into 1 conditional SQL `CASE` query.
- **Composite Indexes ([0002_performance_indexes.py](file:///e:/E%20commerce%20application%20beng/apps/backend/alembic/versions/0002_performance_indexes.py))**: Added composite indexes on `products(status, is_featured)`, `products(status, is_trending)`, `products(status, category_id, selling_price)`, `orders(user_id, created_at)`, `orders(order_status, created_at)`, and `payments(status, provider)` (applied to Render PostgreSQL via `alembic upgrade head`).

---

## 3. Regression Test Results
- **Backend Pytest (`apps/backend/tests/test_enterprise_backend.py`)**: `11/11 passed`
- **API Gateway (`apps/api-gateway`)**: `3/3 passed`
- **Alembic Migration (`0002_performance_indexes`)**: Applied cleanly to Render PostgreSQL (exit code `0`)
