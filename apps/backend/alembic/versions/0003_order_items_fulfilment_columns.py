"""Add item-level partial fulfilment columns to order_items

Revision ID: 0003_order_items_fulfilment
Revises: 0002_performance_indexes
Create Date: 2026-12-20
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect

from app.core.database import Base
import app.models  # noqa: F401

revision = "0003_order_items_fulfilment"
down_revision = "0002_performance_indexes"
branch_labels = None
depends_on = None


def _add_column_if_missing(table_name: str, column: sa.Column) -> None:
    bind = op.get_bind()
    inspector = inspect(bind)
    if table_name not in inspector.get_table_names():
        return
    existing = {c["name"] for c in inspector.get_columns(table_name)}
    if column.name not in existing:
        op.add_column(table_name, column)


def upgrade() -> None:
    bind = op.get_bind()
    Base.metadata.create_all(bind=bind)

    _add_column_if_missing("order_items", sa.Column("item_status", sa.String(length=32), server_default="pending", nullable=False))
    _add_column_if_missing("order_items", sa.Column("processed_qty", sa.Integer(), server_default="0", nullable=False))
    _add_column_if_missing("order_items", sa.Column("packed_qty", sa.Integer(), server_default="0", nullable=False))
    _add_column_if_missing("order_items", sa.Column("shipped_qty", sa.Integer(), server_default="0", nullable=False))
    _add_column_if_missing("order_items", sa.Column("delivered_qty", sa.Integer(), server_default="0", nullable=False))
    _add_column_if_missing("order_items", sa.Column("cancelled_qty", sa.Integer(), server_default="0", nullable=False))
    _add_column_if_missing("order_items", sa.Column("returned_qty", sa.Integer(), server_default="0", nullable=False))
    _add_column_if_missing("order_items", sa.Column("cancellation_reason", sa.String(length=255), nullable=True))
    _add_column_if_missing("order_items", sa.Column("refund_amount", sa.Numeric(12, 2), server_default="0", nullable=False))

    _add_column_if_missing("invoices", sa.Column("invoice_type", sa.String(length=32), server_default="retail", nullable=False))
    _add_column_if_missing("invoices", sa.Column("status", sa.String(length=32), server_default="issued", nullable=False))
    _add_column_if_missing("invoices", sa.Column("credit_note_number", sa.String(length=64), nullable=True))
    _add_column_if_missing("invoices", sa.Column("parent_invoice_id", sa.Integer(), nullable=True))
    _add_column_if_missing("invoices", sa.Column("issued_by_id", sa.Integer(), nullable=True))
    _add_column_if_missing("invoices", sa.Column("issued_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    pass
