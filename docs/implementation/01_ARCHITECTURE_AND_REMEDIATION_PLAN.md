# 01. Architecture & Remediation Plan
## ADHYA FANCY GENERAL STORE — Production Hardening & Defect Remediation

- **Date**: 2026-12-25
- **Source of Truth**: Independent QA Audit (`docs/qa/independent-audit/01`–`15`)
- **Production Domain**: `https://adhya-fancy-and-general-store.vercel.app`
- **Backend / Database**: Render FastAPI (`e-commerce-platform-application-uzj0.onrender.com`) + Render Managed PostgreSQL 18.7 (`ecom_db_x6ui`)

## Remediation Scope
1. **P0 Critical (`BUG-017`, `BUG-018`)**:
   - `BUG-017` + `MF-01`: Add durable PostgreSQL-backed `stored_media` table (Alembic `0004_stored_media`) + cross-origin immutable media serving (`/media/public/{path}`, `/api/v1/media/public/{path}`) with `Cross-Origin-Resource-Policy: cross-origin`, fixing Render ephemeral disk data loss and `ERR_BLOCKED_BY_ORB`.
   - `BUG-018`: Enforce atomic `SELECT ... FOR UPDATE` inventory availability check during `POST /api/v1/checkout` and `POST /api/v1/cart/items` so tracked inventory can never oversell, even under concurrent checkouts.
2. **P1 High (`BUG-019`, `BUG-020`)**:
   - `BUG-019`: Implement single-flight automatic JWT refresh (`/api/v1/auth/refresh`) in `apiFetch`, clear stale session on failed refresh, and add strict `/admin` hydration + auth redirect guard to `/auth?next=/admin`.
   - `BUG-020` + `MF-03`: Add owner-scoped `GET /api/v1/orders/{order_id}/invoice/pdf` endpoint and "Download Invoice PDF" button in `/account`.
3. **P2 Medium (`BUG-021`–`BUG-027`)**:
   - `BUG-021`: Block non-staff access (`404`) to archived/unpublished products on `GET /api/v1/products/{slug_or_id}`.
   - `BUG-022`: Add `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, and safe `Content-Security-Policy` headers in `apps/web/next.config.ts`.
   - `BUG-023`: Reject `selling_price <= 0` for published manual products on `POST /api/v1/products`.
   - `BUG-024`: Sanitize HTML/script tags from product/category/review text fields (`sanitize_plain_text`).
   - `BUG-025`: Push `₹0` unpriced items to the end on `sort=price_asc` and clear `q` on `Reset Filters` in `/products`.
   - `BUG-026`: Gate `/wholesale` (`b2b-quotes`) and `ProductCard` (`wishlist`) queries on `Boolean(user && accessToken)`.
   - `BUG-027` + `MF-04`: Add accessible mobile/tablet hamburger drawer in `Navbar.tsx` and dynamic `usePathname()` active tab highlighting in mobile bottom navigation.
4. **P3 Low & Missing Features (`BUG-028`–`BUG-030`, `MF-02`, `MF-05`, `MF-08`)**:
   - `BUG-028`: Replace residual `"RSR Technologies"` / `"RSR Custom Gift"` text and compute Admin greeting using `Asia/Kolkata` IST hour.
   - `BUG-029` + `MF-08`: Create Adhya-branded `apps/web/src/app/not-found.tsx`.
   - `BUG-030`: Safely archive `"QA Test Notebook"` (`MANUAL-QA-001`) in production PostgreSQL without deleting historical order links.
   - `MF-02`: Add `PATCH /api/v1/catalogue-manager/products/{id}/images/reorder` + Admin UI reorder controls.
   - `MF-05`: Add Customer Support Tickets panel in `/account` wired to `GET/POST /api/v1/support/tickets`.
5. **Operational Reliability & 9-Month Readiness**:
   - Add deep readiness endpoint `GET /health/ready`, GitHub Actions scheduled uptime monitor (`.github/workflows/uptime-monitor.yml`), execute an isolated database backup & restore drill (measuring RTO/RPO), and deliver a formal 9-month SRE & SLA plan.
