# ADHYA FANCY GENERAL STORE — Inventory & Oversell Regression Report

**Date:** 2026-12-25  
**Test Suite:** `pytest -v` (`28/28` PASSED)

---

## 1. Bulk Inventory & Stock Ledger Verification

| Test Case | Endpoint / Test | Result |
|---|---|---|
| Reject negative stock quantity | `POST /api/v1/inventory/bulk-adjust` (`set_quantity: -5`) → `400 Bad Request` | **PASS** |
| Bulk set opening stock + reorder threshold | `POST /api/v1/inventory/bulk-adjust` (`40` & `15` units, reorder `8` & `3`) → `updated_count: 2` | **PASS** |
| Bulk delta restock (`+10`) | `POST /api/v1/inventory/bulk-adjust` (`quantity_delta: 10`) → `new_qty: 50` | **PASS** |
| Append-only `StockMovement` audit ledger | Verified `>= 2` movement records created with `balance_after` & `actor_user_id` | **PASS** |
| Live customer availability sync | `GET /api/v1/products/test-pdf2-1` immediately reports `available_stock: 50` | **PASS** |

---

## 2. Critical Prior Defect Regression (`BUG-017` – `BUG-030` & Enhancements)

| Regression Area | Automated Test | Result |
|---|---|---|
| `BUG-017` Durable DB Media (`stored_media`) | `test_bug017_durable_db_media_survives_disk_wipe_and_reorder` | **PASS** |
| `BUG-018` Concurrent Overselling Prevention | `test_bug018_concurrent_overselling_prevented_and_bug020_customer_invoice` | **PASS** |
| `BUG-018` Checkout without inventory / partial restock | `test_checkout_without_inventory_record_and_partial_restock` | **PASS** |
| `BUG-021`–`BUG-025` Draft/Archive `404`, `₹0` block, XSS sanitizer, `/health/ready` | `test_bug021_bug023_bug024_bug025_and_ready_health` | **PASS** |
| Features 1–7 (Brands, Categories, `₹500` Free Delivery, Bengaluru 5 Zones / 110 Localities) | `test_business_enhancements.py` (`3/3`) | **PASS** |
| Full Enterprise Backend & Admin Suite | `test_enterprise_backend.py` (`12/12`) + `test_enterprise_admin.py` (`3/3`) | **PASS** |

**Total Backend Automated Suite:** `28 / 28 PASSED` (`0` failures, `0` errors) in `32.64s`.  
**API Gateway Suite:** `3 / 3 PASSED`.
