# Versioned REST API Plan (`/api/v1`)

All endpoints are served by FastAPI (`/api/v1/*`) with OpenAPI docs at `/docs` and `/openapi.json`, and proxied/aggregated by Express.js API Gateway (`/api/v1/*`).

## Endpoint Groups
- `/api/v1/health` — Health & readiness probes (DB, Redis)
- `/api/v1/settings` — Public store config & Admin business settings CRUD
- `/api/v1/auth` — Register, Login, Mobile OTP request/verify, Refresh, Logout, Forgot/Reset Password
- `/api/v1/customers` — Profile, Addresses, Preferences, Wishlist, Recently Viewed
- `/api/v1/categories` — Tree, CRUD, attributes, 16 seeded categories
- `/api/v1/brands` — List, CRUD
- `/api/v1/products` — Search, filter, sort, pagination, details, variants, reviews, Q&A, Admin CRUD
- `/api/v1/inventory` — Stock levels, adjustments, reservations, movement ledger, low-stock alerts
- `/api/v1/suppliers` & `/api/v1/purchases` — Suppliers, POs, Goods Receipts
- `/api/v1/cart` — Guest/User cart, item add/update/remove, merge on login, coupon apply
- `/api/v1/checkout` — Shipping/pickup calculation, PIN code check, idempotent order creation
- `/api/v1/orders` — Customer order history, tracking timeline, cancel/return, Admin status management, GST invoice
- `/api/v1/payments` & `/api/v1/refunds` — Razorpay/Cashfree/COD order creation, signature verify, idempotent webhook, refunds
- `/api/v1/coupons` — Validate & Admin CRUD
- `/api/v1/printing` — Print services, price rules, quote calculator, file upload, customer orders, staff dashboard
- `/api/v1/customization` — Templates, design projects, artwork upload, approval workflow
- `/api/v1/b2b` — Business account registration, wholesale pricing, bulk quotation requests, quote approval, PO orders
- `/api/v1/delivery` — Zones, PIN codes, assignments, driver app endpoints, pickup verification
- `/api/v1/ai` — Modular AI shopping assistant (search, recommendations, FAQ, authenticated order status)
- `/api/v1/admin` — Dashboard KPIs, 13-role RBAC staff management, audit logs, financial & GST reports
