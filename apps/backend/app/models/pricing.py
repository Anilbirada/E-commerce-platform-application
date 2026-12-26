from datetime import datetime
from decimal import Decimal
from typing import Optional
from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, JSON, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base
from app.models.base import TimestampMixin, utcnow


class PricingConfiguration(Base, TimestampMixin):
    """Category-specific margin targets & variable cost parameters for Adhya Fancy Store."""
    __tablename__ = "pricing_configurations"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    category_slug: Mapped[str] = mapped_column(String(160), unique=True, index=True, nullable=False)
    category_name: Mapped[str] = mapped_column(String(200), nullable=False)
    target_margin_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), default=Decimal("35.00"), nullable=False)
    min_margin_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), default=Decimal("18.00"), nullable=False)
    packaging_cost: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=Decimal("10.00"), nullable=False)
    payment_fee_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), default=Decimal("2.00"), nullable=False)
    shipping_subsidy: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=Decimal("0.00"), nullable=False)
    other_variable_cost: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=Decimal("5.00"), nullable=False)
    use_psychological_pricing: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    default_gst_rate: Mapped[Decimal] = mapped_column(Numeric(5, 2), default=Decimal("12.00"), nullable=False)


class PricingRecommendation(Base, TimestampMixin):
    """AI-generated selling price recommendation awaiting Admin review and approval."""
    __tablename__ = "pricing_recommendations"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), nullable=False, index=True)
    budget_price: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    recommended_price: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    premium_price: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    selected_tier: Mapped[str] = mapped_column(String(24), default="recommended", nullable=False)  # budget | recommended | premium | custom
    selected_price: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    min_profitable_price: Mapped[Optional[Decimal]] = mapped_column(Numeric(12, 2), nullable=True)
    competitor_price: Mapped[Optional[Decimal]] = mapped_column(Numeric(12, 2), nullable=True)
    competitor_source: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    competitor_url: Mapped[Optional[str]] = mapped_column(String(600), nullable=True)
    researched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    expected_gross_profit: Mapped[Optional[Decimal]] = mapped_column(Numeric(12, 2), nullable=True)
    expected_contribution_profit: Mapped[Optional[Decimal]] = mapped_column(Numeric(12, 2), nullable=True)
    expected_margin_pct: Mapped[Optional[Decimal]] = mapped_column(Numeric(6, 2), nullable=True)
    profit_verified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    confidence_score: Mapped[int] = mapped_column(Integer, default=70, nullable=False)  # 0-100
    pricing_method: Mapped[str] = mapped_column(String(48), default="market_category", nullable=False)  # cost_plus | market_category | hybrid
    category_strategy: Mapped[str] = mapped_column(String(120), default="General Retail", nullable=False)
    reasoning: Mapped[str] = mapped_column(Text, default="", nullable=False)
    missing_fields: Mapped[list] = mapped_column(JSON, default=list)
    tax_verification_needed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="pending_approval", nullable=False, index=True)  # pending_approval | approved | rejected | applied | needs_manual_review
    approved_by_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    approved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    applied_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class ProductCostHistory(Base):
    """Audit trail of purchase cost updates per product."""
    __tablename__ = "product_cost_history"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), nullable=False, index=True)
    previous_cost: Mapped[Optional[Decimal]] = mapped_column(Numeric(12, 2), nullable=True)
    new_cost: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    reason: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    changed_by_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class CompetitorPriceReference(Base, TimestampMixin):
    """Comparable Indian market competitor price snapshots with source & date."""
    __tablename__ = "competitor_price_references"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), nullable=False, index=True)
    competitor_name: Mapped[str] = mapped_column(String(150), nullable=False)
    comparable_title: Mapped[str] = mapped_column(String(255), nullable=False)
    competitor_price: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    reference_url: Mapped[Optional[str]] = mapped_column(String(600), nullable=True)
    quality_match: Mapped[str] = mapped_column(String(32), default="comparable", nullable=False)
    researched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
