# Brand, Category/Subcategory & ₹500 Delivery Policy Test Report
## ADHYA FANCY GENERAL STORE

- **Automated Test File**: `apps/backend/tests/test_business_enhancements.py`
- **Execution Result**: **25 / 25 backend pytest passed** (`18.30s`), **3 / 3 API Gateway passed**, **0 TypeScript errors**, **46 / 46 Next.js pages built**.

| Test Case ID | Scenario | Expected | Actual Result | Status |
|---|---|---|---|---|
| **TC-BRAND-001** | Admin adds `Brand A` & duplicate `brand a` rejected | `201` then `409` | `201`, duplicate `409` | **PASS** |
| **TC-BRAND-002** | Admin renames `Brand A` → `Brand B` | `200`, stable `brand_id` | `200`, `name="Brand B"`, linked product intact | **PASS** |
| **TC-BRAND-003** | Admin uploads brand logo | Durable `/media/public/brands/...` | `200`, stored in PostgreSQL `stored_media` | **PASS** |
| **TC-BRAND-004** | Customer PDP displays renamed `Brand B` without redeploy | `brand_name == "Brand B"` | `brand_name == "Brand B"` immediately | **PASS** |
| **TC-SUB-001 / 002** | Add subcategory & rename subcategory | `201`, `200` | `Face Care QA` → `Face Care Premium` | **PASS** |
| **TC-SUB-003** | Remove unused subcategory | `200`, `deleted: true` | `200`, `deleted: true` | **PASS** |
| **TC-SUB-004** | Attempt removing subcategory with products, then reassign & archive | `409` then `200 (archived: true)` | `409` blocked; `200` safely reassigned & archived | **PASS** |
| **TC-DELIVERY-003** | `₹499` subtotal Home Delivery | Rejected (`400`), remaining `₹1.00` | `cart.home_delivery_eligible=False`, `remaining=1.0`, checkout `400` | **PASS** |
| **TC-DELIVERY-004 / 006** | Exactly `₹500` subtotal Home Delivery | Allowed (`201`), `delivery_charge = ₹0` (FREE) | `home_delivery_eligible=True`, `delivery_charge=0.0`, checkout `201` | **PASS** |
| **TC-DELIVERY-007** | Below `₹500` Store Pickup | Allowed (`201`) | `store_pickup` at `₹499` succeeded (`201`) | **PASS** |
| **Live Production Policy** | `GET /api/v1/delivery/settings` on Render | `min=500.0`, `charge=0.0`, `free=True` | Exact match (`200 OK`) | **PASS** |
