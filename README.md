# RSR Technologies — Enterprise E-Commerce & Digital Retail Management Platform

## Live Deployment
- **Production Storefront:** https://adhya-fancy-and-general-store.vercel.app
- **Login / Register:** https://adhya-fancy-and-general-store.vercel.app/auth
- **Admin Dashboard:** https://adhya-fancy-and-general-store.vercel.app/admin
- **Customer Account:** https://adhya-fancy-and-general-store.vercel.app/account

## 1. Project Overview
A full-stack, production-grade digital retail management ecosystem built by **RSR Technologies** to convert a physical retail store into a unified online B2C and B2B commerce platform.

## 2. Business Objectives
- Digitize an existing physical retail shop across **16 primary categories** and **228+ product/service listings**.
- Support retail (B2C) and wholesale/corporate (B2B) ordering in **INR (₹)** (`Asia/Kolkata`).
- Provide specialized **Online Xerox & Document Printing** and **Customized Gift Design Studio** workflows alongside physical retail.
- Keep all store branding, contact details, hours, policies, and feature flags dynamically configurable from the Admin Portal.

## 3. Major Application Features
- **Customer Portal (`apps/web`):**
  - Luxury storefront with promotional hero carousel, 16-category sticky left sidebar + mobile drawer, live search suggestions, Grid/List views, 3-column product detail pages with full-screen image zoom, persistent/guest cart merging, multi-step checkout (Home Delivery & Store Pickup), order tracking, wishlist, and modular AI Shopping Assistant.
- **Admin Portal (`/admin`):**
  - Real-time PostgreSQL/SQLAlchemy dashboard KPIs, Product & Category CRUD, **Real Product Catalogue Manager** (CSV/JSON bulk import with preview & batch rollback, reference price history, photo upload/management, approval queue), Inventory & Stock Movement Ledger, Order Status Management, Printing Staff Queue, 13-role RBAC, and Business Settings configuration.
- **Online Printing (`/printing`) & Customization Studio (`/customization`):**
  - PDF/DOCX/JPG/PNG upload with configurable pricing engine + manual quote fallback; interactive canvas editor for custom mugs, T-shirts, phone covers, and photo frames.
- **B2B & Corporate Portal (`/b2b`):**
  - Business registration with GSTIN, wholesale pricing tiers, and bulk quotation requests (RFQs).

## 4. Technology Stack
- **Frontend:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, TanStack Query, Zustand, Framer Motion, Lucide Icons.
- **API Gateway / BFF:** Node.js, Express.js, TypeScript, Helmet, CORS, Rate Limiting, `http-proxy-middleware`.
- **Core Backend:** Python 3.12, FastAPI, SQLAlchemy 2.0, Alembic, Pydantic v2, Argon2id (`argon2-cffi`), PyJWT, Celery, Pytest.
- **Database & Cache:** PostgreSQL 16 (SQLite supported for local development/testing), Redis 7.
- **Mobile:** React Native + Expo (`apps/mobile`).
- **Infrastructure:** Docker, Docker Compose, Nginx.

## 5. Folder Structure
```text
├── apps/
│   ├── web/            # Next.js customer storefront & admin portal
│   ├── mobile/         # React Native (Expo) mobile application
│   ├── api-gateway/    # Express.js BFF & API proxy
│   └── backend/        # FastAPI core commerce engine, models, workers & tests
├── packages/
│   ├── design-tokens/  # Shared colour, typography, spacing & shadow tokens
│   ├── shared-types/   # Shared TypeScript DTO contracts
│   └── api-client/     # Shared typed HTTP client
├── infrastructure/
│   ├── docker/         # Dockerfiles for backend, gateway & web
│   └── nginx/          # Reverse proxy configuration
├── docs/               # SRS, Architecture, Database ER, API Plan & QA Reports
├── .env.example        # Safe environment variable template
├── .gitignore
├── docker-compose.yml
└── package.json
```

## 6. Setup & Execution Instructions

### Environment Variables
Copy `.env.example` to `.env` and fill in your credentials. **Never commit `.env` or secrets to Git.**

### Python Backend (`apps/backend`)
```powershell
cd apps/backend
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
alembic upgrade head   # or start uvicorn to auto-initialize dev DB
.\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8001
```
- OpenAPI Swagger UI: `/docs`

### Express API Gateway (`apps/api-gateway`)
```powershell
npm.cmd install
npm.cmd run build:packages
npm.cmd run build:gateway
$env:BACKEND_URL="http://127.0.0.1:8001"
npm.cmd run start
```

### Next.js Web App (`apps/web`)
```powershell
npm.cmd run build:web
npm.cmd run start --workspace=apps/web
```

### Testing
```powershell
cd apps/backend
.\.venv\Scripts\pytest.exe -v
```

### Docker Production Deployment
```powershell
docker compose up -d --build
```

## 7. Security Considerations
- Passwords hashed with **Argon2id**; JWT access & refresh tokens with session revocation.
- 13-role **RBAC** + object-level ownership checks (customers can only access their own orders, addresses, and private print files).
- Server-side price, tax, and coupon calculations; idempotent checkout & payment webhook handling.
- Private document uploads stored separately from public product media with extension and size validation.

## 8. Current Development Status
- Core commerce, 16-category real-world product catalogue, 128 extracted WebP product images, Admin Portal, Printing, Customization, B2B, and backend test suite (**8/8 passing**) are implemented and verified.
- Live payment gateway keys (Razorpay/Cashfree), S3 object storage, SMTP/WhatsApp, and AI provider keys remain configurable via `.env` and `/admin` Business Settings.
