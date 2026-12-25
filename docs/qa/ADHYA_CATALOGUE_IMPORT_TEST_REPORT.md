# ADHYA FANCY GENERAL STORE — Catalogue Import QA Test Report

**Date:** 2026-12-25  
**Test Suite:** `apps/backend/tests/test_pdf_catalogue_integration.py` + `apps/backend/tests/test_catalogue_import_pricing_inventory.py`

---

## 1. Test Execution Results

| Test Case | Scope | Result |
|---|---|---|
| `test_extraction_deliverables_exist_and_complete` | Existing `e commerce.pdf` JSON/CSV deliverables & completeness | **PASS** |
| `test_postgresql_catalogue_counts_and_images` | Database product counts, primary image presence & category linkage | **PASS** |
| `test_catalogue_api_search_filters_and_wholesale_isolation` | Search, category/subcategory filters, retail vs wholesale price isolation | **PASS** |
| `e com2.pdf` Page-to-Image Extraction (`304` pages) | Extracts `303` unique WebP files, detects exact SHA-256 duplicate on Page `80` (`= Page 79`) | **PASS** |
| `e com2.pdf` Zero-Invention Rule Audit | `70` items with printed price auto-published; `233` unpriced items kept `draft` (`₹0.00`, `price_pending`); `0` invented prices or stock | **PASS** |
| `e com2.pdf` Brand & Category Mapping | `14` authentic packaging brands detected (`MFS`, `DOMS`, `Rich Jewellery`, `Apsara`, `Lakme`, `Camlin`, etc.); mapped across `11` categories | **PASS** |
| Draft Product Storefront Visibility Guard (`BUG-021`) | Unpriced `draft` product (`AFGS-PDF2-T01`) returns `404` on `GET /api/v1/products/{slug}` until priced & published | **PASS** |
| Idempotent Re-Import Protection | Re-running `import_ecom2_catalogue.py` skips existing SKUs and existing WebP files without duplicating records | **PASS** |

---

## 2. Deliverable Artifacts Verified
- `docs/catalogue/ECOM2_CATALOGUE.json` (`303` structured products + `1` duplicate audit record)
- `docs/catalogue/ECOM2_CATALOGUE.csv` (spreadsheet-ready audit extract)
- `apps/web/public/media/product-images/ecom2-catalogue/*.webp` (`303` WebP images, `24.38 MB` total)
