# Adhya Fancy General Store — Existing Application Assessment & Requirement Traceability Matrix

**Prepared by:** RSR Technologies (Enterprise Architecture & QA)  
**Date:** 2026-12-16  
**Target Business:** ADHYA FANCY GENERAL STORE (`Adhyafancygeneralstore@gmail.com`)

---

## 1. Existing Application Assessment Report

### 1.1 Architecture Overview
- **Frontend (`apps/web`)**: Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, TanStack Query, Zustand, Framer Motion, Lucide Icons. TypeScript check passes (`tsc --noEmit`).
- **API Gateway (`apps/api-gateway`)**: Express.js + `http-proxy-middleware` + Helmet + CORS + Rate Limiting. Unit tests pass (3/3).
- **Core Backend (`apps/backend`)**: Python 3.12, FastAPI, SQLAlchemy 2.0, Argon2id, PyJWT, Pydantic v2. Pytest suite passes (10/10).
- **Critical Architectural Defect**: `apps/web/src/app/api/v1/*` contains a second, disconnected Next.js serverless implementation backed by browser cookies and in-memory stores (`authRegistry.ts`, `orderStore.ts`, `wishlistStore.ts`, `snapshotStore.ts`). This duplicates business logic and bypasses PostgreSQL/FastAPI.

### 1.2 Feature Classification

| Feature Area | Status | Findings & Gaps |
|---|---|---|
| Customer Auth (Register/Login/JWT/Lockout) | **Working** | FastAPI Argon2id + JWT + refresh + account lockout works and is tested. Frontend `auth/page.tsx` works. |
| Admin Auth & 13-Role RBAC | **Working** | 13 roles & permissions seeded in FastAPI; `require_permissions` / `require_roles` enforced. |
| 16 Categories & Subcategories | **Working** | All 16 primary categories + subcategories seeded in `seed.py` and rendered in `CategorySidebar.tsx`. |
| Product Catalogue & Variants | **Partially Working** | Models support variants, images, SKU, MRP, retail & wholesale pricing. Admin UI lacks full category/subcategory CRUD & variant editor. |
| Product Search, Filters & Comparison | **Partially Working** | Backend supports search, category/subcategory, price, brand, sort. Frontend lacks product comparison & recently viewed persistence. |
| Shopping Cart & Coupons | **Working** | Persistent DB cart, guest cart merge, save-for-later, server-side coupon & GST calculation. |
| Checkout & Order Creation | **Partially Working** | Backend `/checkout` is atomic & idempotent. Frontend `checkout/page.tsx` skips actual payment processing (Razorpay/UPI QR) and immediately shows "Order Confirmed!". |
| Razorpay Payment Integration | **Partially Working** | Backend has `/payments/create`, `/verify`, `/webhook/{provider}`, but does not call Razorpay Orders API when keys are configured and frontend does not launch Razorpay Checkout. |
| UPI QR Code Payment | **Missing** | No UPI QR image uploaded in repo yet; no UPI QR checkout modal, UTR/reference submission, or Admin UPI payment verification workflow. |
| Printing Services & Price Engine | **Partially Working** | Document upload & quote endpoint work. Seeded B&W double-side is ₹3 instead of ₹4; missing explicit `pricing_basis` (per-page/per-sheet/per-job/per-item), Aadhaar/A4 lamination rules, and Admin price rule editor. |
| Customized Gift Printing | **Partially Working** | Templates & design studio exist (`/customization`). Needs full approval/revision workflow and integration with checkout/payment. |
| Wholesale / B2B & Customer Classification | **Partially Working** | `BusinessProfile` and bulk RFQs exist. Missing explicit customer classification (`individual`, `wholesale`, `business`) and `/wholesale` navigation. |
| Delivery & PIN Code Validation | **Working** | 6-digit Indian PIN validation (non-zero start), exact required messages, serviceable PIN DB table, and Admin PIN manager work. |
| Admin Dashboard & Reports | **Partially Working** | Real DB KPIs, Orders, Inventory, Catalogue Manager, Delivery PINs exist. Missing Payment Management, Customer Directory, Printing Price Rules UI, Category CRUD UI, and Revenue Reports. |
| Contact Page & Wishlist Route | **Missing** | `/contact` and `/wishlist` dedicated routes are missing; `Wholesale` link missing in primary nav. |
| Database Migrations (Alembic) | **Requires Improvement** | `alembic/versions/` is empty; schema relies on `create_all` + `_ensure_catalogue_columns()`. |
| Authoritative Client Settings | **Requires Improvement** | `BusinessSetting` defaults to `[TO BE PROVIDED]` instead of Adhya Fancy General Store's authoritative details. |

---

## 2. Requirement Traceability Matrix (RTM)

| Req ID | Requirement | Target Implementation | Verification / Test Case |
|---|---|---|---|
| REQ-01 | Single source of truth backend (no duplicate fake APIs) | Proxy `/api/v1/*` in `apps/web` to FastAPI/Gateway; remove cookie-store business logic | Integration tests against FastAPI |
| REQ-02 | Authoritative client details in configurable settings | Seed `ADHYA FANCY GENERAL STORE`, Yaranadahalli 560105, phones, email in `BusinessSetting` | `GET /api/v1/settings` & `/contact` |
| REQ-03 | Required Customer Navigation & Pages | Add `/contact`, `/wishlist`, `/wholesale` (or `/b2b`), update `Navbar.tsx` | Playwright / route render checks |
| REQ-04 | Razorpay & UPI QR Payment Integration | Real Razorpay Orders API + Checkout modal; UPI QR config + UTR submission + Admin verification | Pytest payment & UPI verification tests |
| REQ-05 | Printing Services & Pricing Basis | Update rules (B&W ₹2/₹4, Colour ₹10/₹20, Lamination ₹60/₹30, Custom ₹250/₹450/₹750) + `pricing_basis` + Admin CRUD | Pytest printing quote & admin rule tests |
| REQ-06 | Customer Classification (Individual/Wholesale/Business) | Add `customer_type` on `User` + Admin classification endpoint + UI | Pytest & UI verification |
| REQ-07 | Complete Admin Portal | Add Payments, Customers, Categories, Printing Rules, Reports tabs to `/admin` | Admin API tests + UI verification |
| REQ-08 | Alembic Migrations & Backup Docs | Create Alembic migration script & backup/restore runbook | `alembic upgrade head` verification |
