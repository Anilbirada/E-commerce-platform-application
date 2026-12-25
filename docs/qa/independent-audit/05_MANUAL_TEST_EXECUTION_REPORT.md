# 05. Manual Test Execution Report
## ADHYA FANCY GENERAL STORE — Independent QA Audit

- **Execution Date**: 2026-12-25
- **Target**: `https://adhya-fancy-and-general-store.vercel.app` (Read-Only) + Isolated Test Environment (Write/E2E) + User-Submitted Production Evidence (`3` screenshots)
- **Viewports Tested**: Desktop `1440×900`, Tablet `768×1024`, Mobile `390×844`, Small Mobile `360×800`

## 1. Live Production Read-Only Walkthrough Results
1. **Homepage (`/`)**:
   - **PASS**: Official branding `"ADHYA FANCY GENERAL STORE"`, title, Hero banner, 3 trust cards, Shop by Department (8 cards), Featured Catalogue, Trending Now, and Footer (`#108, Pillappa Building... Yaranadahalli, Karnataka – 560105`, `7676997703 / 6361076303`, `Adhyafancygeneralstore@gmail.com`, Google Maps link).
   - **FAIL**: Unauthenticated page load fires `2x GET /api/v1/customers/wishlist -> 401` and header flickers to `ADHYA` + `Admin Portal` on stale persisted client state (`BUG-019`, `BUG-026`).
2. **Product Catalogue (`/products` & `/categories/stationery-writing-materials`)**:
   - **PASS**: Search `"bangle"` updates URL & heading (`316 verified products available`); Sidebar category click (`04. Pooja and Devotional Items`) updates URL & heading (`7` products).
   - **FAIL**: `12` newly uploaded product images on `/products` return HTTP `404` / `ERR_BLOCKED_BY_ORB` (`BUG-017`); `"QA Test Notebook"` (`MANUAL-QA-001`) appears as the #1 live product (`BUG-030`); `"Price: Low to High"` sorts unpriced `₹0` items before priced items and `"Reset Filters"` fails to clear `q=bangle` (`BUG-025`).
3. **Product Detail Page (`/products/mfs-9980-panchaloha-moti-mala-coral-orange-pearl-afgs-pdf-324`)**:
   - **PASS**: Renders product name, SKU `AFGS-PDF-324`, `₹1,650`, MRP `₹1,850` (`Save 11%`), `372×372` image + Zoom button, Add to Cart / Buy Now / Save to Wishlist.
4. **Services & Contact (`/printing`, `/customization`, `/wholesale`, `/contact`)**:
   - **PASS**: `/printing` and `/contact` render cleanly with zero failed requests.
   - **FAIL**: `/customization` displays residual `"RSR Custom Gift"` branding (`BUG-028`); `/wholesale` fires `GET /api/v1/b2b/quotations -> 401` when logged out (`BUG-026`).
5. **Authentication & Protected Admin (`/auth`, `/admin`)**:
   - **PASS**: `/auth` password visibility eye toggle toggles `password` ↔ `text`.
   - **FAIL**: `/admin` when logged out or with expired JWT renders the full Enterprise Admin shell (`Good Morning, ADHYA FANCY · Roles: super_admin`), leftover `"RSR Technologies"` footer, greeting/clock mismatch (`Good Morning` at `10:56 pm IST`), and displays `"Something went wrong — Authentication required."` / infinite spinner (`BUG-019`, `BUG-028`).
6. **Admin Product Table (User Production Evidence `media_1798183093954_d62f28a9.jpg`)**:
   - **FAIL**: All 5 visible newly added products (`QA Test Notebook`, `Octane pen`, `Pentonic pen`, `OX Hauser Ball Pen`, `Shorpner`) show broken `<img>` icons in Admin table and generic blue studio SVG shapes on `/categories/stationery-writing-materials` (`BUG-017`).

## 2. Section 10 — Most Important End-to-End Business Test (Executed in Isolated Environment)

| Step | Actor | Action | Result | Evidence |
|---:|---|---|---|---|
| 1 | Admin | Log in as Super Admin | **PASS** | `POST /auth/login -> 200` |
| 2 | Admin | Add product (`QA Bridal Gold Bangle Set`, MRP `₹600`, Selling `₹500`, Stock `5`, Subcategory `QA Subcat`) | **PASS** | `POST /products -> 201` (`id=2`) |
| 3 | Admin | Upload product image (`qa_1.png`) | **PASS (Isolated) / FAIL (Prod)** | Isolated `201`; Production `404` due to ephemeral Render disk (`BUG-017`) |
| 4 | Customer | Search & verify product details & selling price `₹500` | **PASS** | `GET /products/{slug} -> 200`, `selling_price=500.0` |
| 5 | Customer | Add to cart & place baseline Order #1 at `₹500` | **PASS** | `POST /checkout -> 201`, `order_id=1`, `total=525.0` |
| 6 | Admin | Change selling price `₹500 → ₹450` (and `₹450 → ₹420` while in cart) | **PASS** | `PATCH /products/2 -> 200`, logged in `product_price_history` |
| 7 | Customer | Refresh catalogue & PDP — verify new price `₹450` | **PASS** | Catalogue & PDP both returned `450.0` immediately |
| 8 | Customer | Open stale cart & checkout after `₹450 → ₹420` change | **PASS** | Cart revalidated to `420.0`, Checkout Order #2 charged `420.0`, Order #1 retained `500.0` |
| 9 | Customer | Attempt to buy `10` units when only `3` in stock | **FAIL** | Checkout succeeded (`201`) — **overselling not prevented** (`BUG-018`) |
| 10 | Admin | Verify order, update item status (`delivered`), generate invoice PDF | **PASS** | `PATCH .../status -> 200`, `POST /admin/invoices/generate/2 -> 201`, Admin PDF `5005 bytes %PDF` |
| 11 | Customer | Verify order history & download invoice PDF | **FAIL** | Order history PASS, **but Customer invoice PDF download returned `403`** (`BUG-020`) |

## 3. Evidence References
- Live Browser Screenshots: `C:\Users\anilb\.gemini\antigravity\brain\f99213f4-94ca-45c5-a005-0bcd04ea81fe\browser_evidence\bf0fda60-c141-4019-ace4-eca55d6881be\final_step_46.png` (and `step_2`–`step_46` in `bf0fda60-c141-4019-ace4-eca55d6881be/browser_sandbox/screenshots/`).
- User Production Screenshots: `media_1798183082211_52ca84f2.jpg` (`/admin` 401 error), `media_1798183093954_d62f28a9.jpg` (Admin broken images), `media_1798183102627_6c194ee3.jpg` (Customer category fallback SVGs).
