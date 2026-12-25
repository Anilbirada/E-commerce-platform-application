# 05. API & Integration Verification Report
## ADHYA FANCY GENERAL STORE

| API / Integration Contract | Endpoint | Verification Status | Evidence |
|---|---|---|---|
| **Durable Public Media Delivery** | `GET /media/public/{path}` & `GET /api/v1/media/public/{path}` | **PASS** | Serves from PostgreSQL `stored_media` even after local disk wipe; emits `CORP: cross-origin` + `immutable` cache (`test_bug017`). |
| **Image Gallery Reordering** | `PATCH /api/v1/catalogue-manager/products/{id}/images/reorder` | **PASS** | Persists `display_order` & `is_primary`, invalidates public cache (`test_bug017`). |
| **Atomic Checkout Stock Reservation** | `POST /api/v1/cart/items`, `POST /api/v1/checkout` | **PASS** | Rejects oversell with `409 Conflict` under single and concurrent requests (`test_bug018`). |
| **Customer Invoice PDF Download** | `GET /api/v1/orders/{order_id}/invoice/pdf` | **PASS** | Owner receives `200 OK` (`%PDF`), other customer `403`, unauthenticated `401` (`test_bug020`). |
| **Archived Product Protection** | `GET /api/v1/products/{slug}` | **PASS** | Non-staff receives `404`; staff receives `200` (`test_bug021`). |
| **Zero-Price & XSS Validation** | `POST /api/v1/products` | **PASS** | `selling_price=0` returns `400`; `<script>` stripped (`test_bug021_bug023_bug024_bug025`). |
| **Deep Readiness Probe** | `GET /health/ready` | **PASS** | Verifies DB connection, active product count, and `stored_media` table (`test_bug021_bug023_bug024_bug025`). |
| **Express API Gateway** | `apps/api-gateway` | **PASS** | `3/3` gateway tests pass (health, BFF aggregation, `502` error propagation). |
| **JWT Auto-Refresh Integration** | `POST /api/v1/auth/refresh` via `apiFetch` | **PASS** | Single-flight refresh retry on `401` + automatic session wipe & `/admin` redirect on failure. |
