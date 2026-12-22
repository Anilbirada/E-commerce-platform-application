# Automated Testing & QA Report — PDF Catalogue Integration

## Test Execution Summary
| Test Suite | Scope | Result | Notes |
|---|---|---|---|
| `pytest tests/test_pdf_catalogue_integration.py -v` | Extraction deliverables (JSON/CSV/XLSX/MD), PostgreSQL counts (324 products, 324 images, 324 variants, 324 inventory), 324 WebP files on disk, FastAPI category rollup, `MFS 9305` model search (9 matches), subcategory filtering (`pooja-devotional-items-4` = 7, `stationery-writing-materials-5` = 1), wholesale price isolation | **3 passed, 0 failed** (18.50s) | Executed against live PostgreSQL database |
| Idempotent Re-import Check (`python scripts/import_pdf_catalogue.py`) | Re-running PDF catalogue import against populated PostgreSQL | **Passed** (`imported: 0, skipped_duplicates: 324, failed: 0`) | Zero duplicate products created |
| Duplicate Image Hash Check (`check_dups.py`) | SHA-256 & perceptual `dHash` across all 324 PDF pages | **Passed** (0 exact SHA-256 duplicates; 17 near-duplicate colour/design variant pairs documented) | All colour/design variants preserved |

## Verified Behaviour
- Every page (1–324) of `e commerce.pdf` is represented in PostgreSQL and `catalogue-snapshot.json`.
- Unpriced items do not fabricate prices or discounts.
- Wholesale prices are not exposed to ordinary retail or unauthenticated API callers.
