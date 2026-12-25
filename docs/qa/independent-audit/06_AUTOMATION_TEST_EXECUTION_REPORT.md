# 06. Automation Test Execution Report
## ADHYA FANCY GENERAL STORE — Independent QA Audit

- **Execution Date**: 2026-12-25
- **Database Isolation**: Isolated temporary SQLite DBs (`dev_ecommerce.db` and production `ecom_db_x6ui` untouched)

## 1. Automated Execution Summary

| Test Suite | Total | Passed | Failed | Duration | Verdict |
|---|---:|---:|---:|---:|---|
| Existing Backend Pytest (`apps/backend/tests/`) | 19 | 19 | 0 | `11.28s` | PASS |
| Existing API Gateway (`apps/api-gateway`) | 3 | 3 | 0 | `4.12s` | PASS |
| Independent QA Audit Suite (`qa_independent_suite.py`) | 61 | 55 | 6 | `21.0s` | **FAIL (Real Defects Found)** |
| **TOTAL AUTOMATION** | **83** | **77** | **6** | **36.4s** | **77 Passed / 6 Failed** |

## 2. Detailed Failures in Independent QA Automation Suite

| TC ID | Module | Test Case | Actual Output | Classification |
|---|---|---|---|---|
| **TC091** | Inventory | Block purchase exceeding available stock (buy `10` when `3` available) | `cart=200`, `checkout=201` (order created for 10 units!) | **Confirmed S1 Defect (`BUG-018`)** |
| **TC089** | Inventory | Stock restored after order cancellation (`3→4`) | `cancel=200`, `available_stock=0` (corrupted by prior oversell from TC091) | **Linked to `BUG-018`** |
| **TC067** | Pricing | Reject zero selling price (`₹0`) on manual create | `POST /api/v1/products` returned `201 Created` & published at `₹0` | **Confirmed S3 Defect (`BUG-023`)** |
| **TC249** | Wholesale | B2B registration schema check | `422 Unprocessable Entity` (requires `company_name` / `business_type` fields rather than `business_name`) | Schema Strictness (Retest w/ UI schema) |
| **TC259** | Admin Dashboard | KPI keys check (`total_products` top-level) | `200 OK` (returns nested `kpis` / `catalog` structure rather than flat `total_products`) | Schema Naming Check |
| **TC276** | Staff RBAC | Create staff account schema check | `422 Unprocessable Entity` (requires `role_names: list[str]` instead of `role_name: str`) | Schema Strictness |

## 3. Notable Passed Assertions With Important Security / Logic Caveats
- **TC054 (Archived Product)**: Hidden from `GET /api/v1/products` (`total=0`), **but** `GET /api/v1/products/{slug}` returned `200 OK` → logged as `BUG-021`.
- **TC220 (Invoice PDF Access)**: Customer B blocked (`403`), **but** order owner Customer A was ALSO blocked (`403`) → logged as `BUG-020`.
- **TC296 (XSS Probe)**: `POST /api/v1/products` accepted `<script>alert(1)</script>` raw (`201`) → logged as `BUG-024`.
- **TC062, TC077, TC078, TC080 (Live Price Sync `₹500→₹450→₹420`)**: **ALL PASSED** — PDP, Catalogue, Stale Cart, Checkout, Price History, and Historical Order #1 price immutability all verified working!
