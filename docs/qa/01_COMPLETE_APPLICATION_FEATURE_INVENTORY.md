# 01. Complete Application Feature Inventory
## ADHYA FANCY GENERAL STORE — Independent QA Audit

See authoritative master copy at [docs/qa/independent-audit/01_COMPLETE_APPLICATION_FEATURE_INVENTORY.md](file:///e:/E%20commerce%20application%20beng/docs/qa/independent-audit/01_COMPLETE_APPLICATION_FEATURE_INVENTORY.md).

- **Audit Date**: 2026-12-25
- **Discovered Surface**: `15` Next.js pages, `140` FastAPI routes (`14` routers), `69` SQLAlchemy tables, `3` Express API Gateway routes, `24` Admin Portal modules.
- **Key Inventory Classification**:
  - **Fully Implemented**: Storefront ISR Homepage, Customer Registration/Login, Product CRUD, Bulk PDF/CSV Import, Live Price Sync & History, Category/Subcategory CRUD, Wishlist, Cart & Coupons, PIN Validation & Store Pickup, Checkout (UPI QR + COD), Order Partial Fulfilment, Printing Services, Executive Dashboard/Analytics, Staff RBAC, AI Assistant, CI/CD.
  - **Partially Implemented**: Mobile/Tablet Navigation (no hamburger menu), Auth Session Refresh (no auto-refresh on 401), Inventory (overselling not blocked at checkout), Invoices (admin-only download, no customer PDF endpoint), Catalogue Sorting/Reset (₹0 sorts first, Reset keeps `q`), Custom Gifts (residual "RSR Custom Gift" branding), Wholesale (unauthenticated 401 call), Support Tickets (backend only), Custom 404 Page (default dark Next.js 404), Mobile OTP (test mode only, no SMS provider).
  - **Broken on Production**: Admin-uploaded product images (`/media/public/products/*`) return `404` / `ERR_BLOCKED_BY_ORB` due to Render ephemeral filesystem + static route handling.
  - **Not Implemented / Disabled**: Product image drag-and-drop reordering, Razorpay UI checkout (removed per client request).
