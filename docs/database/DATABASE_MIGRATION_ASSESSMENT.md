# Adhya Fancy General Store — Database Migration Assessment

**Date:** 2026-12-22  
**Prepared by:** RSR Technologies (Principal Database & Backend Engineering)

---

## 1. Existing Database Architecture Audit

| Component | File | Current Configuration / Finding |
|---|---|---|
| Settings Loader | `apps/backend/app/core/config.py` | Default `DATABASE_URL = "sqlite:///./dev_ecommerce.db"`; reads `.env` and `../../.env`. Did not auto-normalize `postgresql://` -> `postgresql+psycopg://` or block SQLite in production. |
| SQLAlchemy Engine | `apps/backend/app/core/database.py` | Uses `create_engine` with `pool_pre_ping=True`, `pool_size=10`, `max_overflow=20`, `pool_recycle=1800` for PostgreSQL. Missing explicit `pool_timeout` and `connect_timeout`. |
| Alembic Config | `apps/backend/alembic/env.py`, `alembic.ini` | Uses `settings.DATABASE_URL` dynamically; 3 migrations present (`0001_enterprise_schema`, `0002_performance_indexes`, `0003_order_items_fulfilment`). |
| Health Check | `apps/backend/app/api/v1/health.py` | Only exposed `GET /api/v1/health`; lacked dedicated `GET /health/database` with safe `503` error handling. |
| Frontend (`apps/web`) | `apps/web/src/lib/api.ts` | Browser does not connect to PostgreSQL directly; communicates via `NEXT_PUBLIC_API_URL`. No `NEXT_PUBLIC_DATABASE_URL` present. |
| Automated Tests | `apps/backend/tests/conftest.py` | Strictly isolated from production via `sqlite:///./dev_ecommerce.db` and `tempfile` SQLite DBs in `test_enterprise_backend.py`. |

---

## 2. Target New PostgreSQL Database Inspection
- **Provider / Region**: Render Managed PostgreSQL (`oregon`)
- **Engine Version**: PostgreSQL 18.7
- **Database Name**: `ecom_db_x6ui`
- **Initial State**: Clean database (`0` existing tables in `public` schema).
- **Security**: SSL (`sslmode=require`) verified for external connections; credentials kept strictly in git-ignored `.env` / `.env.render` and hosting environment variables.

---

## 3. Required Remediation Actions
1. Normalize `postgresql://` and `postgres://` URLs automatically to `postgresql+psycopg://` in `config.py`.
2. Enforce a production guard in `config.py` so `APP_ENV=production` refuses any `sqlite://` fallback.
3. Add `pool_timeout=30` and `connect_timeout=10` to `database.py`.
4. Add `GET /health/database` and `GET /api/v1/health/database` returning safe JSON without leaking credentials.
5. Apply Alembic migrations (`0001` -> `0002` -> `0003`) to `ecom_db_x6ui`, seed authoritative business settings & 16 categories, and import the approved 324-product catalogue idempotently.
