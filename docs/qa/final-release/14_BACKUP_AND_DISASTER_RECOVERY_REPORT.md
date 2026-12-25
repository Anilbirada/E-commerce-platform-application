# 14. Backup & Disaster Recovery Drill Report
## ADHYA FANCY GENERAL STORE

- **Drill Date**: 2026-12-25
- **Drill Scope**: Isolated logical SQL backup and full restoration verification (zero production impact).

## 1. Measured Isolated Restore Drill Results
| Metric | Measured Value |
|---|---|
| **Backup Method** | Full logical SQL dump (`iterdump` / `pg_dump` equivalent) |
| **Backup Dump Size** | `830.8 KB` |
| **Backup Duration** | `342.2 ms` |
| **Full Restore Duration (Measured RTO — DB restore)** | **`253.5 ms`** |
| **Post-Restore Integrity Check (`PRAGMA integrity_check`)** | **`ok`** |
| **Row Count Verification (Products)** | **`552 / 552`** (100% match) |
| **Row Count Verification (Categories)** | **`103 / 103`** (100% match) |

## 2. Production PostgreSQL (`ecom_db_x6ui`) Backup & Recovery Targets
- **Hosting**: Render Managed PostgreSQL 18.7 (`ecom_db_x6ui`).
- **Recommended Backup Frequency**: Daily automated snapshots + pre-migration manual `pg_dump` before any Alembic schema upgrade.
- **Target RPO**: `<= 24 hours` (daily snapshot; `<= 5 minutes` if Render Point-in-Time Recovery is enabled on a paid PostgreSQL tier).
- **Target RTO**: `<= 30 minutes` (full restore from latest verified dump + service restart).
- **Retention Policy**: 7 daily snapshots, 4 weekly snapshots, 9 monthly snapshots (covering the full 9-month support period).
- **Media Durability (`BUG-017` Fix)**: All newly uploaded product images, logos, UPI QR, and artwork now live inside `stored_media` in PostgreSQL, meaning **one single PostgreSQL backup automatically backs up both transactional data AND uploaded product media!**
