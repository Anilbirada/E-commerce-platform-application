"""Performance composite indexes for products, orders, and payments

Revision ID: 0002_performance_indexes
Revises: 0001_enterprise_schema
Create Date: 2026-12-16
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect

revision = "0002_performance_indexes"
down_revision = "0001_enterprise_schema"
branch_labels = None
depends_on = None


def _create_index_if_missing(index_name: str, table_name: str, columns: list[str]) -> None:
    bind = op.get_bind()
    inspector = inspect(bind)
    if table_name not in inspector.get_table_names():
        return
    existing = {idx["name"] for idx in inspector.get_indexes(table_name)}
    if index_name not in existing:
        op.create_index(index_name, table_name, columns, unique=False)


def upgrade() -> None:
    bind = op.get_bind()
    inspector = inspect(bind)
    if "business_settings" in inspector.get_table_names():
        cols = {c["name"] for c in inspector.get_columns("business_settings")}
        if "google_maps_url" not in cols:
            op.add_column("business_settings", sa.Column("google_maps_url", sa.String(length=500), nullable=True))

    _create_index_if_missing("ix_products_status_featured", "products", ["status", "is_featured"])
    _create_index_if_missing("ix_products_status_trending", "products", ["status", "is_trending"])
    _create_index_if_missing("ix_products_status_category_price", "products", ["status", "category_id", "selling_price"])
    _create_index_if_missing("ix_orders_user_created", "orders", ["user_id", "created_at"])
    _create_index_if_missing("ix_orders_status_created", "orders", ["order_status", "created_at"])
    _create_index_if_missing("ix_payments_status_provider", "payments", ["status", "provider"])


def downgrade() -> None:
    pass
