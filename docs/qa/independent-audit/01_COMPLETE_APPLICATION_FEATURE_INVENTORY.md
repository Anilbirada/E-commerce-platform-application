# 01. Complete Application Feature Inventory
## ADHYA FANCY GENERAL STORE — Independent QA Audit

- **Audit Date**: 2026-12-25
- **Scope**: Complete repository inspection (`apps/web`, `apps/backend`, `apps/api-gateway`, PostgreSQL schema, GitHub Actions, Vercel & Render deployments)
- **Totals Discovered**: `15` Next.js customer/admin pages, `140` FastAPI endpoints across `14` routers, `69` SQLAlchemy database tables, `3` Express API Gateway routes, `24` Admin Portal sidebar modules.

| Module | Feature | Frontend Available | Backend Available | Database Integration | Implementation Status | Testable |
|---|---|---|---|---|---|---|
| **Storefront** | Homepage (ISR Hero, Departments, Featured, Deals, Trending) | Yes (`/`) | Yes (`GET /api/v1/bff/storefront`) | PostgreSQL (`products`, `categories`, `business_settings`) | Fully implemented | Yes |
| **Storefront** | Navigation, Search Suggestions, Category Strip | Yes (`Navbar.tsx`) | Yes (`GET /api/v1/categories`, `/products?q=`) | PostgreSQL | Partially implemented (no mobile/tablet hamburger menu) | Yes |
| **Storefront** | Custom 404 Page | Partial (Next.js default dark 404) | N/A | N/A | Partially implemented | Yes |
| **Auth** | Customer Registration (Email/Mobile/Password) | Yes (`/auth`) | Yes (`POST /api/v1/auth/register`) | PostgreSQL (`users`, `customer_profiles`, `wishlists`) | Fully implemented | Yes |
| **Auth** | Customer & Admin Login + JWT + Lockout | Yes (`/auth`) | Yes (`POST /api/v1/auth/login`) | PostgreSQL (`users`, `user_sessions`) | Partially implemented (no frontend auto-refresh on 401 expiry) | Yes |
| **Auth** | Mobile OTP Login / Password Reset | Partial (`/auth` OTP tab) | Yes (`/auth/otp/request`, `/auth/otp/verify`) | PostgreSQL (`otp_verifications`) | Partially implemented (no SMS provider configured; test mode only) | Blocked (Prod SMS) |
| **Products** | Add / Edit / Archive Product | Yes (`/admin` → Products) | Yes (`POST/PATCH /api/v1/products`) | PostgreSQL (`products`, `product_variants`, `inventory`) | Fully implemented | Yes |
| **Products** | Upload up to 5 Product Images | Yes (`ProductManager.tsx`) | Yes (`POST /api/v1/catalogue-manager/products/{id}/images/upload`) | PostgreSQL (`product_images`) + Ephemeral Local Disk | Broken on production (Render ephemeral disk + URL 404) | Yes |
| **Products** | Reorder Product Images | No (only set primary/delete) | No dedicated reorder endpoint | `display_order` column exists | Not implemented | No |
| **Products** | Bulk PDF & CSV Product Import | Yes (`/admin` → PDF & Bulk Import) | Yes (`/api/v1/catalogue-manager/*`) | PostgreSQL (`product_import_batches`) | Fully implemented | Yes |
| **Pricing** | Update MRP, Selling Price, Wholesale Price, GST | Yes (`/admin` → Products & Pricing) | Yes (`PATCH /api/v1/products/{id}`, `/admin/pricing/bulk-update`) | PostgreSQL (`products`, `product_variants`) | Fully implemented (live sync works) | Yes |
| **Pricing** | Price Change Audit History | Yes (`/admin` → Pricing) | Yes (`GET /api/v1/admin/price-history`) | PostgreSQL (`product_price_history`) | Fully implemented | Yes |
| **Inventory** | View & Adjust Stock, Movement History | Yes (`/admin` → Inventory) | Yes (`GET /api/v1/inventory`, `POST /inventory/adjust`, `/movements`) | PostgreSQL (`inventory`, `stock_movements`) | Partially implemented (overselling not blocked at checkout) | Yes |
| **Categories** | Create / Edit / Deactivate Categories & Subcategories | Yes (`/admin` → Categories) | Yes (`GET/POST/PATCH /api/v1/categories`) | PostgreSQL (`categories`) | Fully implemented | Yes |
| **Catalogue** | Search, Category/Subcategory Filter, Price Sort, Pagination | Yes (`/products`, `/categories/[slug]`) | Yes (`GET /api/v1/products`) | PostgreSQL | Partially implemented (₹0 sorts first; Reset Filters keeps `q`) | Yes |
| **Wishlist** | Add / Remove / View Wishlist | Yes (`/wishlist`, `ProductCard`) | Yes (`/api/v1/customers/wishlist`) | PostgreSQL (`wishlists`, `wishlist_items`) | Fully implemented | Yes |
| **Cart** | Add / Update Qty / Remove / Coupon / Guest Cart | Yes (`/cart`) | Yes (`/api/v1/cart/*`) | PostgreSQL (`carts`, `cart_items`, `coupons`) | Fully implemented (live price revalidation works) | Yes |
| **Delivery** | 6-Digit PIN Validation & Store Pickup | Yes (`Navbar`, `/checkout`, `/admin` → Delivery) | Yes (`/api/v1/delivery/check/{pin}`, `/delivery/areas`) | PostgreSQL (`delivery_areas`, `pickup_records`) | Fully implemented | Yes |
| **Checkout** | Checkout, UPI QR + Admin Verification, COD | Yes (`/checkout`) | Yes (`POST /api/v1/checkout`, `/payments/upi-qr/submit`, `/admin/payments/{id}/verify-upi`) | PostgreSQL (`orders`, `order_items`, `payments`) | Fully implemented (Razorpay removed from UI per client decision) | Yes |
| **Payments** | Razorpay Gateway Checkout | Removed per client request | Backend webhook/create endpoints exist | PostgreSQL (`payments`, `payment_webhook_events`) | Disabled in UI by client request | Blocked (No Razorpay UI/Keys) |
| **Orders** | Customer Order History, Detail & Cancellation | Yes (`/account`) | Yes (`GET /api/v1/orders`, `POST /orders/{id}/cancel`) | PostgreSQL (`orders`, `order_status_history`) | Fully implemented | Yes |
| **Orders** | Admin Order & Partial Item Fulfilment | Yes (`/admin` → Orders) | Yes (`PATCH /api/v1/admin/orders/{id}/items/{item_id}/status`) | PostgreSQL (`order_items`, `order_item_status_history`) | Fully implemented | Yes |
| **Invoices** | Generate Invoice PDF & Credit Notes | Yes (`/admin` → Invoices) | Yes (`POST /admin/invoices/generate/{id}`, `GET /admin/invoices/{id}/pdf`) | PostgreSQL (`invoices`) | Partially implemented (Admin-only; customer cannot download own PDF) | Yes |
| **Printing** | Online Xerox, Lamination, Binding Quote & Order | Yes (`/printing`, `/admin` → Printing) | Yes (`/api/v1/printing/*`) | PostgreSQL (`printing_services`, `printing_price_rules`, `printing_orders`, `printing_order_files`) | Fully implemented (dynamic admin pricing works) | Yes |
| **Custom Gifts** | Templates, Photo Upload, Custom Order | Yes (`/customization`, `/admin` → Customized Gifts) | Yes (`/api/v1/customization/*`) | PostgreSQL (`customization_templates`, `customization_projects`, `customization_artwork`) | Partially implemented (leftover "RSR Custom Gift" text) | Yes |
| **Wholesale** | B2B Registration, Wholesale Pricing, Quotations | Yes (`/wholesale`, `/b2b`, `/admin` → Wholesale) | Yes (`/api/v1/b2b/*`) | PostgreSQL (`business_profiles`, `bulk_quotation_requests`, `quotations`) | Partially implemented (unauth `/wholesale` fires 401) | Yes |
| **Admin** | Executive Dashboard, Analytics, CSV Reports, Audit Logs | Yes (`/admin`) | Yes (`/api/v1/admin/dashboard`, `/analytics`, `/reports/export`, `/audit-logs`) | PostgreSQL | Fully implemented | Yes |
| **Staff & RBAC** | 13 Roles, Staff Creation, Permission Enforcement | Yes (`/admin` → Staff) | Yes (`/api/v1/admin/roles`, `/admin/staff`) | PostgreSQL (`roles`, `permissions`, `user_roles`, `role_permissions`) | Fully implemented | Yes |
| **Support** | Customer Support Tickets | Backend only (no dedicated `/support` page) | Yes (`GET/POST /api/v1/support/tickets`) | PostgreSQL (`support_tickets`) | Partially implemented (no customer UI) | Backend Only |
| **AI Assistant** | Floating AI Shopping Assistant | Yes (`AiAssistantWidget.tsx`) | Yes (`POST /api/v1/ai/assistant`) | PostgreSQL (catalogue search) | Fully implemented | Yes |
| **DevOps** | CI/CD Pipeline, Vercel Frontend, Render Backend | `.github/workflows/ci.yml` | Render Auto-Deploy | Render Managed PostgreSQL 18.7 (`ecom_db_x6ui`) | Fully implemented | Yes |
