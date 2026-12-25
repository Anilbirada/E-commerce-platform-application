# 04. Automation Test Cases Inventory
## ADHYA FANCY GENERAL STORE — Independent QA Audit

## 1. Existing Automated Test Suites (Re-Executed Independently)
1. **Backend Pytest Suite (`apps/backend/tests/`)** — `19` automated tests:
   - `test_enterprise_admin.py` (`3` tests): Admin RBAC blocking, Executive Dashboard analytics & health, Order item partial fulfilment & invoice PDF lifecycle.
   - `test_enterprise_backend.py` (`13` tests): Health & 16 categories, Admin auth guard, Customer address CRUD, RBAC enforcement, Commerce security & concurrency, Checkout without inventory record, Printing/Customization/B2B/AI, Catalogue manager pipeline, Security negative inputs & lockout, Coupons/Refunds/Delivery/B2B/Images, Adhya settings/UPI QR/Printing rules, Security headers/Health DB/BFF storefront, Live price sync (`₹500→₹450`).
   - `test_pdf_catalogue_integration.py` (`3` tests): Extraction deliverables, Catalogue counts & images, Search/filter/wholesale isolation.
2. **Express API Gateway Suite (`apps/api-gateway/src/gateway.test.ts`)** — `3` automated tests:
   - Health endpoint status, Storefront aggregation, 502 error propagation on backend 503.

## 2. Independent QA Audit Automation Suite (Isolated Temp SQLite DB)
- **Script Location (Isolated Scratch)**: `qa_independent_suite.py` (`61` assertions covering `Modules B–S` and the Section 10 End-to-End Business Workflow):
  - **Auth & Lockout (`12` assertions)**: `TC021`, `TC022`, `TC023`, `TC024`, `TC028`, `TC032`, `TC034`, `TC113`–`TC119`, `TC291`.
  - **Customer Isolation / IDOR (`3` assertions)**: `TC128`, `TC129`, `TC292`.
  - **Categories & Subcategories (`5` assertions)**: `TC096`, `TC097`, `TC099`, `TC105`, `TC111`.
  - **Product CRUD, Images & Archiving (`7` assertions)**: `TC036`, `TC038`, `TC045`, `TC046` (5-image limit), `TC050` (`.exe` rejection), `TC054` (archived direct PDP).
  - **Pricing & Live Sync (`8` assertions)**: `TC062` (`₹500→₹450`), `TC066`, `TC067`, `TC068`, `TC074`, `TC077` (stale cart `₹450→₹420`), `TC078`, `TC080`.
  - **Inventory & Overselling (`4` assertions)**: `TC088`, `TC089`, `TC091`, `TC095`.
  - **Orders, Idempotency & Invoices (`7` assertions)**: `TC189`, `TC193`, `TC204`, `TC205`, `TC209`, `TC210`, `TC220`.
  - **Delivery PIN, Printing, Custom Gifts, Wholesale (`7` assertions)**: `TC162`, `TC163`, `TC165`, `TC228`, `TC240`, `TC244`, `TC249`.
  - **Dashboard, Staff RBAC & Security (`8` assertions)**: `TC259`, `TC271`, `TC276`, `TC284`, `TC288`, `TC295`, `TC296`.

## 3. Read-Only Production Verification Probes
- **Live Vercel Route & Security Header Audit**: `12` routes (`/`, `/products`, `/printing`, `/customization`, `/wholesale`, `/contact`, `/auth`, `/admin`, `/cart`, `/wishlist`, `/categories/stationery-writing-materials`, `/this-page-does-not-exist-qa-404`).
- **Live Browser Automation / Walkthrough (`browser` subagent)**: Desktop `1440×900`, Tablet `768×1024`, Mobile `390×844`, Small Mobile `360×800` across `10` routes with full screenshot evidence.
