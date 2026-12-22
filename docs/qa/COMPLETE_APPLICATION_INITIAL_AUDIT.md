# Adhya Fancy General Store — Complete Application Initial Audit

**Date:** 2026-12-22 | **Organization:** RSR Technologies

## 1. Architecture & Stack
- **Frontend**: Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, TanStack Query, Zustand, Lucide Icons — deployed on Vercel (`rsr-ecommerce-web.vercel.app` / `adhya-fancy-and-general-store.vercel.app`).
- **API Gateway**: Express.js (`apps/api-gateway`) with Helmet, CORS, Rate Limiting, BFF aggregation.
- **Core Backend**: FastAPI + SQLAlchemy 2.0 + Alembic + Argon2id + PyJWT + GZipMiddleware + Redis/TTL Cache — deployed on Render (`e-commerce-platform-application-uzj0.onrender.com`).
- **Database**: Render Managed PostgreSQL 18.7 (`ecom_db_x6ui`, 70 tables, Alembic `0003_order_items_fulfilment`).

## 2. Independent Audit Findings
- **Working Modules**: Customer Auth, 13-Role RBAC, 16 Categories, 324 PDF Products, Search, Cart, Coupons, PIN Validation (`560105`), UPI QR & Admin Verification, COD, Partial Fulfilment, Invoice PDF, Printing Quote Engine, Contact & Google Maps.
- **Newly Discovered Defects in This Audit**:
  - **BUG-010 (P2)**: Missing HTTP security headers on FastAPI backend (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`).
  - **BUG-011 (P2)**: Internal PDF ingestion fields (`pdf_page`, `price_status`, blank `size`) displayed on customer Product Detail Pages.
  - **BUG-012 (P2)**: Missing GitHub Actions CI/CD automated regression gate.
  - **BUG-013 (P3)**: `/products` category/subcategory clicks did not sync URL query params or `<h1>` heading.
  - **BUG-014 (P1 Critical/High — Live Production)**: `resolveMediaUrl()` prefixed `/media/product-images/pdf-catalogue/page_*.webp` with the Render backend origin, causing HTTP `404` + `net::ERR_BLOCKED_BY_ORB` on every product card & PDP image in production (where WebP assets are hosted on Vercel's `public/` CDN).
  - **BUG-015 (P2)**: Customer PDP descriptions included `"extracted from client PDF catalogue (Page N)"` and jewellery fallback defaulted to `paper.svg`.
  - **BUG-016 (P2)**: `/checkout` had nested `<a>` inside `<button>` for Store Pickup Maps link, skipped step number `3` on Store Pickup, unformatted 1-decimal INR amounts (`₹700.4`), and homepage trust strip advertised Cards/NetBanking not enabled in checkout.
