# Adhya Fancy General Store — Regression & Automation Test Report

**Date:** 2026-12-22

## Automated Test Suite Execution
- **Backend Combined Pytest (`apps/backend`)**: **18 / 18 Passed (100%)** (`34.41s`)
  - `test_enterprise_admin.py` (3/3): RBAC, Executive Dashboard Analytics, Order Item Partial Fulfilment & Invoice PDF Lifecycle.
  - `test_enterprise_backend.py` (12/12): Health & 16 categories, Admin auth block, Address CRUD, 13-Role RBAC, Full commerce concurrency & idempotency, Backorder/partial restock, Printing/Customization/B2B/AI, Real catalogue import, Security negative inputs & lockout, Coupons/Refunds/Delivery/Image dashboard, Adhya settings/UPI QR/Printing rules/Customer classification, Security headers/`/health/database`/`/bff/storefront`/Production SQLite guard.
  - `test_pdf_catalogue_integration.py` (3/3): Deliverables check, 324 product/image/variant/inventory counts, Search/Subcategory/Wholesale isolation.
- **Express API Gateway (`apps/api-gateway`)**: **3 / 3 Passed (100%)**
- **Next.js Web TypeScript (`tsc --noEmit`)**: **0 Errors**
- **CI/CD Regression Gate**: Added `.github/workflows/ci.yml` enforcing backend pytest, gateway tests, and web typecheck on every push/PR.
