"""Enterprise schema baseline and incremental column updates

Revision ID: 0001_enterprise_schema
Revises:
Create Date: 2026-12-16
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect

from app.core.database import Base
import app.models  # noqa: F401

revision = "0001_enterprise_schema"
down_revision = None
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

    _add_column_if_missing("users", sa.Column("customer_type", sa.String(length=32), server_default="individual", nullable=False))
    _add_column_if_missing("business_settings", sa.Column("upi_qr_image_url", sa.String(length=500), nullable=True))
    _add_column_if_missing("business_settings", sa.Column("upi_payment_instructions", sa.Text(), nullable=True))
    _add_column_if_missing("payments", sa.Column("upi_reference", sa.String(length=128), nullable=True))
    _add_column_if_missing("payments", sa.Column("verification_notes", sa.Text(), nullable=True))
    _add_column_if_missing("payments", sa.Column("verified_by_id", sa.Integer(), nullable=True))
    _add_column_if_missing("payments", sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True))
    _add_column_if_missing("printing_price_rules", sa.Column("pricing_basis", sa.String(length=32), server_default="per_page", nullable=False))
    _add_column_if_missing("printing_price_rules", sa.Column("service_name", sa.String(length=150), nullable=True))
    _add_column_if_missing("printing_price_rules", sa.Column("requires_business_confirmation", sa.Boolean(), server_default=sa.false(), nullable=False))


def downgrade() -> None:
    # Non-destructive downgrade: preserve historical business & financial records.
    pass
