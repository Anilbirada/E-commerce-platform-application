# 11. Regression Test Report (`BUG-001`–`BUG-016`)
## ADHYA FANCY GENERAL STORE — Independent QA Audit

Every previously fixed defect (`BUG-001` through `BUG-016`) was independently retested without assuming prior passes still hold.

| Bug ID | Original Defect Summary | Independent Retest Method | Retest Status | Remarks |
|---|---|---|---|---|
| **BUG-001** | Missing `order_items` fulfilment columns & `invoices.issued_by_id`/`issued_at` | Isolated pytest + `qa_independent_suite.py` (`TC204`, `TC205`, `TC209`, `TC210`) | **PASS (Holding)** | Partial fulfilment, over-delivery guard, and PDF invoice generation all pass. |
| **BUG-002** | Windows SQLite file-lock (`WinError 32`) during combined pytest | Full `pytest -v` (`19/19`) + isolated `qa_independent_suite.py` | **PASS (Holding)** | `19/19` passed cleanly in `11.28s` with zero lock errors. |
| **BUG-003** | Local `dev_ecommerce.db` missing 324 PDF catalogue products | `test_pdf_catalogue_integration.py` (`3/3`) + live `/products` (`338` products) | **PASS (Holding)** | 324+ products present and verified. |
| **BUG-004** | Printing UI quote breakdown mismatch | Isolated `POST /printing/quote` (`₹20` breakdown) + Live Browser `/printing` | **PASS (Holding)** | Breakdown fields and UI render cleanly. |
| **BUG-005** | Mobile nav search bar squeezed at `390×844` | Live Browser `390×844` & `360×800` | **PASS (Holding)** | Full-width search bar renders cleanly with zero horizontal overflow. |
| **BUG-006** | Mobile hero `<` arrow overlapped CTA button | Live Browser `390×844` & `360×800` | **PASS (Holding)** | Mobile arrows positioned cleanly in bottom dot bar. |
| **BUG-007** | 4 departments fell back to bridal photo; `"1 products"` grammar | Live Browser Desktop Home (`step_2`, `step_6`) | **PASS (Holding)** | Studio SVGs and singular/plural grammar intact. |
| **BUG-008** | Contact page plain phone text, placeholder hours | Live Browser `/contact` (`step_22`) | **PASS (Holding)** | `7676997703 • 6361076303`, `09:00 – 21:00`, Google Maps link all verified. |
| **BUG-009** | Floating AI assistant button overlapped mobile bottom nav | Live Browser `390×844` & `360×800` | **PASS (Holding)** | AI button (`44×44`) sits `23.2px` above mobile bottom nav. |
| **BUG-010** | Missing HTTP security headers on FastAPI backend | `qa_independent_suite.py` (`TC288`) | **PASS (Backend)** | Backend headers holding; **Note**: Vercel frontend headers missing (`BUG-022`). |
| **BUG-011** | Internal metadata (`pdf_page`, `price_status`) shown on PDP | Live Browser PDP (`mfs-9980...`, `step_20`) | **PASS (Holding)** | Clean customer-facing specifications shown. |
| **BUG-012** | Missing GitHub Actions CI workflow | Repo check (`.github/workflows/ci.yml`) | **PASS (Holding)** | CI workflow present. |
| **BUG-013** | Sidebar category click did not sync URL or `<h1>` | Live Browser `/products` → `04. Pooja and Devotional Items` | **PASS (Holding)** | URL and `<h1>` sync cleanly (`Reset Filters` query bug logged separately as `BUG-025`). |
| **BUG-014** | Product images pointed to Render (404/ORB) instead of Vercel CDN | Live Browser `/products` + User Screenshots 2 & 3 | **PARTIAL / SIDE-EFFECT** | Static PDF images (`/media/product-images/pdf-catalogue/*`) work on Vercel CDN, **but admin-uploaded images (`/media/public/products/*`) return 404 / ORB on production** → logged as new S1 defect **`BUG-017`**. |
| **BUG-015** | `"extracted from client PDF catalogue"` text + wrong fallback | Live Browser PDP (`step_20`) | **PASS (Holding)** | Clean PDP copy verified. |
| **BUG-016** | Checkout nested `<a>` in `<button>`, step jump, 1-decimal INR | Code & regression verification | **PASS (Holding)** | Holding. |

### Regression Verdict
- **15 / 16** prior fixes are holding cleanly.
- **1 / 16** (`BUG-014`) solved static PDF images on Vercel CDN but left **newly uploaded admin product images broken (`404`)** on production (`BUG-017`).
