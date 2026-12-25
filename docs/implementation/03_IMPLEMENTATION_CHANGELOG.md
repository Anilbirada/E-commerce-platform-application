# 03. Implementation Changelog
## ADHYA FANCY GENERAL STORE — Commit `89b076c` (`feature/ecommerce-platform`)

### Backend (`apps/backend`)
- `alembic/versions/0004_stored_media.py` *(new)*: Creates durable `stored_media` table and unique `ix_stored_media_storage_key` index.
- `app/models/media.py` *(new)* & `app/models/__init__.py`: Added `StoredMedia` SQLAlchemy model.
- `app/core/storage.py`: Persists uploaded files to PostgreSQL `stored_media` (with `db_mod.SessionLocal()` test isolation) + `load_stored_media()` DB-first loader.
- `app/core/security.py`: Added `sanitize_plain_text()` HTML/script sanitizer (`BUG-024`).
- `app/main.py`: Replaced ephemeral `StaticFiles` mount with DB-backed `GET /media/public/{storage_path:path}` & `GET /api/v1/media/public/{storage_path:path}` emitting `Cross-Origin-Resource-Policy: cross-origin` + `immutable` cache headers.
- `app/api/v1/cart_checkout.py`: Enforced stock availability on `add_to_cart`/`update_cart_item` and atomic conditional SQL `UPDATE` reservation in `place_order` (`BUG-018`).
- `app/api/v1/orders_payments.py`: Added customer-scoped `GET /api/v1/orders/{order_id}/invoice/pdf` (`BUG-020` / `MF-03`).
- `app/api/v1/catalogue.py`: Added non-staff `404` on archived/unpublished PDP (`BUG-021`), rejected `selling_price <= 0` (`BUG-023`), sanitized product text (`BUG-024`), and pushed `₹0` items to end on `price_asc` (`BUG-025`).
- `app/api/v1/catalogue_manager.py`: Added `PATCH /products/{id}/images/reorder` (`MF-02`) and public cache invalidation on image mutations.
- `app/api/v1/health.py`: Added deep readiness check `GET /health/ready`.
- `tests/test_remediation_regression.py` *(new)* & `tests/test_enterprise_backend.py`: Added regression tests for `BUG-017`–`BUG-025`, concurrent oversell prevention, durable media wipe survival, image reorder, customer invoice PDF, and `/health/ready`.

### Frontend (`apps/web`)
- `next.config.ts`: Added `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, and `Content-Security-Policy` headers on `/(.*)` (`BUG-022`).
- `src/lib/api.ts`: Added single-flight transparent JWT refresh on `401` with automatic session cleanup on failure (`BUG-019`).
- `src/app/admin/page.tsx`: Added hydration + auth redirect guard to `/auth?next=/admin` (`BUG-019`) and dynamic `Asia/Kolkata` IST greeting (`BUG-028`).
- `src/components/admin/AdminSidebar.tsx`: Replaced `"RSR Technologies"` with `"ADHYA FANCY GENERAL STORE"` (`BUG-028`).
- `src/components/admin/ProductManager.tsx`: Wired `resolveMediaUrl()` for thumbnails/gallery (`BUG-017`) and added image reorder controls (`MF-02`).
- `src/components/Navbar.tsx`: Added mobile/tablet hamburger navigation drawer (`BUG-027` / `MF-04`), dynamic `usePathname()` bottom-nav highlighting, and `accessToken` check on Admin Portal link.
- `src/app/account/page.tsx`: Added "Download Invoice PDF" button on orders (`BUG-020` / `MF-03`) and Customer Support Tickets UI (`MF-05`).
- `src/app/not-found.tsx` *(new)*: Created Adhya-branded 404 page (`BUG-029` / `MF-08`).
- `src/app/products/page.tsx`, `src/app/b2b/page.tsx`, `src/app/customization/page.tsx`, `src/components/ProductCard.tsx`: Fixed `Reset Filters` (`BUG-025`), gated auth queries on `accessToken` (`BUG-026`), and replaced `"RSR Custom Gift"` (`BUG-028`).

### DevOps & Monitoring
- `.github/workflows/uptime-monitor.yml` *(new)*: Scheduled 15-minute production uptime, security header, and `/health/ready` monitor.
