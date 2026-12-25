# ADHYA FANCY GENERAL STORE — Product Pricing & Inventory Management Report

**Date:** 2026-12-25  
**Scope:** Individual & Bulk Product Pricing, CSV Export/Import, Live Storefront Synchronization, and Atomic Bulk Inventory Control

---

## 1. Backend API Capabilities Implemented

### A. Individual & Bulk Product Pricing ([enterprise_admin.py](file:///e:/E%20commerce%20application%20beng/apps/backend/app/api/v1/enterprise_admin.py))
- **`POST /api/v1/admin/pricing/bulk-update`**:
  - Supports two-stage **Preview (`confirm=false`) → Confirm (`confirm=true`)** workflow.
  - Enforces strict server-side validation: `selling_price > 0`, non-negative `mrp` and `wholesale_price`, and `selling_price <= mrp`.
  - Updates `Product` and all child `ProductVariant` pricing atomically.
  - Automatically promotes priced `draft` products to `publication_status="published"` when `publish_priced=true`.
  - Records every price change in `product_price_history` with old price, new price, delta, actor `admin.id`, and source.
  - Immediately invalidates `products:public:` and `categories:` caches so customer pages reflect the new price with zero redeploy.
- **`GET /api/v1/admin/pricing/export-csv`**:
  - Exports all non-archived products or only unpriced products (`?price_pending_only=true`) as a ready-to-edit CSV sheet (`sku, product_name, category, current_mrp, current_selling_price, current_wholesale_price, new_mrp, new_selling_price, new_wholesale_price, publication_status`).
- **`POST /api/v1/admin/pricing/import-csv`**:
  - Accepts multipart CSV upload with `?confirm=false` (dry-run preview with per-row validation errors) and `?confirm=true` (atomic commit).
  - Rejects invalid rows (`selling_price <= 0`, `selling_price > mrp`, negative values, unknown SKUs) without corrupting valid rows.
  - Logs `ProductPriceHistory` (`source_name="Admin CSV Bulk Price Import"`) and `AuditLog` (`action="pricing.csv_import"`), and flushes storefront caches.

### B. Bulk Inventory & Atomic Oversell Protection ([inventory.py](file:///e:/E%20commerce%20application%20beng/apps/backend/app/api/v1/inventory.py))
- **`POST /api/v1/inventory/bulk-adjust`**:
  - Acquires row-level database locks (`SELECT ... FOR UPDATE`) on each `inventory` row.
  - Supports `set_quantity`, `quantity_delta`, and `reorder_level` updates across multiple SKUs in a single transaction.
  - Rejects negative quantities and prevents setting `quantity_on_hand < quantity_reserved` (`400 Bad Request`).
  - Appends auditable `StockMovement` ledger entries (`movement_type="bulk_adjustment"`) and `AuditLog` (`inventory.bulk_adjust`).
  - Preserves `BUG-018` conditional SQL checkout deduction so concurrent orders can never oversell.

---

## 2. Admin Portal UI Enhancements

- **Upgraded `PricingManagerPanel`** ([EnterpriseModules.tsx](file:///e:/E%20commerce%20application%20beng/apps/web/src/components/admin/EnterpriseModules.tsx)):
  - Filter tabs for **All Products**, **Price Pending (`₹0`)**, and **Priced**, plus live SKU/name search across the full catalogue.
  - **CSV Bulk Toolbar**: One-click Export All Pricing CSV, Export Price-Pending CSV, and Upload CSV with Preview → Confirm error summary.
  - **Multi-Row Inline Pricing Editor**: Edit MRP, Retail Price, and Wholesale Price across multiple products simultaneously with Preview → Confirm & Publish.
  - Live **Recent Price Change History** audit table.
- **New `BulkInventoryPanel`** ([EnterpriseModules.tsx](file:///e:/E%20commerce%20application%20beng/apps/web/src/components/admin/EnterpriseModules.tsx) & [admin/page.tsx](file:///e:/E%20commerce%20application%20beng/apps/web/src/app/admin/page.tsx)):
  - Filter by **All**, **Out of Stock (`0`)**, and **Low Stock**, with SKU/product search.
  - Inline multi-row `Set On-Hand Qty` and `Low-Stock Alert` inputs wired to `POST /api/v1/inventory/bulk-adjust`, immediately refreshing customer availability.
