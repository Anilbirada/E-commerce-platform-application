"""Extend notifications table for real-time order alerts, multi-channel delivery, retries, and idempotency.

Revision ID: 0007_realtime_order_notifications
Revises: 0006_ai_pricing_profit
Create Date: 2026-12-27
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = "0007_order_notifications"
down_revision: Union[str, None] = "0006_ai_pricing_profit"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "notifications" not in inspector.get_table_names():
        return

    existing_cols = {c["name"] for c in inspector.get_columns("notifications")}
    add_cols = [
        ("recipient_type", sa.Column("recipient_type", sa.String(24), nullable=False, server_default="customer")),
        ("recipient_address", sa.Column("recipient_address", sa.String(255), nullable=True)),
        ("order_id", sa.Column("order_id", sa.Integer(), sa.ForeignKey("orders.id", ondelete="SET NULL"), nullable=True)),
        ("order_number", sa.Column("order_number", sa.String(64), nullable=True)),
        ("notification_type", sa.Column("notification_type", sa.String(48), nullable=False, server_default="general")),
        ("delivery_status", sa.Column("delivery_status", sa.String(32), nullable=False, server_default="delivered")),
        ("idempotency_key", sa.Column("idempotency_key", sa.String(160), nullable=True)),
        ("metadata_json", sa.Column("metadata_json", sa.JSON(), nullable=True)),
        ("sent_at", sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True)),
        ("retry_count", sa.Column("retry_count", sa.Integer(), nullable=False, server_default="0")),
        ("error_message", sa.Column("error_message", sa.Text(), nullable=True)),
    ]
    for col_name, col_def in add_cols:
        if col_name not in existing_cols:
            op.add_column("notifications", col_def)

    # Allow nullable user_id on PostgreSQL for admin-email / guest-order notification logs
    if bind.dialect.name == "postgresql":
        op.alter_column("notifications", "user_id", existing_type=sa.Integer(), nullable=True)

    existing_idx = {idx["name"] for idx in inspector.get_indexes("notifications")}
    idx_defs = [
        ("ix_notifications_recipient_type", ["recipient_type"], False),
        ("ix_notifications_order_id", ["order_id"], False),
        ("ix_notifications_order_number", ["order_number"], False),
        ("ix_notifications_notification_type", ["notification_type"], False),
        ("ix_notifications_delivery_status", ["delivery_status"], False),
        ("ix_notifications_idempotency_key", ["idempotency_key"], True),
    ]
    for name, cols, unique in idx_defs:
        if name not in existing_idx:
            op.create_index(name, "notifications", cols, unique=unique)


def downgrade() -> None:
    pass
