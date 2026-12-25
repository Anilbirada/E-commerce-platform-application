"""Add delivery_settings, bengaluru_zones, bengaluru_localities, and extended customer_addresses columns.

Revision ID: 0005_delivery_bengaluru
Revises: 0004_stored_media
Create Date: 2026-12-25
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = "0005_delivery_bengaluru"
down_revision: Union[str, None] = "0004_stored_media"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "delivery_settings" not in tables:
        op.create_table(
            "delivery_settings",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("minimum_order_value", sa.Numeric(12, 2), nullable=False, server_default="500.00"),
            sa.Column("delivery_charge", sa.Numeric(12, 2), nullable=False, server_default="0.00"),
            sa.Column("free_delivery_enabled", sa.Boolean(), nullable=False, server_default=sa.text("true")),
            sa.Column("home_delivery_minimum_enabled", sa.Boolean(), nullable=False, server_default=sa.text("true")),
            sa.Column("store_pickup_enabled", sa.Boolean(), nullable=False, server_default=sa.text("true")),
            sa.Column("updated_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )

    if "bengaluru_zones" not in tables:
        op.create_table(
            "bengaluru_zones",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("zone_name", sa.String(length=100), nullable=False, unique=True),
            sa.Column("zone_code", sa.String(length=32), nullable=False, unique=True),
            sa.Column("display_order", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_bengaluru_zones_zone_code", "bengaluru_zones", ["zone_code"], unique=True)

    if "bengaluru_localities" not in tables:
        op.create_table(
            "bengaluru_localities",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("zone_id", sa.Integer(), sa.ForeignKey("bengaluru_zones.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("locality_name", sa.String(length=150), nullable=False),
            sa.Column("locality_code", sa.String(length=64), nullable=False, unique=True),
            sa.Column("pincode", sa.String(length=12), nullable=False),
            sa.Column("additional_pincodes", sa.String(length=255), nullable=True),
            sa.Column("verification_status", sa.String(length=32), nullable=False, server_default="verified"),
            sa.Column("data_source", sa.String(length=200), nullable=False, server_default="India Post / BBMP Bengaluru Directory"),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_bengaluru_localities_zone_id", "bengaluru_localities", ["zone_id"])
        op.create_index("ix_bengaluru_localities_locality_name", "bengaluru_localities", ["locality_name"])
        op.create_index("ix_bengaluru_localities_locality_code", "bengaluru_localities", ["locality_code"], unique=True)
        op.create_index("ix_bengaluru_localities_pincode", "bengaluru_localities", ["pincode"])

    if "customer_addresses" in tables:
        existing_cols = {c["name"] for c in inspector.get_columns("customer_addresses")}
        new_cols = [
            ("zone_id", sa.Column("zone_id", sa.Integer(), nullable=True)),
            ("locality_id", sa.Column("locality_id", sa.Integer(), nullable=True)),
            ("zone_name", sa.Column("zone_name", sa.String(length=100), nullable=True)),
            ("locality_name", sa.Column("locality_name", sa.String(length=150), nullable=True)),
            ("house_number", sa.Column("house_number", sa.String(length=120), nullable=True)),
            ("building_name", sa.Column("building_name", sa.String(length=200), nullable=True)),
            ("street_name", sa.Column("street_name", sa.String(length=200), nullable=True)),
            ("delivery_instructions", sa.Column("delivery_instructions", sa.Text(), nullable=True)),
        ]
        for col_name, col_def in new_cols:
            if col_name not in existing_cols:
                op.add_column("customer_addresses", col_def)


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())
    if "bengaluru_localities" in tables:
        op.drop_table("bengaluru_localities")
    if "bengaluru_zones" in tables:
        op.drop_table("bengaluru_zones")
    if "delivery_settings" in tables:
        op.drop_table("delivery_settings")
