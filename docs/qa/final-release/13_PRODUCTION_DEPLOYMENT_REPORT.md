# 13. Production Deployment Report
## ADHYA FANCY GENERAL STORE

- **Deployment Date**: 2026-12-25
- **Git Branch & Code Commit**: `feature/ecommerce-platform` @ `89b076c` (`https://github.com/Anilbirada/E-commerce-platform-application.git`)
- **Official Customer Domain**: https://adhya-fancy-and-general-store.vercel.app (legacy `https://rsr-ecommerce-web.vercel.app` permanent `308` redirect preserved)
- **Vercel Production Deployment ID**: `dpl_DmyiNQFm9EELUwffef88Zz28QBgj` (`READY`, build duration `41.6s`)
- **Render Backend Service**: https://e-commerce-platform-application-uzj0.onrender.com (Auto-deployed from `89b076c`)
- **Database Migration Status**: `0004_stored_media` applied cleanly to Render Managed PostgreSQL 18.7 (`ecom_db_x6ui`)

## Live Post-Deployment Smoke Verification
| Check | Live Production Output | Status |
|---|---|---|
| Vercel `/` HTTPS & Security Headers | `200 OK`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `CSP: PRESENT` | **PASS** |
| Branded 404 (`/this-page-does-not-exist-qa-404`) | `404`, contains `"ADHYA FANCY GENERAL STORE"` & `"Browse Products"` | **PASS** |
| Render `/health/ready` | `200 OK`, `{"status":"ready","database":"connected","active_products":337,"stored_media_objects":0}` | **PASS** |
| Live Price Asc Sort (`/api/v1/products?sort=price_asc&page_size=5`) | First 3: `Colour A4 Paper (₹2)`, `Erasers (₹5)`, `Shorpner (₹5)` | **PASS** |
| QA Test Data Cleanup (`BUG-030`) | `QA Test Notebook` absent from live storefront (`total_active: 337`) | **PASS** |
| Rollback Readiness | Previous Vercel deployment `dpl_76Kh2zc2Sxhbm3oQEm78Rqq5MxwE` available for instant rollback; Alembic `0004_stored_media` has reversible `downgrade()` | **VERIFIED** |
