# Adhya Fancy Store — Enterprise E-Commerce Platform

A complete, production-ready digital retail management platform built for physical retail digitization with B2C, B2B, Online Xerox & Printing, Customized Gift Design Studio, Admin & Inventory Management, and Mobile App support.

## Architecture
- **Web Storefront (`apps/web`)**: Next.js (App Router), React, TypeScript, Tailwind CSS, TanStack Query, Zustand, Framer Motion.
- **API Gateway / BFF (`apps/api-gateway`)**: Node.js, Express.js, TypeScript, Helmet, CORS, Rate Limiting.
- **Core Commerce Engine (`apps/backend`)**: Python 3.12, FastAPI, SQLAlchemy 2.0, Alembic, Pydantic v2, Argon2id, Celery, Pytest.
- **Mobile App (`apps/mobile`)**: React Native + Expo sharing backend APIs.
- **Shared Packages (`packages/*`)**: `@rsr/design-tokens`, `@rsr/shared-types`, `@rsr/api-client`.
- **Infrastructure (`infrastructure/`)**: Docker, Docker Compose, Nginx, PostgreSQL 16, Redis 7.

## Local Development
1. Copy `.env.example` to `.env` and configure secrets.
2. Backend:
   ```powershell
   cd apps/backend
   .\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
   ```
3. Express API Gateway:
   ```powershell
   npm.cmd run dev:gateway
   ```
4. Next.js Web App:
   ```powershell
   npm.cmd run dev:web
   ```

## Production Deployment (Docker Compose)

Before deploying, configure `.env` with a strong, unique `POSTGRES_PASSWORD` and `SECRET_KEY`. Set `APP_ENV=production`, `DEBUG=false`, and `NEXT_PUBLIC_SITE_URL` to the public HTTPS URL for the site. Configure live payment and OTP providers before disabling their test modes. Do not commit `.env` or share its secrets.

The web container calls the API through the same-origin `/api/v1` path, routed by Nginx. Only Nginx is published to the host; configure HTTPS at your hosting provider or place a TLS-terminating reverse proxy in front of it. Persist the PostgreSQL volume and back it up.

Then start the stack:

```powershell
docker compose up -d --build
```
