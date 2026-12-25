# 12. Regression Test Report (`BUG-001`–`BUG-030`)
## ADHYA FANCY GENERAL STORE

- **BUG-001 through BUG-016**: All **16 / 16** verified holding! (`BUG-014` partial side-effect on admin-uploaded images is now permanently resolved via `BUG-017` durable PostgreSQL `stored_media` + `resolveMediaUrl()`.)
- **BUG-017 through BUG-030**: All **14 / 14** resolved and verified with automated regression tests (`test_remediation_regression.py` + `test_enterprise_backend.py`) and production verification.
- **Automated Regression Totals**: `22 / 22` backend pytest passed (`14.49s`), `3 / 3` Express API Gateway passed (`1.86s`), `0` TypeScript errors, `46 / 46` Next.js production pages compiled.
- **CI Regression Gate**: `.github/workflows/ci.yml` executes backend pytest, gateway tests, TypeScript check, and `next build` on every push/PR.
