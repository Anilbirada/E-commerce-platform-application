"""Add AI pricing recommendations, category pricing configs, cost history, and competitor references.

Revision ID: 0006_ai_pricing_profit
Revises: 0005_delivery_bengaluru
Create Date: 2026-12-26
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = "0006_ai_pricing_profit"
down_revision: Union[str, None] = "0005_delivery_bengaluru"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "pricing_configurations" not in tables:
        op.create_table(
            "pricing_configurations",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("category_slug", sa.String(160), unique=True, nullable=False, index=True),
            sa.Column("category_name", sa.String(200), nullable=False),
            sa.Column("target_margin_pct", sa.Numeric(5, 2), nullable=False, server_default="35.00"),
            sa.Column("min_margin_pct", sa.Numeric(5, 2), nullable=False, server_default="18.00"),
            sa.Column("packaging_cost", sa.Numeric(10, 2), nullable=False, server_default="10.00"),
            sa.Column("payment_fee_pct", sa.Numeric(5, 2), nullable=False, server_default="2.00"),
            sa.Column("shipping_subsidy", sa.Numeric(10, 2), nullable=False, server_default="0.00"),
            sa.Column("other_variable_cost", sa.Numeric(10, 2), nullable=False, server_default="5.00"),
            sa.Column("use_psychological_pricing", sa.Boolean(), nullable=False, server_default=sa.text("true")),
            sa.Column("default_gst_rate", sa.Numeric(5, 2), nullable=False, server_default="12.00"),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        )

    if "pricing_recommendations" not in tables:
        op.create_table(
            "pricing_recommendations",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("product_id", sa.Integer(), sa.ForeignKey("products.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("budget_price", sa.Numeric(12, 2), nullable=False),
            sa.Column("recommended_price", sa.Numeric(12, 2), nullable=False),
            sa.Column("premium_price", sa.Numeric(12, 2), nullable=False),
            sa.Column("selected_tier", sa.String(24), nullable=False, server_default="recommended"),
            sa.Column("selected_price", sa.Numeric(12, 2), nullable=False),
            sa.Column("min_profitable_price", sa.Numeric(12, 2), nullable=True),
            sa.Column("competitor_price", sa.Numeric(12, 2), nullable=True),
            sa.Column("competitor_source", sa.String(200), nullable=True),
            sa.Column("competitor_url", sa.String(600), nullable=True),
            sa.Column("researched_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("expected_gross_profit", sa.Numeric(12, 2), nullable=True),
            sa.Column("expected_contribution_profit", sa.Numeric(12, 2), nullable=True),
            sa.Column("expected_margin_pct", sa.Numeric(6, 2), nullable=True),
            sa.Column("profit_verified", sa.Boolean(), nullable=False, server_default=sa.text("false")),
            sa.Column("confidence_score", sa.Integer(), nullable=False, server_default="70"),
            sa.Column("pricing_method", sa.String(48), nullable=False, server_default="market_category"),
            sa.Column("category_strategy", sa.String(120), nullable=False, server_default="General Retail"),
            sa.Column("reasoning", sa.Text(), nullable=False, server_default=""),
            sa.Column("missing_fields", sa.JSON(), nullable=True),
            sa.Column("tax_verification_needed", sa.Boolean(), nullable=False, server_default=sa.text("false")),
            sa.Column("status", sa.String(32), nullable=False, server_default="pending_approval", index=True),
            sa.Column("approved_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("applied_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        )

    if "product_cost_history" not in tables:
        op.create_table(
            "product_cost_history",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("product_id", sa.Integer(), sa.ForeignKey("products.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("previous_cost", sa.Numeric(12, 2), nullable=True),
            sa.Column("new_cost", sa.Numeric(12, 2), nullable=False),
            sa.Column("reason", sa.String(255), nullable=True),
            sa.Column("changed_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        )

    if "competitor_price_references" not in tables:
        op.create_table(
            "competitor_price_references",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("product_id", sa.Integer(), sa.ForeignKey("products.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("competitor_name", sa.String(150), nullable=False),
            sa.Column("comparable_title", sa.String(255), nullable=False),
            sa.Column("competitor_price", sa.Numeric(12, 2), nullable=False),
            sa.Column("reference_url", sa.String(600), nullable=True),
            sa.Column("quality_match", sa.String(32), nullable=False, server_default="comparable"),
            sa.Column("researched_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        )


def downgrade() -> None:
    op.drop_table("competitor_price_references")
    op.drop_table("product_cost_history")
    op.drop_table("pricing_recommendations")
    op.drop_table("pricing_configurations")
