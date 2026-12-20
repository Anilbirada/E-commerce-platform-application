# Adhya Fancy General Store — Initial Application Assessment (QA Audit)

**Date:** 2026-12-20  
**Auditor:** Principal QA Director & Enterprise Test Organization (RSR Technologies)  
**Target Stack:** Next.js 15 (`apps/web`), Express API Gateway (`apps/api-gateway`), FastAPI + SQLAlchemy 2.0 + Alembic (`apps/backend`), PostgreSQL / SQLite

---

## 1. Implemented Modules & Architecture Inventory
- **Frontend (`apps/web`)**: 46 routes including `/`, `/products`, `/products/[slug]`, `/categories/[slug]`, `/cart`, `/checkout`, `/account`, `/wishlist`, `/auth`, `/printing`, `/customization`, `/wholesale` (`/b2b`), `/contact`, `/admin`.
- **API Gateway (`apps/api-gateway`)**: Express.js BFF (`/api/v1/bff/storefront`), `/health`, Helmet, CORS, rate limiting, and `/api/v1/*` + `/media/*` proxy.
- **Core Backend (`apps/backend`)**: FastAPI routers for `auth`, `customers`, `catalogue`, `catalogue_manager`, `inventory`, `cart_checkout`, `orders_payments`, `printing`, `customization`, `b2b_delivery`, `admin_ai`, `enterprise_admin`, `settings`, `health`.
- **Database & Migrations**: Alembic migrations `0001_enterprise_schema`, `0002_performance_indexes`, `0003_order_items_fulfilment`.

## 2. Initial Baseline Test Run Findings
- `apps/backend/tests/test_enterprise_backend.py`: `11/11 passed` (on `test_enterprise.db`).
- `apps/api-gateway`: `3/3 passed` (`gateway.test.ts`).
- `apps/web` TypeScript (`tsc --noEmit`): `0` errors.
- **Confirmed Defect (`BUG-001` - P1 High)**: `test_enterprise_admin.py::test_order_item_partial_fulfilment_and_invoice_pdf_lifecycle` failed on existing `dev_ecommerce.db` with `OperationalError: table order_items has no column named item_status` because `OrderItem` partial-fulfilment columns were added to the ORM model without a migration or `_ensure_catalogue_columns()` backfill.
- **Test Environment Finding (`BUG-002` - P3 Low)**: Running all 3 pytest files in a single process caused `test_enterprise_backend.py` to hit `PermissionError: [WinError 32]` when attempting `os.remove("./test_enterprise.db")` while the SQLAlchemy engine remained open from earlier modules.
- **Seed Data Variance (`BUG-003` - P3 Low)**: `dev_ecommerce.db` contains `228` products whereas `test_enterprise_admin.py` and `test_pdf_catalogue_integration.py` assert `>= 324` products (from `import_pdf_catalogue.py`).
