# 08. Final Manual Test Execution Report
## ADHYA FANCY GENERAL STORE

All critical and high-priority defects identified in the independent audit were retested across backend, frontend build, and live production endpoints:
- **BUG-017 (Media Persistence)**: Verified DB-backed media serving survives local disk deletion and renders with `resolveMediaUrl()` in both Admin `ProductManager` and Customer `ProductVisual`.
- **BUG-018 (Concurrent Overselling)**: Verified single-user oversell blocked (`409`) and 2-thread simultaneous checkout on stock=3 allows strictly `1` order (`201`) and rejects the second (`409`).
- **BUG-019 (Admin Session Guard)**: Verified `/admin` redirects unauthenticated/expired sessions cleanly to `/auth?next=/admin` without rendering the Admin shell, and `apiFetch` performs single-flight `/auth/refresh`.
- **BUG-020 (Customer Invoice PDF)**: Verified order owner downloads valid `%PDF` via `GET /api/v1/orders/{id}/invoice/pdf` while other users receive `403` and anonymous receives `401`.
- **BUG-021–BUG-030**: Verified archived PDP `404`, Vercel security headers, `₹0` rejection, XSS stripping, `price_asc` sort + Reset Filters, auth-gated `/wholesale` & wishlist queries, mobile/tablet hamburger drawer + `usePathname()` bottom-nav highlight, Adhya branding + IST greeting, custom 404 page, and archived `QA Test Notebook` (`337` active business products on production).
