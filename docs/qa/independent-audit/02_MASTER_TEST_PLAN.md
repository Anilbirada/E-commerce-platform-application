# 02. Master Test Plan
## ADHYA FANCY GENERAL STORE — Independent Enterprise QA Audit

- **Project**: ADHYA FANCY GENERAL STORE (`https://adhya-fancy-and-general-store.vercel.app`)
- **Audit Mode**: Strict Testing-Only (Zero code edits, zero deployments, zero production mutations)
- **Date**: 2026-12-25

## 1. Objectives & Scope
Independently validate all 21 functional and non-functional modules (`Modules A–U`, `TC001–TC336`), execute automated backend/gateway/E2E/security suites in an isolated environment, perform read-only live production browser and HTTP verification across Desktop (`1440×900`), Tablet (`768×1024`), and Mobile (`390×844`, `360×800`), retest all 16 historical defects (`BUG-001`–`BUG-016`), and produce an honest production readiness assessment.

## 2. Test Environments & Production Safety Policy
| Environment | Target | Allowed Operations |
|---|---|---|
| **Isolated Automated Test Environment** | Temp SQLite DB (`adhya_qa_audit_*/qa_isolated.db`) + FastAPI `TestClient` + Express Gateway unit harness | Full CRUD, auth, live price sync (`₹500→₹450→₹420`), inventory overselling, order lifecycle, invoice PDF, RBAC, SQLi/XSS/IDOR probes |
| **Live Production Frontend (Vercel)** | `https://adhya-fancy-and-general-store.vercel.app` | **Read-only** browsing, navigation, search/filter/sort, 404, responsive checks, HTTP header & TTFB checks. **Zero** orders, payments, or mutations. |
| **Live Production Backend (Render)** | `https://e-commerce-platform-application-uzj0.onrender.com` | **Read-only** health, storefront BFF, and public catalogue latency checks only. |

## 3. Specialist Roles & Responsibilities
1. **QA Test Manager**: Scope governance, defect triage, final Go/No-Go readiness verdict.
2. **Manual & E-Commerce QA Engineers**: Live browser walkthrough (`Modules A, H, J, N, O, P, U`), exploratory testing, user-submitted production evidence analysis.
3. **Backend, Database & API QA Engineers**: Isolated `pytest` + independent 61-test audit suite covering `Modules B–S` and Section 10 E2E workflow.
4. **Security & Performance QA Engineers**: OWASP/header/IDOR/RBAC/SQLi/XSS checks, Vercel & Render TTFB/latency measurements, `EXPLAIN ANALYZE` verification.
5. **Regression QA Engineer**: Independent verification of `BUG-001` through `BUG-016`.

## 4. Defect Severity & Priority Matrix
- **S1 — Critical (P0)**: Core commerce broken, data loss/corruption, inventory overselling, broken production product images, security breach.
- **S2 — High (P1)**: Major business flow impaired (admin session expiry error, missing customer invoice download).
- **S3 — Medium (P2)**: Partial feature defect (archived product direct access, missing frontend security headers, sort/filter bugs, missing mobile menu).
- **S4 — Low (P3)**: Minor branding, UI copy, or non-blocking polish issues.

## 5. Exit Criteria for Production Readiness
Production Ready status requires: `0` Open S1 Critical defects, `0` Open S2 High defects, verified Admin-to-Customer E2E synchronization (including persistent product images), verified inventory overselling prevention, and verified authentication/session lifecycle.
