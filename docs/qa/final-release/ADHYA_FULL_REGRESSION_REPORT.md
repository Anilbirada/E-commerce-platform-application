# Full Regression Test Report (`BUG-001`–`BUG-030` + New Features)
## ADHYA FANCY GENERAL STORE

- **Execution Date**: 2026-12-25
- **Commit**: `b468aea` (`feature/ecommerce-platform`)

## Automated Regression Suite Results
- **Backend Pytest (`pytest -v`)**: **25 / 25 PASSED** (`0` failed, `18.30s`):
  - `test_business_enhancements.py`: `3 / 3 PASSED` (Brands, Subcategories, ₹500 Delivery, Bengaluru 5 Zones & 110 Localities)
  - `test_remediation_regression.py`: `3 / 3 PASSED` (`BUG-017` durable DB media, `BUG-018` concurrent oversell prevention, `BUG-020` customer invoice PDF, `BUG-021`–`BUG-025`, `/health/ready`)
  - `test_enterprise_admin.py`: `3 / 3 PASSED` (`BUG-001` partial fulfilment & invoice PDF, dashboard analytics, RBAC)
  - `test_enterprise_backend.py`: `13 / 13 PASSED` (Auth, Lockout, Address CRUD, RBAC, Concurrency, Backorder, Printing, Customization, B2B, Catalogue Manager, Coupons/Refunds, Adhya Settings/UPI QR, Live Price Sync `₹500→₹450`)
  - `test_pdf_catalogue_integration.py`: `3 / 3 PASSED` (324+ PDF catalogue, images, search/filter/wholesale isolation)
- **Express API Gateway**: **3 / 3 PASSED** (`3.97s`)
- **Frontend TypeScript (`tsc --noEmit`)**: **0 errors**
- **Frontend Production Build (`next build`)**: **46 / 46 pages compiled** (`103 kB` shared First Load JS)

## Historical Defect Register Holding Status
- **`BUG-001` through `BUG-030`**: **30 / 30 holding** with zero regressions introduced by the new Brand, Category/Subcategory, ₹500 Delivery Policy, or Bengaluru 5-Zone/110-Locality features.
