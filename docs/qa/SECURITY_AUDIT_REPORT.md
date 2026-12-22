# Adhya Fancy General Store — Security Audit Report

**Date:** 2026-12-22 | **Auditor:** Application Security & QA (RSR Technologies)

## Verified Controls
- **Authentication & Passwords**: Argon2id hashing, JWT access/refresh tokens, 5-attempt login lockout (`HTTP 429`), duplicate email `409`, invalid OTP `400`.
- **RBAC & Object-Level Authorization**: 13 roles enforced server-side (`require_permissions`/`require_roles`); unauthenticated `/api/v1/admin/*` returns `401`/`403`; Customer A isolated from Customer B's orders, addresses, wishlist, and private printing files.
- **Input & Upload Security**: Parameterized SQLAlchemy queries (`q=' OR 1=1--` returns `0`); `.exe` printing upload rejected (`400`).
- **HTTP Security Headers (`BUG-010` Fixed)**: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` enforced on all FastAPI responses and verified in `test_security_headers_health_database_and_bff_storefront`.
- **Database Security**: SSL (`sslmode=require`) on Render PostgreSQL 18.7; production guard blocks `sqlite://` fallback when `APP_ENV=production`; zero credentials committed to Git or exposed in `NEXT_PUBLIC_*`.
- **Payment Integrity**: UPI QR orders stay `pending` / `pending_verification` until authorized admin verification; duplicate verification & refunds blocked (`409`).
