# Adhya Fancy General Store — Initial Performance Audit

**Date:** 2026-12-16  
**Environment:** Next.js 15 (`apps/web`), FastAPI (`apps/backend`), Render PostgreSQL (`oregon-postgres.render.com`)

---

## 1. Measured Baseline (Before Optimization)

### Backend API Latency & Payload Size (Measured via FastAPI TestClient → Render PostgreSQL)
| Endpoint | Status | Response Time | Uncompressed Payload |
|---|---|---|---|
| `GET /api/v1/health` | 200 | 4,795.54 ms (cold pool) | 38 bytes |
| `GET /api/v1/settings` | 200 | 1,118.94 ms | 1,445 bytes |
| `GET /api/v1/categories` | 200 | 1,615.70 ms | 30,335 bytes |
| `GET /api/v1/products?featured=true&page_size=8` | 200 | 2,257.12 ms | 14,529 bytes |
| `GET /api/v1/products?q=pen&page_size=12` | 200 | 2,806.90 ms | 17,988 bytes |
| `GET /api/v1/printing/services` | 200 | 1,441.10 ms | 2,696 bytes |

### Static Asset & Frontend Findings
- **Oversized Logo Asset**: `apps/web/public/images/adhya-logo.png` is **1,100,747 bytes (~1.10 MB)** loaded on every page in `Navbar.tsx` with `priority`.
- **Homepage Render Blocking**: `apps/web/src/app/page.tsx` blocks the entire page (including the static Hero Carousel) behind `<LoadingState />` until `/bff/storefront` completes.
- **Eager Global Widget**: `AiAssistantWidget` is imported eagerly in `apps/web/src/app/layout.tsx`, adding unnecessary JS to initial page load.
- **React Query Defaults**: `staleTime: 30_000` with default `refetchOnWindowFocus: true` causes redundant refetches of `/settings` and `/categories`.

---

## 2. Root-Cause Bottlenecks Identified

1. **Unbounded Product Query (`catalogue.py:404`)**: `list_products` executes `.all()` across all matching `Product` rows (with `selectinload` for images, variants, category, brand) and slices in Python instead of SQL `COUNT` + `OFFSET`/`LIMIT`.
2. **Missing Response Compression (`main.py`)**: No `GZipMiddleware`, causing 30 KB+ JSON responses (e.g. `/categories`) to transfer uncompressed.
3. **No Server-Side Caching for Public Read Endpoints**: Every request to `/settings`, `/categories`, `/products`, and `/printing/services` incurs a full cross-region PostgreSQL round-trip (1.1s–2.8s).
4. **N+1 Queries in Orders (`orders_payments.py`)**: `_serialize_order` executes 3 separate SQL queries (`Shipment`, `PickupRecord`, `Invoice`) per order.
5. **Multiple Separate Aggregate Queries in Admin Dashboard (`admin_ai.py`)**: `GET /admin/dashboard` runs 12+ separate `SELECT` queries instead of a single conditional `CASE` aggregation query.
6. **Missing Composite Indexes**: `products` and `orders` lack composite indexes for common filter/sort patterns (`(status, is_featured)`, `(status, category_id, selling_price)`, `(user_id, created_at)`).
