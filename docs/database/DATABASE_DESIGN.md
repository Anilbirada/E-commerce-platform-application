# Database Design & ER Diagram
## PostgreSQL + SQLAlchemy + Alembic

## 1. Entity Relationship Overview

```mermaid
erDiagram
    users ||--o{ user_roles : has
    roles ||--o{ user_roles : assigned
    roles ||--o{ role_permissions : grants
    permissions ||--o{ role_permissions : in
    users ||--o| customer_profiles : has
    users ||--o| business_profiles : has
    customer_profiles ||--o{ customer_addresses : owns

    categories ||--o{ categories : parent_of
    categories ||--o{ products : contains
    brands ||--o{ products : manufactures
    products ||--o{ product_variants : has
    products ||--o{ product_images : has
    products ||--o{ product_reviews : receives

    stock_locations ||--o{ inventory : holds
    product_variants ||--o{ inventory : tracked_in
    inventory ||--o{ stock_movements : logs

    carts ||--o{ cart_items : contains
    users ||--o{ orders : places
    orders ||--o{ order_items : contains
    orders ||--o{ order_status_history : tracks
    orders ||--o{ payments : settled_by
    payments ||--o{ payment_transactions : records
    orders ||--o{ refunds : may_have
    orders ||--o| shipments : fulfilled_by
    orders ||--o| invoices : billed_via

    users ||--o{ printing_orders : submits
    printing_orders ||--o{ printing_order_files : attaches
    users ||--o{ customization_projects : designs
    users ||--o{ bulk_quotation_requests : requests
    bulk_quotation_requests ||--o{ quotations : generates
```

## 2. Key Database Rules Enforced
1. `order_items` stores immutable snapshots: `product_name`, `sku`, `variant_label`, `unit_price`, `gst_rate`, `tax_amount`, `line_total`.
2. `orders` separates `order_status` (`pending`, `confirmed`, `processing`, `packed`, `shipped`, `out_for_delivery`, `delivered`, `cancelled`, `returned`) from `payment_status` (`pending`, `authorized`, `paid`, `failed`, `refunded`, `partially_refunded`).
3. `inventory` tracks `quantity_on_hand`, `quantity_reserved`, and `reorder_level`; every mutation writes to `stock_movements`.
4. `payment_webhook_events` enforces a unique constraint on `(provider, event_id)` for idempotency.
5. `business_settings` stores all client-configurable store details, branding, hours, policies, and feature flags (including `ai_assistant_enabled`).
6. Financial records (`orders`, `payments`, `payment_transactions`, `invoices`, `refunds`) are never hard-deleted.
