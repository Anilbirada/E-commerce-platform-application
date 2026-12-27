"""Add added_unit_price snapshot column to cart_items for Cart Price-Change Warning (IMPROVEMENT-003).

Revision ID: 0008_cart_price_snapshot
Revises: 0007_order_notifications
Create Date: 2026-12-27
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = "0008_cart_price_snapshot"
down_revision: Union[str, None] = "0007_order_notifications"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "cart_items" in inspector.get_table_names():
        cols = {c["name"] for c in inspector.get_columns("cart_items")}
        if "added_unit_price" not in cols:
            op.add_column("cart_items", sa.Column("added_unit_price", sa.Numeric(12, 2), nullable=True))


def downgrade() -> None:
    pass
