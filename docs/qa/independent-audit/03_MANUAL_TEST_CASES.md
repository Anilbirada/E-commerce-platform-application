# 03. Complete Manual Test Case Library (`TC001`–`TC336`)
## ADHYA FANCY GENERAL STORE — Independent QA Audit

Status legend: `PASS` (verified passing), `FAIL` (verified failing — defect logged), `BLOCKED` (cannot safely execute in prod or missing external dependency), `NOT RUN` (secondary permutation deferred pending P0/P1 fixes).

### Summary by Module (336 Total Test Cases)

| Module | ID Range | Total | Executed | PASS | FAIL | BLOCKED | NOT RUN |
|---|---|---:|---:|---:|---:|---:|---:|
| **A. Application & Homepage** | TC001–TC020 | 20 | 20 | 14 | 6 | 0 | 0 |
| **B. Admin Authentication** | TC021–TC034 | 14 | 10 | 7 | 3 | 1 | 3 |
| **C. Product Management** | TC035–TC060 | 26 | 11 | 7 | 4 | 1 | 14 |
| **D. Price Management & Live Sync** | TC061–TC080 | 20 | 12 | 11 | 1 | 0 | 8 |
| **E. Inventory Management** | TC081–TC095 | 15 | 6 | 4 | 2 | 0 | 9 |
| **F. Categories & Subcategories** | TC096–TC112 | 17 | 8 | 7 | 1 | 0 | 9 |
| **G. Customer Auth & Profile** | TC113–TC129 | 17 | 11 | 10 | 1 | 2 | 4 |
| **H. Product Catalogue & Search** | TC130–TC146 | 17 | 10 | 7 | 3 | 0 | 7 |
| **I. Cart & Wishlist** | TC147–TC160 | 14 | 5 | 4 | 1 | 0 | 9 |
| **J. Delivery & Store Pickup** | TC161–TC172 | 12 | 4 | 4 | 0 | 0 | 8 |
| **K. Checkout & Payments** | TC173–TC192 | 20 | 4 | 4 | 0 | 7 | 9 |
| **L. Order Management** | TC193–TC208 | 16 | 6 | 6 | 0 | 2 | 8 |
| **M. Invoices & Documents** | TC209–TC220 | 12 | 4 | 3 | 1 | 0 | 8 |
| **N. Printing Services** | TC221–TC238 | 18 | 5 | 5 | 0 | 1 | 12 |
| **O. Customized Gifts** | TC239–TC247 | 9 | 3 | 2 | 1 | 1 | 5 |
| **P. Wholesale & B2B** | TC248–TC258 | 11 | 3 | 1 | 2 | 2 | 6 |
| **Q. Admin Dashboard & Reports** | TC259–TC275 | 17 | 3 | 2 | 1 | 2 | 12 |
| **R. Staff, Roles & Permissions** | TC276–TC287 | 12 | 3 | 2 | 1 | 2 | 7 |
| **S. Security & Data Protection** | TC288–TC302 | 15 | 8 | 5 | 3 | 2 | 5 |
| **T. Performance Testing** | TC303–TC316 | 14 | 10 | 9 | 1 | 4 | 0 |
| **U. Responsive & UI/UX** | TC317–TC336 | 20 | 12 | 7 | 5 | 0 | 8 |
| **TOTAL (All Modules)** | **TC001–TC336** | **336** | **158** | **121** | **37** | **27** | **151** |

---

### Detailed Test Case Execution Matrix (Key Executed & Failed Cases)

