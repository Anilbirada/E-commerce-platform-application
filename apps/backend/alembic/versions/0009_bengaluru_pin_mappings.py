"""Add normalized bengaluru_pincode_mappings table and locality metadata columns.

Revision ID: 0009_bengaluru_pin_mappings
Revises: 0008_cart_price_snapshot
Create Date: 2026-12-27
"""
from alembic import op
import sqlalchemy as sa


revision = "0009_bengaluru_pin_mappings"
down_revision = "0008_cart_price_snapshot"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)

    loc_cols = {c["name"] for c in insp.get_columns("bengaluru_localities")}
    if "alternative_names" not in loc_cols:
        op.add_column("bengaluru_localities", sa.Column("alternative_names", sa.Text(), nullable=True))
    if "store_delivery_enabled" not in loc_cols:
        op.add_column(
            "bengaluru_localities",
            sa.Column("store_delivery_enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        )
    if "last_verified_at" not in loc_cols:
        op.add_column("bengaluru_localities", sa.Column("last_verified_at", sa.DateTime(timezone=True), nullable=True))

    if not insp.has_table("bengaluru_pincode_mappings"):
        op.create_table(
            "bengaluru_pincode_mappings",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("locality_id", sa.Integer(), sa.ForeignKey("bengaluru_localities.id", ondelete="CASCADE"), nullable=False),
            sa.Column("pin_code", sa.String(length=12), nullable=False),
            sa.Column("post_office_name", sa.String(length=150), nullable=False),
            sa.Column("district", sa.String(length=100), nullable=False, server_default="Bengaluru Urban"),
            sa.Column("state", sa.String(length=100), nullable=False, server_default="Karnataka"),
            sa.Column("taluk", sa.String(length=100), nullable=True),
            sa.Column("postal_delivery_status", sa.String(length=32), nullable=False, server_default="Delivery"),
            sa.Column("store_serviceable", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("verification_source", sa.String(length=200), nullable=False, server_default="India Post Bengaluru Directory"),
            sa.Column("last_verified_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.UniqueConstraint("locality_id", "pin_code", "post_office_name", name="uq_blr_loc_pin_po"),
        )
        op.create_index("ix_bengaluru_pincode_mappings_locality_id", "bengaluru_pincode_mappings", ["locality_id"])
        op.create_index("ix_bengaluru_pincode_mappings_pin_code", "bengaluru_pincode_mappings", ["pin_code"])


def downgrade() -> None:
    op.drop_index("ix_bengaluru_pincode_mappings_pin_code", table_name="bengaluru_pincode_mappings")
    op.drop_index("ix_bengaluru_pincode_mappings_locality_id", table_name="bengaluru_pincode_mappings")
    op.drop_table("bengaluru_pincode_mappings")
    op.drop_column("bengaluru_localities", "last_verified_at")
    op.drop_column("bengaluru_localities", "store_delivery_enabled")
    op.drop_column("bengaluru_localities", "alternative_names")
