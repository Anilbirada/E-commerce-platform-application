"""Add durable stored_media table for persistent product images and uploaded assets.

Revision ID: 0004_stored_media
Revises: 0003_order_items_fulfilment
Create Date: 2026-12-25
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = "0004_stored_media"
down_revision: Union[str, None] = "0003_order_items_fulfilment"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "stored_media" not in inspector.get_table_names():
        op.create_table(
            "stored_media",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("storage_key", sa.String(length=500), nullable=False, unique=True),
            sa.Column("content_type", sa.String(length=120), nullable=False, server_default="application/octet-stream"),
            sa.Column("byte_size", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("sha256", sa.String(length=64), nullable=False),
            sa.Column("is_private", sa.Boolean(), nullable=False, server_default=sa.text("false")),
            sa.Column("data", sa.LargeBinary(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_stored_media_storage_key", "stored_media", ["storage_key"], unique=True)


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "stored_media" in inspector.get_table_names():
        op.drop_index("ix_stored_media_storage_key", table_name="stored_media")
        op.drop_table("stored_media")
