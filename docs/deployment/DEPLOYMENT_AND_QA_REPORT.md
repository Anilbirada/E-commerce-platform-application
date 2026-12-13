# Deployment, Backup & Final QA Report

## 1. Local & Production Setup
- **Environment Variables:** Copy `.env.example` to `.env`. Never commit `.env` to Git.
- **Database Migrations:** `cd apps/backend && alembic upgrade head` (or `Base.metadata.create_all` on initial boot).
- **PostgreSQL Backups:**
  ```bash
  pg_dump -U postgres -Fc ecommerce_db > backup_$(date +%F).dump
  ```
- **Restore:**
  ```bash
  pg_restore -U postgres -d ecommerce_db --clean backup_YYYY-MM-DD.dump
  ```

## 2. Client Onboarding Checklist (Missing External Credentials)
The following items are intentionally configurable via `.env` and the Admin Portal (`/admin` -> Business Settings) without code changes:
- Store legal/display name, logo, owner name, address, phone, WhatsApp, email, GSTIN
- Opening hours, weekly holidays, delivery PIN codes
- Razorpay / Cashfree live API keys & webhook secrets (`PAYMENT_TEST_MODE=false` when live)
- S3 / MinIO bucket credentials (`STORAGE_BACKEND=s3` for production)
- SMTP / WhatsApp Business API credentials
- OpenAI-compatible AI API key (`AI_API_KEY`)

## 3. Automated QA Test Results (Observed)
- **FastAPI Backend Suite (`pytest -v`):** 5/5 passed:
  - `test_health_and_sixteen_categories` — PASSED
  - `test_unauthenticated_cannot_access_admin` — PASSED (401)
  - `test_rbac_enforcement` — PASSED (403 for printing_operator on admin orders, 200 on printing queue)
  - `test_full_commerce_security_and_concurrency` — PASSED (stock reservation, idempotent checkout replay, 403 cross-customer order isolation, 409 oversell prevention, HMAC payment verification, idempotent webhook)
  - `test_printing_customization_b2b_and_ai` — PASSED (quote engine, private file download 403 isolation, customization project, B2B RFQ, grounded AI search)
