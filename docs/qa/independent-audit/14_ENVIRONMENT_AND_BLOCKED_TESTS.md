# 14. Environment Constraints & Blocked Tests
## ADHYA FANCY GENERAL STORE — Independent QA Audit

No blocked test was marked `PASS`. All `27` blocked test cases are explicitly documented below with their exact blocker.

| Blocked Area | Affected Test Cases | Count | Blocker Reason |
|---|---|---:|---|
| **Razorpay Sandbox & Live Payment Gateways** | `TC183`, `TC184`, `TC185`, `TC188`, `TC190`, `TC191`, `TC301` | 7 | Client explicitly excluded Razorpay from Checkout UI (`UPI QR + COD` only); no sandbox payment keys configured; real payments prohibited by safety rules. |
| **Production Write / Destructive / Transactional Admin Tests** | `TC033`, `TC049`, `TC173–TC176` (prod), `TC201`, `TC202`, `TC236`, `TC246`, `TC255`, `TC257`, `TC273`, `TC274`, `TC278`, `TC279` | 12 | Strict testing-only rule prohibits modifying production DB (`ecom_db_x6ui`), placing real orders, or running destructive admin ops on live production. (Core E2E write/transactional flows were executed safely in the isolated temporary SQLite test environment instead.) |
| **Live SMS OTP & Email Delivery** | `TC123`, `TC124` | 2 | No production SMS/SMTP provider configured (`OTP_TEST_MODE` only in isolated tests). |
| **Automated Lighthouse CLI Core Web Vitals (LCP/INP/CLS) & Prod Stress Test** | `TC313`, `TC314` (prod), `TC315`, `TC316` | 4 | No headless Lighthouse CLI installed in local environment; production stress testing prohibited by safety rules (controlled 1/10/50 read-only latency checks were executed safely). |
| **Expired JWT Clock-Skew & Unrelated System Penetration Probes** | `TC290`, `TC298` (prod files) | 2 | Production document download probes restricted to prevent accessing real customer files. |
| **TOTAL BLOCKED** | — | **27** | — |
