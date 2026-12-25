# 08. Security Test Report
## ADHYA FANCY GENERAL STORE — Independent QA Audit

- **Testing Methodology**: Authorized, non-destructive OWASP/API/Auth/RBAC/Header verification against isolated test environment and read-only production HTTP inspection.

## 1. Security Test Results Summary

| Test ID | Security Control | Result | Details |
|---|---|---|---|
| **TC288 (Backend)** | FastAPI HTTP Security Headers | **PASS** | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` all present. |
| **TC288 (Frontend)** | Vercel Next.js HTTP Security Headers | **FAIL (`BUG-022`)** | Live `https://adhya-fancy-and-general-store.vercel.app/*` has `HSTS` only; **MISSING** `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, and `Content-Security-Policy`. |
| **TC028 / TC293** | Admin Route & API Authorization | **PARTIAL (`BUG-019`)** | Backend strictly blocks unauthenticated (`401`) and customer (`403`) requests; **Frontend `/admin` route fails to redirect logged-out users** and leaks the Admin UI shell + `"ADHYA FANCY · super_admin"` header. |
| **TC291** | Invalid / Tampered JWT Rejection | **PASS** | Rejected with `401 Unauthorized`. |
| **TC034** | Brute-Force Login Lockout | **PASS** | 5 failed attempts return `401`; 6th & 7th return `429 Too Many Requests`. |
| **TC129 / TC292** | Customer Data Isolation (IDOR) | **PASS** | Customer B blocked from deleting Customer A's address (`404`), viewing Customer A's order (`403/404`), and downloading Customer A's invoice (`403`). |
| **TC284** | Staff RBAC Enforcement | **PASS** | `printing_operator` / restricted roles blocked (`403`) from `products:manage` endpoints (verified in `test_enterprise_backend.py`). |
| **TC295** | SQL Injection Resistance (`' OR '1'='1`) | **PASS** | Safely parameterized by SQLAlchemy (`200 OK`, `total=0`, zero SQL error). |
| **TC296** | Stored XSS Input Sanitization | **FAIL (`BUG-024`)** | `POST /api/v1/products` stores raw `<script>alert(1)</script>` in `products.name` without HTML stripping/sanitization. |
| **TC297** | File Upload Validation | **PASS** | `.exe` upload rejected with `400 Bad Request`; 6th product image rejected with `400`. |
| **TC299** | Secrets Exposure Check | **PASS** | No DB credentials, `SECRET_KEY`, or private API keys exposed in frontend HTML/JS bundles. |
| **TC302** | Safe Error Handling | **PASS** | 401/403/404/422 responses return structured JSON `detail` without Python stack traces or DB URLs. |

## 2. Security Risk Rating
- **High Risk**: `BUG-019` (Admin UI route lacks client/middleware auth guard and token refresh).
- **Medium Risk**: `BUG-022` (Missing frontend clickjacking/MIME/CSP headers on Vercel), `BUG-024` (Unsanitized HTML/script tags accepted in product text fields).
