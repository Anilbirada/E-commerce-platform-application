# 07. API & Integration Test Report
## ADHYA FANCY GENERAL STORE — Independent QA Audit

- **Scope**: Express API Gateway (`apps/api-gateway`), FastAPI Backend (`140` routes), PostgreSQL (`69` tables), Vercel ↔ Render integration, Media/File storage integration.

## 1. Integration Matrix

| Integration Boundary | Status | Evidence & Findings |
|---|---|---|
| **Vercel Next.js ↔ Render FastAPI (`/api/v1/bff/storefront`)** | **PASS** | Server-side ISR hydration (`revalidate=30`) fetches live storefront data cleanly; `x-vercel-cache: HIT`, `Server-Timing: app;dur=7.2`. |
| **Express API Gateway ↔ FastAPI Backend** | **PASS** | `3/3` gateway tests pass (health, storefront aggregation, `502` on upstream `503`). |
| **FastAPI ↔ Render PostgreSQL (`ecom_db_x6ui`)** | **PASS** | `/health/database` returns `200`; `EXPLAIN ANALYZE` queries run in `0.06ms–0.42ms`; `69` tables + Alembic `0003` intact. |
| **Admin Product/Price Mutation ↔ Live Customer API** | **PASS** | `PATCH /api/v1/products/{id}` immediately invalidates `products:public:`, `categories:`, and `bff:` caches; PDP, Catalogue, Cart, and Checkout all reflect new price immediately. |
| **Admin Image Upload ↔ Production Frontend Rendering** | **FAIL (`BUG-017`)** | Uploaded images saved to Render ephemeral disk at `/media/public/products/<hash>.png`. On production, `12` uploaded product images return HTTP `404` / `ERR_BLOCKED_BY_ORB` (Render disk wiped on restart/deploy + Vercel static route mismatch). |
| **Checkout ↔ Inventory Reservation** | **FAIL (`BUG-018`)** | Checkout (`POST /api/v1/checkout`) allowed ordering `10` units when only `3` were available, failing atomic oversell prevention. |
| **Admin Auth JWT ↔ Frontend Session Lifecycle** | **FAIL (`BUG-019`)** | Expired JWT returns `401` on `/api/v1/admin/*`, but frontend `apiFetch` never calls `/api/v1/auth/refresh` and `/admin` does not redirect to `/auth`. |
| **Order Invoices ↔ Customer Portal** | **FAIL (`BUG-020`)** | Invoice PDF endpoint exists only under `/api/v1/admin/invoices/{id}/pdf` (admin RBAC required); customers receive `403`. |
| **Printing Rules ↔ Live Quote API** | **PASS** | `POST /api/v1/printing/quote` returns exact `₹20` breakdown for 10 A4 B&W single-side pages. |
| **Customized Gifts Templates ↔ Live Pricing** | **PASS** | `PATCH /api/v1/customization/admin/templates/{id}` reflects immediately in `GET /api/v1/customization/templates`. |
| **Payment Gateway (Razorpay) ↔ Checkout** | **BLOCKED** | Intentionally removed from Checkout UI per client request (`UPI QR + COD` only). |
