# Adhya Fancy General Store — PostgreSQL Migration Report

**Date:** 2026-12-22  
**Prepared by:** RSR Technologies  
**Target Database:** Render Managed PostgreSQL 18.7 (`ecom_db_x6ui`, Region: `oregon`)

---

## 1. Migration Summary
- **Previous Database**: `publiq_db` (Render PostgreSQL — replaced due to reliability/data-management issues; not destructively dropped).
- **New Database Status**: Connected, SSL-verified (`sslmode=require`), schema migrated to head, seeded with authoritative store settings & 324 approved PDF products.
- **Alembic Revisions Applied**:
  1. `0001_enterprise_schema` (Enterprise schema baseline & columns)
  2. `0002_performance_indexes` (Composite performance indexes + `google_maps_url`)
  3. `0003_order_items_fulfilment` (`order_items` partial fulfilment columns, `order_item_status_history`, `invoices.issued_by_id`/`issued_at`) — **Current Head**

## 2. Schema & Data Validation Results
| Verification Item | Result |
|---|---|
| Tables Created (`public` schema) | **70 tables** |
| Authoritative Store Settings | `ADHYA FANCY GENERAL STORE`, `Adhyafancygeneralstore@gmail.com`, PIN `560105`, UPI QR `/images/adhya-upi-qr.jpg`, Google Maps `https://maps.app.goo.gl/nonzWPNJ9Aa7GV9m7` |
| RBAC Roles & Permissions | **13 roles** seeded |
| Primary Categories | **16 categories** + subcategories |
| Approved Catalogue Products Imported | **324** (`batch_code: PDF-E-COMMERCE-D9EAC9`, `skipped_duplicates: 0`, `failed: 0`) |
| Product Images Linked | **324** |
| Product Variants & Inventory Rows | **324** |
| Printing Price Rules | **8** |
| Local Serviceable PIN Seeded | `560105` (Yaranadahalli, Bengaluru) |
| Failed Operations | **0** |

*(Credentials are strictly excluded from this report and stored only in git-ignored environment files / hosting environment variables.)*
