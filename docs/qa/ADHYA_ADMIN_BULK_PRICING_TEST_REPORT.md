# ADHYA FANCY GENERAL STORE — Admin Bulk Pricing QA Test Report

**Date:** 2026-12-25  
**Test Suite:** [test_catalogue_import_pricing_inventory.py](file:///e:/E%20commerce%20application%20beng/apps/backend/tests/test_catalogue_import_pricing_inventory.py) + [test_enterprise_backend.py](file:///e:/E%20commerce%20application%20beng/apps/backend/tests/test_enterprise_backend.py)

---

## 1. Automated Test Results

| Test Case | Endpoint / Module | Expected Behaviour | Actual Result |
|---|---|---|---|
| Reject `₹0` selling price in bulk update | `POST /api/v1/admin/pricing/bulk-update` | HTTP `400` validation error | **PASS (`400`)** |
| Reject `selling_price > mrp` | `POST /api/v1/admin/pricing/bulk-update` | HTTP `400` validation error | **PASS (`400`)** |
| Dry-run preview (`confirm=false`) | `POST /api/v1/admin/pricing/bulk-update` | Returns `affected_count=1`, `will_publish=true`, DB untouched (`404` on public API) | **PASS** |
| Confirmed update (`confirm=true`) | `POST /api/v1/admin/pricing/bulk-update` | Updates `Product` + `ProductVariant`, publishes draft, logs `ProductPriceHistory`, flushes cache | **PASS** |
| Live customer storefront price sync | `GET /api/v1/products/{slug}` | Immediately reflects `₹25.00` selling price & `₹30.00` MRP without redeploy | **PASS** |
| Export Price-Pending CSV | `GET /api/v1/admin/pricing/export-csv?price_pending_only=true` | Includes unpriced SKU (`AFGS-PDF2-T02`), excludes priced SKU (`AFGS-PDF2-T01`) | **PASS (`200`)** |
| CSV Import Preview (`confirm=false`) | `POST /api/v1/admin/pricing/import-csv` | Stages `1` valid row, flags `2` invalid rows (`selling > mrp`, unknown SKU) without mutating DB | **PASS (`200`)** |
| CSV Import Confirm (`confirm=true`) | `POST /api/v1/admin/pricing/import-csv` | Commits valid row (`₹180` / MRP `₹220`), writes `ProductPriceHistory`, live API returns `₹180` | **PASS (`200`)** |
| Existing live price sync (`₹500 → ₹450`) | `test_live_price_sync_500_to_450_and_dynamic_category_service` | No regression on existing single-product price update + checkout calculation | **PASS** |

---

## 2. Frontend Admin Portal Verification
- TypeScript strict check (`tsc --noEmit`): **0 errors**.
- Next.js production build (`npm run build:web`): **46/46 routes compiled cleanly**.
- `PricingManagerPanel` exposes All / Price Pending / Priced tabs, SKU search, multi-row inline bulk edit (Preview → Confirm), CSV Export, and CSV Upload (Preview → Confirm).
