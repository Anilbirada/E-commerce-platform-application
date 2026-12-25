# 10. Security Verification Report
## ADHYA FANCY GENERAL STORE

| Control | Before Remediation | After Remediation | Status |
|---|---|---|---|
| **Vercel Frontend Security Headers (`BUG-022`)** | `HSTS` only (missing XFO, XCTO, CSP) | `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `CSP` configured on `/(.*)` | **VERIFIED** |
| **FastAPI Backend Security Headers (`BUG-010`)** | Present | Present + `CORP: cross-origin` on public media | **VERIFIED** |
| **Admin Route & Token Expiry (`BUG-019`)** | Rendered Admin shell with `401` error | Single-flight `/auth/refresh` + automatic session wipe + redirect to `/auth?next=/admin` | **VERIFIED** |
| **Invoice IDOR & Ownership (`BUG-020`)** | Admin-only (`403` for owner) | Owner `200 (%PDF)`, other customer `403`, unauthenticated `401` | **VERIFIED** |
| **Archived Product Exposure (`BUG-021`)** | Public `200 OK` by slug | Public `404 Not Found`; Staff `200 OK` | **VERIFIED** |
| **XSS Input Sanitization (`BUG-024`)** | Raw `<script>` stored | `sanitize_plain_text()` strips `<script>` and HTML tags | **VERIFIED** |
| **SQLi, Brute-Force Lockout, File Type Validation** | Passing | Passing (`429` lockout, `.exe` `400`, parameterized SQLAlchemy) | **VERIFIED** |
