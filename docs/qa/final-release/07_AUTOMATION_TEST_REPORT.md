# 07. Final Automation Test Report
## ADHYA FANCY GENERAL STORE

- **Execution Date**: 2026-12-25
- **Commit**: `89b076c` (`feature/ecommerce-platform`)

| Suite | Command | Total | Passed | Failed | Duration |
|---|---|---:|---:|---:|---:|
| **Backend Pytest (Core + Admin + PDF + Remediation)** | `pytest -v` (isolated SQLite) | 22 | **22** | 0 | `14.49s` |
| **Express API Gateway** | `npm.cmd --workspace=apps/api-gateway test` | 3 | **3** | 0 | `1.86s` |
| **Frontend TypeScript Typecheck** | `tsc.cmd --project apps\web\tsconfig.json --noEmit` | 1 | **1 (0 errors)** | 0 | `~6s` |
| **Frontend Production Build** | `npm.cmd run build:web` | 46 pages | **46 / 46** | 0 | `~60s` |

### Key New Regression Tests Added (`apps/backend/tests/test_remediation_regression.py`)
1. `test_bug017_durable_db_media_survives_disk_wipe_and_reorder`: Uploads 2 PNGs, deletes local disk file to simulate Render container wipe, confirms `GET /media/public/...` serves `200 OK` with exact bytes + `CORP: cross-origin` + `immutable` cache, and verifies `PATCH .../images/reorder`.
2. `test_bug018_concurrent_overselling_prevented_and_bug020_customer_invoice`: Initial stock `3` → `qty=10` cart rejected (`409`); 2 concurrent checkouts of `qty=2` produce exact `[201, 409]` with final stock `1`; winning customer downloads `%PDF` (`200`), other customer blocked (`403`), unauthenticated blocked (`401`).
3. `test_bug021_bug023_bug024_bug025_and_ready_health`: Verifies `₹0` create rejected (`400`), `<script>` stripped, archived product returns `404` to public / `200` to admin, and `GET /health/ready` returns `status=ready`.