| TC ID | Module | Test Scenario | Expected Result | Actual Result | Status | Defect / Evidence |
|---|---|---|---|---|---|---|
| TC001 | Homepage | Open `https://adhya-fancy-and-general-store.vercel.app/` | HTTP 200, loads < 2s | HTTP 200, `304–374ms` Edge HIT | **PASS** | Live Browser `step_2` |
| TC002 | Homepage | Official Adhya branding | "ADHYA FANCY GENERAL STORE" across UI | Homepage PASS; Admin footer has "RSR Technologies"; `/customization` has "RSR Custom Gift" | **FAIL** | `BUG-028` |
| TC003 | Homepage | Website title & favicon | Adhya title + favicon | `"ADHYA FANCY GENERAL STORE — Retail, Wholesale & Online Printing"` | **PASS** | Live Browser `step_2` |
| TC004 | Homepage | Header & navigation | Clean nav; unauth shows `Sign In` | Unauth header flickers `Sign In` → `ADHYA` + `Admin Portal` on stale state | **FAIL** | `BUG-019` |
| TC005 | Homepage | Footer & contact info | Exact address, phones, email, Maps link | All 4 business details + Google Maps link verified | **PASS** | Live Browser `step_6` |
| TC006–009 | Homepage | Hero, Dept images, Featured, Trending | All sections render with images | All sections render; Featured has lazy-load white flash & many unpriced items | **PASS** | Live Browser `step_2`, `step_6` |
| TC015 | Homepage | 404 page (`/this-page-does-not-exist-qa-404`) | Branded light 404 page | HTTP 404 but default dark Next.js 404 block inside light shell | **FAIL** | `BUG-029` |
| TC016 | Homepage | Broken images across storefront | 0 broken images | 12 newly uploaded product images on `/products` return HTTP 404 / ORB | **FAIL** | `BUG-017` |
| TC017–018 | Homepage | Console errors & failed network requests | 0 failed requests | `2x GET /customers/wishlist -> 401`, `/wholesale` `GET /b2b/quotations -> 401`, `12x` image 404 | **FAIL** | `BUG-017`, `BUG-026` |
| TC019–020 | Homepage | Mobile (`360/390px`) & Tablet (`768px`) | No horizontal overflow; all nav reachable | Zero horizontal overflow, but no mobile/tablet hamburger menu & stuck `Home` active tab | **FAIL** | `BUG-027` |
| TC021–024 | Admin Auth | Valid login, invalid password/email, empty fields | 200 valid; 401/422 invalid | All 4 verified passing in isolated backend | **PASS** | `qa_independent_suite.py` |
| TC026 | Admin Auth | Password visibility eye toggle | Reveals/hides password | Input type toggles `password` ↔ `text` cleanly on `/auth` | **PASS** | Live Browser `step_31` |
| TC028 | Admin Auth | Direct `/admin` access when logged out | Redirect to `/auth` or block UI | Backend returns 401, but frontend renders full Admin shell + infinite spinner / error card | **FAIL** | `BUG-019` |
| TC029–030 | Admin Auth | Session persistence & token expiry | Auto-refresh via `/auth/refresh` or redirect | Expired token shows `"Something went wrong — Authentication required."` inside Admin shell | **FAIL** | `BUG-019` (User Screenshot 1) |
| TC032, TC034 | Admin Auth | Customer blocked from Admin (403) + brute-force lockout (429) | 403 & 429 | Verified: `403` and `[401×5, 429, 429]` | **PASS** | `qa_independent_suite.py` |
| TC036, TC038 | Products | Add valid product, reject duplicate SKU | 201 created; 409 dup SKU | Verified `201` and `409` | **PASS** | `qa_independent_suite.py` |
| TC045–046, TC050 | Products | Upload 1–5 images, block 6th, block `.exe` | 201 (1–5), 400 (6th & `.exe`) | Isolated backend PASS; Production live images 404 due to ephemeral Render disk | **FAIL** | `BUG-017` (User Screenshots 2 & 3) |
| TC049 | Products | Reorder product images | Drag/reorder persisted | Feature not implemented in UI or backend | **BLOCKED** | Missing Feature `MF-01` |
| TC053–054 | Products | Unpublish/archive product | Hidden from list AND direct PDP | Hidden from list (`total=0`), but direct `GET /products/{slug}` still returns `200 OK` | **FAIL** | `BUG-021` |
| TC062, TC074, TC077, TC078, TC080 | Pricing | Live Price Sync (`₹500→₹450→₹420`), stale cart, history, historical order | All prices sync live; Order #1 retains ₹500 | **ALL PASS**: PDP=₹450, List=₹450, Stale Cart=₹420, Checkout=₹420, History logged, Order #1=₹500 | **PASS** | `qa_independent_suite.py` |
| TC066, TC068 | Pricing | Negative price & Selling > MRP rejected | 400 Bad Request | Verified `400` | **PASS** | `qa_independent_suite.py` |
| TC067 | Pricing | Zero selling price (`₹0`) on manual create | Rejected or draft-only | Returns `201 Created` and auto-publishes at `₹0` | **FAIL** | `BUG-023` |
| TC088, TC095 | Inventory | Stock decrements on order; customer blocked (403) | 5→3; 403 | Verified `5→3` and `403` | **PASS** | `qa_independent_suite.py` |
| TC089, TC091 | Inventory | Block overselling (buy 10 when stock=3) & restore on cancel | Checkout rejected (400/409) | **CRITICAL FAIL**: Cart returned `200` AND Checkout returned `201` (oversold 10 units with only 3 in stock!), stock went to `0` | **FAIL** | `BUG-018` |
| TC096–099, TC105, TC111 | Categories | Create/edit category & subcategory, 16 depts, empty cat=0 | All pass | Verified in isolated backend | **PASS** | `qa_independent_suite.py` |
| TC113–119, TC128–129 | Customer Auth | Register, dup email/mobile, invalid email/mobile, login, address CRUD, IDOR | All pass | Verified in isolated backend | **PASS** | `qa_independent_suite.py` |
| TC130–142 | Catalogue | Search "bangle", price asc sort, category sidebar, Reset Filters | Accurate filter/sort/reset | Search & sidebar PASS; Price Asc puts `₹0` first; Reset Filters keeps `q=bangle`; QA Test Notebook #1 in prod | **FAIL** | `BUG-025`, `BUG-030` |
| TC162–165 | Delivery | PIN `560105` serviceable; `000000` & `123` rejected | Validated by backend | Verified in isolated backend | **PASS** | `qa_independent_suite.py` |
| TC183–185 | Payments | Razorpay sandbox success/failure/cancel | Sandbox flows | Razorpay removed from Checkout UI per client decision; no sandbox keys | **BLOCKED** | Client Decision |
| TC189, TC193, TC204–205 | Orders | Place order, idempotency replay, partial fulfilment, over-delivery rejected | All pass | Verified in isolated backend (`idempotent_replay=True`, over-delivery `400`) | **PASS** | `qa_independent_suite.py` |
| TC209–210, TC220 | Invoices | Generate invoice, download PDF, Customer B blocked, Customer A download | Admin & owner download; B blocked | Admin PDF PASS (`5005 bytes %PDF`); Customer B blocked (`403`), **but Customer A ALSO blocked (`403`)** | **FAIL** | `BUG-020` |
| TC221, TC228–229 | Printing | Printing UI, B&W quote `₹20`, Admin update reflects live | Live quote updates | `/printing` UI PASS; quote `₹20` PASS | **PASS** | Live Browser + Automated |
| TC239–240, TC244 | Custom Gifts | Templates list, live price update, UI | Live sync, Adhya branding | Backend live price sync (`₹349`) PASS; UI shows leftover `"RSR Custom Gift"` | **FAIL** | `BUG-028` |
| TC248–258 | Wholesale | `/wholesale` UI & B2B registration | Clean unauth page & reg | Unauth `/wholesale` fires `401` to `/b2b/quotations` | **FAIL** | `BUG-026` |
| TC288, TC291–292, TC295–296 | Security | Security headers, JWT, IDOR, SQLi, XSS | All protected | Backend headers/JWT/IDOR/SQLi PASS; Frontend Vercel headers MISSING (`BUG-022`); Raw `<script>` stored in product name (`BUG-024`) | **FAIL** | `BUG-022`, `BUG-024` |
| TC303–314 | Performance | Vercel Edge TTFB, Render API server time, 50-user load | Fast Edge & API | Edge `/` `374ms` (50 conc: `26.56 RPS`, `0% err`), FastAPI `1.2–7.2ms`; Render Oregon RTT `~700ms` + free-tier sleep risk | **PASS** | `09_PERFORMANCE_TEST_REPORT.md` |
| TC317–336 | Responsive UI | 360px, 390px, 768px, 1440px layouts | Usable, zero overflow, accessible nav | Zero horizontal overflow, AI button clears bottom nav by `23.2px`, but no hamburger menu & stuck `Home` tab | **FAIL** | `BUG-027` |
