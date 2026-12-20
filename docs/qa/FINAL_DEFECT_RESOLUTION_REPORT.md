# ADHYA FANCY GENERAL STORE — Final Defect Resolution Report

**Date:** 2026-12-20  
**Prepared by:** RSR Technologies (Principal QA & Engineering)

---

## 1. Defect-by-Defect Resolution Summary

### BUG-001 (P1 High) — Order Item Partial Fulfilment & Invoice Migration
- **Original Defect**: `OperationalError: table order_items has no column named item_status` / `no such table: order_item_status_history` / `no such column: invoices.issued_by_id` on pre-existing databases.
- **Root Cause**: `OrderItem`, `OrderItemStatusHistory`, and `Invoice` ORM models added columns/tables without an Alembic migration.
- **Files Changed**: `apps/backend/alembic/versions/0003_order_items_fulfilment_columns.py`
- **Database Changes**: Added 9 fulfilment columns to `order_items`, created `order_item_status_history`, and added 4 columns to `invoices` on both `dev_ecommerce.db` and Render PostgreSQL.
- **Test Performed & Actual Result**: `alembic upgrade head` (exit 0); `test_order_item_partial_fulfilment_and_invoice_pdf_lifecycle` **PASSED**.
- **Final Status**: **Retested**

### BUG-002 (P2 Medium) — SQLite File Locking (`WinError 32`)
- **Original Defect**: `test_enterprise_backend.py` failed with `PermissionError: [WinError 32]` when run after other test files in the same pytest process.
- **Root Cause**: Prior test modules held open SQLAlchemy `engine` handles to the shared SQLite file before `os.remove("./test_enterprise.db")`.
- **Files Changed**: `apps/backend/tests/conftest.py`, `apps/backend/tests/test_enterprise_backend.py`
- **Fix Implemented**: Added `conftest.py` defaulting `DATABASE_URL` to `sqlite:///./dev_ecommerce.db`, and refactored `test_enterprise_backend.py` to dispose shared handles, create an isolated `tempfile` SQLite engine with `get_db` override + cache clearing, and dispose/delete on teardown.
- **Test Performed & Actual Result**: Combined `pytest -v` across all 3 test files: **17 / 17 PASSED** in `11.15s` with zero file-lock errors.
- **Final Status**: **Retested**

### BUG-003 (P2 Medium) — Product Catalogue Mismatch (228 vs 324)
- **Original Defect**: `dev_ecommerce.db` had 228 products instead of >= 324 expected by `test_enterprise_admin.py` and `test_pdf_catalogue_integration.py`.
- **Root Cause**: The 324 PDF catalogue products from `docs/catalogue/PRODUCT_CATALOGUE.json` had not been imported into `dev_ecommerce.db`, and `import_pdf_catalogue.py` checked an empty scratch directory instead of falling back to the 324 WebP files in `apps/web/public/media/product-images/pdf-catalogue/`.
- **Files Changed**: `apps/backend/scripts/import_pdf_catalogue.py`, `docs/catalogue/CATALOGUE_RECONCILIATION_REPORT.md`
- **Test Performed & Actual Result**: Re-ran `import_pdf_catalogue.py` twice on `dev_ecommerce.db` (`552` products, `452` images; second run `skipped_duplicates=324, failed=0`) and Render PostgreSQL (`skipped_duplicates=324, failed=0`). `test_executive_dashboard_analytics_and_health`, `test_postgresql_catalogue_counts_and_images`, and `test_catalogue_api_search_filters_and_wholesale_isolation` all **PASSED**.
- **Final Status**: **Retested**

### BUG-004 through BUG-009 (Frontend & Responsive UI Fixes)
- **BUG-004**: Fixed printing quote breakdown field-name fallbacks in `apps/web/src/app/printing/page.tsx`.
- **BUG-005**: Fixed cramped mobile search bar in `apps/web/src/components/Navbar.tsx` (`flex-wrap` + full-width `< sm` search row).
- **BUG-006**: Fixed mobile hero `<` button overlapping CTA in `apps/web/src/app/page.tsx`.
- **BUG-007**: Fixed 4 department thumbnails (`/images/studio/*.svg`) and `"1 product"` singularization in `apps/web/src/app/page.tsx`.
- **BUG-008**: Fixed `/contact` `tel:` links, fallback hours, and removed nested `<button>` inside `<Link>` in `apps/web/src/app/contact/page.tsx`.
- **BUG-009**: Repositioned floating AI widget in `apps/web/src/components/AiAssistantWidget.tsx` (`bottom-[78px] md:bottom-5 right-4 z-40 pointer-events-none`, responsive panel, `motion-reduce:transition-none`).

---

## 2. Final Test Statistics
- **Backend Combined Suite (`pytest -v`)**: **17 / 17 Passed (100%)**
- **API Gateway (`gateway.test.ts`)**: **3 / 3 Passed (100%)**
- **Web TypeScript (`tsc --noEmit`)**: **0 Errors**
