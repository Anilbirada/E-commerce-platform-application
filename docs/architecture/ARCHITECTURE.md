# Technical Architecture & Module Breakdown
## RSR Technologies — Enterprise E-Commerce Platform

## 1. High-Level Architecture

```
[ Next.js Web App (apps/web) ]      [ React Native Expo App (apps/mobile) ]
               |                                      |
               +------------------+-------------------+
                                  |
                                  v
              [ Express.js API Gateway / BFF (apps/api-gateway) ]
              - Request routing, response aggregation, rate-limit proxy
              - WebSocket / real-time notifications, frontend orchestration
                                  |
                                  v
              [ FastAPI Core Commerce Backend (apps/backend) ]
              - Single source of truth for business rules & PostgreSQL
              - Modular domains, SQLAlchemy 2.0 + Alembic, Pydantic v2
                                  |
        +-------------------------+-------------------------+
        |                         |                         |
        v                         v                         v
  [ PostgreSQL ]            [ Redis + Celery ]      [ S3-Compatible Storage ]
  Primary Relational DB     Cache, Rate Limit,      Product media, private
  (ACID, Ledger, Audit)     Async Jobs (PDF/Email)  print/custom docs
```

## 2. Monorepo Structure
- `apps/web` — Next.js (App Router), React, TypeScript, Tailwind CSS, shadcn/ui, Framer Motion, TanStack Query, Zustand, React Hook Form + Zod.
- `apps/mobile` — React Native + Expo, TypeScript, sharing API contracts.
- `apps/api-gateway` — Node.js, Express.js, TypeScript (thin BFF/gateway).
- `apps/backend` — Python 3.12, FastAPI, SQLAlchemy, Alembic, Pydantic, Celery, Pytest.
- `packages/shared-types` — Shared TypeScript types & API contracts.
- `packages/design-tokens` — Centralized colour, typography, spacing, radius, shadow tokens.
- `packages/api-client` — Shared typed HTTP client.
- `infrastructure/` — Docker, Docker Compose, Nginx, backup scripts, CI/CD.
- `docs/` — SRS, Architecture, Database ER & Dictionary, API Plan, Testing, Deployment.

## 3. Core Engineering Principles
1. **Single Business Logic Owner:** FastAPI owns all pricing, inventory, order, payment, tax, and RBAC rules. Express.js never duplicates commerce logic.
2. **Server-Side Authority:** Totals, discounts, and taxes are computed on the backend inside ACID transactions. Checkout accepts orders even when stock is unavailable.
3. **Concurrency Safety:** Inventory reservations use row-level locking (`SELECT ... FOR UPDATE`) and an append-only `stock_movements` ledger. Reservations can exceed stock on hand to record outstanding demand.
4. **Idempotency:** Checkout submissions and payment webhooks use idempotency keys and unique event IDs.
5. **Security:** Argon2id password hashing, JWT + HttpOnly cookies / bearer tokens, 13-role RBAC + object-level ownership checks, private object storage with signed URLs, audit logging.
