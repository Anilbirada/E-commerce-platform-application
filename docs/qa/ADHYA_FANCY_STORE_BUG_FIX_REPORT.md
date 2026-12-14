# ADHYA FANCY STORE — PRODUCTION BUG FIX & OPTIMIZATION REPORT

- **Production Storefront:** https://adhya-fancy-and-general-store.vercel.app
- **Deployment ID:** `dpl_2FfauVvsboqJiNpNcjCxVXXkRg5t` (`READY`)
- **Repository:** https://github.com/Anilbirada/E-commerce-platform-application (`feature/ecommerce-platform`)
- **Date:** 2026-12-14
- **Final Release Readiness Status:** **CONDITIONALLY READY**

---

## 1. Initial Application Inspection & 5+1 Defects Identified

| Bug ID | Severity | Module | Root Cause Identified | Fix Implemented | Retest Result |
| --- | --- | --- | --- | --- | --- |
| **BUG-01** | **P1 (High)** | Wishlist | `/api/v1/customers/wishlist/[product_id]` did not exist on Vercel (`404` HTML), `/customers/wishlist` returned a static empty array, and `ProductCard.tsx` / `[slug]/page.tsx` lacked active heart toggle & remove support. | Created `apps/web/src/lib/wishlistStore.ts` + `/api/v1/customers/wishlist/route.ts` & `[product_id]/route.ts` with authenticated customer ID isolation, duplicate prevention, and HMAC-signed `HttpOnly` cookie persistence (`rsr_wishlist_map`). Updated `ProductCard.tsx`, `[slug]/page.tsx`, and `account/page.tsx` (Move to Cart, Add to Cart, Remove, Image, Price, Availability). | **PASSED** (`WISH-01`–`WISH-05`) |
| **BUG-02** | **P1 (High)** | Order Cancellation | `/api/v1/orders/[id]/cancel` did not exist on Vercel (`404` HTML), `account/page.tsx` lacked confirmation dialog & cancellation reasons, and `orders` lacked customer isolation. | Created `apps/web/src/lib/orderStore.ts` + `/api/v1/orders/[id]/cancel/route.ts` validating ownership (`403` cross-customer), eligible statuses (`pending`, `confirmed`, `processing`), duplicate prevention (`400`), stock restoration flag, and online-payment refund initiation vs COD. Added modal with 6 reasons + optional note in `account/page.tsx`. | **PASSED** (`CAN-01`–`CAN-03`) |
| **BUG-03** | **P2 (Medium)** | Customer & Admin Dashboards | Customer `/account` overview lacked live KPI summary cards & Recent Orders split; Admin lacked Delivery PIN management tab. | Redesigned `/account` Customer Dashboard with welcome banner, 4 aligned KPI cards (Total Orders, Pending, Completed, Saved Wishlist), Recent Orders + Account/Support Summary, and Quick Actions without category grid clutter. Added Delivery PINs CRUD tab in `admin/page.tsx`. | **PASSED** (Browser verified) |
| **BUG-04** | **P1 (High)** | Category & Subcategory Filtering | `CategorySidebar.tsx` linked every subcategory to `/categories/${cat.slug}` (parent slug) instead of `${sub.slug}`, and all 228 products in `catalogue-snapshot.json` lacked `subcategory_id` mappings. | Built deterministic keyword-scored subcategory mapping & exact `product_count` calculation in `apps/web/src/lib/snapshotStore.ts`; updated `/api/v1/categories/[slug]` and `categories/[slug]/page.tsx` + `products/page.tsx` to filter strictly by subcategory ID/slug with sorting & price filters. | **PASSED** (`SUB-01` across 10 subcategories + Browser verified) |
| **BUG-05** | **P1 (High)** | PIN Code Validation & Delivery Serviceability | `/api/v1/delivery/check/[pin]` returned `serviceable: true` for any arbitrary string, and `/api/v1/checkout` did not validate PIN format or serviceability. | Created `apps/web/src/lib/deliveryService.ts` (`^[1-9][0-9]{5}$` Indian PIN validation + admin-configurable serviceable areas cookie/API `/api/v1/delivery/areas`), updated `/api/v1/delivery/check/[pin]`, FastAPI `b2b_delivery.py`, `checkout/page.tsx`, `[slug]/page.tsx`, and `/api/v1/checkout/route.ts`. Store pickup bypasses home-delivery PIN restriction (`₹0` fee). | **PASSED** (`PIN-01`–`PIN-05`) |
| **BUG-06** | **P2 (Medium)** | Subcategory Active Purple Highlight | `CategorySidebar.tsx` used blue highlight on parent only and collapsed when a subcategory was active. | Updated `CategorySidebar.tsx` so active parent category stays solid purple (`bg-purple-600 text-white`) and expanded, while active subcategory shows light purple (`bg-purple-100 text-purple-900 border-l-4 border-purple-600`) with checkmark icon. | **PASSED** (Browser verified) |
| **BUG-07** | **P2 (Medium)** | Customer Addresses API on `/account` | Browser QA detected `GET /api/v1/customers/addresses` returning `404` on `/account` in Vercel mode. | Created `apps/web/src/lib/addressStore.ts` + `/api/v1/customers/addresses/route.ts` and `[id]/route.ts` with PIN validation and signed cookie persistence. | **PASSED** (`tsc` + Deployed) |

---

## 2. Test Execution Summary

- **TypeScript (`tsc.cmd --noEmit`):** 0 errors.
- **FastAPI Backend (`pytest -v`):** **10 / 10 passed** in `10.38s` (`test_enterprise_backend.py`).
- **Live Vercel Production E2E Suite (`adhya_e2e_bugfix_qa.mjs`):** **15 / 15 passed** (`WISH-01`..`WISH-05`, `PIN-01`..`PIN-05`, `ORD-01`, `CAN-01`..`CAN-03`, `SUB-01`).
- **Live Browser UI Verification (`Adhya UI & Subcategory Inspector`):** Verified purple parent category + light-purple subcategory highlight (`Earrings & Jhumkas` -> 2 exact items), password eye icon toggle on `/auth`, and clean redesigned Customer Dashboard on `/account`.

---

## 3. Remaining Items / Conditions

1. **Client Onboarding Data:** Business contact details (`[TO BE PROVIDED]`) and shop pricing for 68 unpriced PDF products remain configurable from the Admin Portal.
2. **External PostgreSQL + FastAPI Hosting:** For cross-device persistence across separate browsers/devices, connect `NEXT_PUBLIC_API_URL` to the hosted FastAPI + PostgreSQL + Redis backend.

**Release Status:** **CONDITIONALLY READY** — all 5 reported production bugs + subcategory purple highlighting + customer addresses 404 are fixed, deployed, and verified (`25/25` automated checks passed).
