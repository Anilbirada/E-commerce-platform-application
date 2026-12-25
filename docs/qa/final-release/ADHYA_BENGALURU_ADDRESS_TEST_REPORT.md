# Bengaluru 5-Zone & 110 Verified Localities Address System Test Report
## ADHYA FANCY GENERAL STORE

- **Master Dataset Source**: `apps/backend/app/core/bengaluru_data.py` (`India Post / BBMP Bengaluru Directory`)
- **Production PostgreSQL Verification**: `ecom_db_x6ui` migration `0005_delivery_bengaluru` applied & seeded live (`5` zones, `110` unique verified localities).

## Live Production Zone Distribution (`GET /api/v1/delivery/bengaluru/zones`)
| Zone ID | Zone Name | Zone Code | Active Localities | Status |
|---:|---|---|---:|---|
| 1 | Central Bengaluru | `BLR-CENTRAL` | 22 | Active |
| 2 | East Bengaluru | `BLR-EAST` | 22 | Active |
| 3 | West Bengaluru | `BLR-WEST` | 22 | Active |
| 4 | North Bengaluru | `BLR-NORTH` | 22 | Active |
| 5 | South Bengaluru | `BLR-SOUTH` | 22 | Active |
| **TOTAL** | **5 Official Zones** | — | **110 Unique Verified Localities** | **LIVE VERIFIED** |

## Verification Matrix
| Test Scenario | Expected | Actual Result | Status |
|---|---|---|---|
| Exactly 5 official Bengaluru zones load | 5 zones | `5` zones (`22` localities each) on test & live prod | **PASS** |
| Exactly 110 unique verified localities load | `total == 110` | `total_localities=110` on test & live prod | **PASS** |
| Search by locality name (`Yaranadahalli`) | `South Bengaluru`, PIN `560105` | Exact match (`id=106`, `BLR-SOUTH_YARANADAHALLI`, `560105`) | **PASS** |
| Mismatched zone + locality validation | `400 Bad Request` | `400` rejected | **PASS** |
| Mismatched locality + PIN (`560001` for Yaranadahalli) | `400 Bad Request` | `400` rejected on `/validate` and `/customers/addresses` | **PASS** |
| Save Bengaluru address & checkout immutable snapshot | Editing saved address later does NOT alter order snapshot | Order retained `#108 Pillappa Building` / `Yaranadahalli` after address edit | **PASS** |
| Admin CSV export of 110 localities | `200 OK`, valid CSV | `200 OK`, contains all 110 localities | **PASS** |
