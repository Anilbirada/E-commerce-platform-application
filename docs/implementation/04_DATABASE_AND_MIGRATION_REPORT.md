# 04. Database & Migration Report
## ADHYA FANCY GENERAL STORE

- **Production Database**: Render Managed PostgreSQL 18.7 (`ecom_db_x6ui`, Oregon)
- **Migration Chain**: `0001_enterprise_schema` → `0002_performance_indexes` → `0003_order_items_fulfilment` → **`0004_stored_media`** (Current Head — Applied Cleanly!)
- **Zero Destructive Operations**: Existing migrations `0001`–`0003` untouched; zero tables dropped; zero customer/order records modified.

## Schema Addition (`0004_stored_media`)
- Table `stored_media`: `id` (PK), `storage_key` (VARCHAR(500), UNIQUE, indexed), `content_type`, `byte_size`, `sha256`, `is_private`, `data` (`BYTEA` / `LargeBinary`), `created_at`.
- Purpose: Eliminates Render ephemeral filesystem data loss for product images, store logo, UPI QR, and custom gift artwork (`BUG-017` / `MF-01`).

## Production Data Hygiene (`BUG-030`)
- Safely archived test-only product: `id=338, sku='MANUAL -QA-001', name='QA Test Notebook'` (`status='archived', publication_status='unpublished'`).
- Verified post-migration counts on `ecom_db_x6ui`: `active_products=337`, `stored_media=0` (table ready for live uploads).

## Concurrency & Transaction Integrity (`BUG-018`)
- `place_order` now executes an atomic conditional `UPDATE inventory SET quantity_reserved = quantity_reserved + :qty WHERE id = :id AND (quantity_on_hand - quantity_reserved) >= :qty`.
- Verified under 2 concurrent checkout threads on initial stock `3` (`qty=2` each): exactly `1` succeeds (`201 Created`) and `1` is rejected (`409 Conflict`), leaving exact stock `1`.
