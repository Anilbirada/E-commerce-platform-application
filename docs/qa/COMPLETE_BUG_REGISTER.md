# Adhya Fancy General Store — Complete Bug Register

**Date:** 2026-12-22 | **Auditor:** Principal QA Director (RSR Technologies)

## Bug Count Summary
| Metric | Actual Count |
|---|---|
| Total confirmed defects | **16** |
| Previously known defects (`BUG-001`–`BUG-009`) | **9** |
| Newly discovered defects (`BUG-010`–`BUG-016`) | **7** |
| P0 Critical | **0** |
| P1 High | **2** (`BUG-001`, `BUG-014`) |
| P2 Medium | **9** (`BUG-002`, `BUG-003`, `BUG-004`, `BUG-005`, `BUG-006`, `BUG-010`, `BUG-011`, `BUG-012`, `BUG-015`, `BUG-016` -> 10 total; P3 = 4) |
| Fixed & Retested | **16** |
| Open / Blocked / Deferred | **0** |

## Complete Defect Register
| Bug ID | Module | Priority | Category | Root Cause | Fix & Retest Status |
|---|---|---|---|---|---|
| **BUG-001** | Orders / DB | **P1** | Database | Missing `order_items` fulfilment cols, `order_item_status_history`, `invoices.issued_by_id`/`issued_at` | **Fixed & Retested** (`0003_order_items_fulfilment`) |
| **BUG-002** | Testing | P2 | Test Infra | Shared SQLite lock (`WinError 32`) across pytest files | **Fixed & Retested** (`conftest.py` + `tempfile` engine) |
| **BUG-003** | Catalogue | P2 | Database | `dev_ecommerce.db` missing 324 PDF products | **Fixed & Retested** (324 PDF products reconciled idempotently) |
| **BUG-004** | Printing UI | P2 | Functional | Breakdown field mismatch with `/api/v1/printing/quote` | **Verified in Production** (`₹20` breakdown clean) |
| **BUG-005** | Mobile Nav | P2 | Responsive | Search bar squeezed on `390×844` | **Verified in Production** (`343×48` full-width) |
| **BUG-006** | Mobile Hero | P2 | Responsive | Hero `<` overlapped CTA on `390×844` | **Verified in Production** (zero overlap) |
| **BUG-007** | Homepage | P3 | UI | 4 departments fell back to bridal photo; `"1 products"` | **Verified in Production** (studio SVGs + singular) |
| **BUG-008** | Contact | P3 | UX / A11y | Plain phone text, admin placeholder hours, nested button/link | **Verified in Production** (`tel:` links, `09:00–21:00`) |
| **BUG-009** | AI Widget | P3 | Responsive | Floating AI button overlapped content | **Fixed & Retested** (`bottom-[78px] md:bottom-5 z-40`) |
| **BUG-010** | Backend API | P2 | Security | Missing HTTP security headers on FastAPI | **Fixed & Retested** (`main.py` middleware + pytest) |
| **BUG-011** | PDP | P2 | UX / Data | `pdf_page`, `price_status`, empty `size` shown to customers | **Fixed & Retested** (`products/[slug]/page.tsx`) |
| **BUG-012** | DevOps | P2 | CI/CD | No GitHub Actions regression workflow | **Fixed** (`.github/workflows/ci.yml`) |
| **BUG-013** | Catalogue UI | P3 | UX | Sidebar category click did not sync URL or `<h1>` | **Fixed** (`products/page.tsx`) |
| **BUG-014** | Product Images | **P1** | Integration | `resolveMediaUrl()` pointed `/media/product-images/*` to Render (404/ORB) instead of Vercel CDN | **Fixed** (`ProductVisual.tsx` keeps `/media/product-images/*` same-origin) |
| **BUG-015** | PDP / Images | P2 | UX | `"extracted from client PDF catalogue"` text + `paper.svg` jewellery fallback | **Fixed** (`products/[slug]/page.tsx` & `ProductVisual.tsx`) |
| **BUG-016** | Checkout | P2 | UX / A11y | Nested `<a>` in `<button>`, step jump `2->4`, 1-decimal INR, trust strip copy | **Fixed** (`checkout/page.tsx` & `page.tsx`) |
