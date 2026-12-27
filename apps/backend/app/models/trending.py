from datetime import datetime
from typing import Optional
from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.core.database import Base
from app.models.base import TimestampMixin, utcnow


class TrendingConfig(Base, TimestampMixin):
    __tablename__ = "trending_configs"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    mode: Mapped[str] = mapped_column(String(32), default="hybrid", nullable=False)  # auto, curated, hybrid
    homepage_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    display_limit: Mapped[int] = mapped_column(Integer, default=30, nullable=False)
    default_period: Mapped[str] = mapped_column(String(24), default="month", nullable=False)  # today, week, month, all
    section_title: Mapped[str] = mapped_column(String(160), default="Trending Products", nullable=False)
    section_subtitle: Mapped[str] = mapped_column(
        String(320),
        default="Discover popular products, customer favourites and the latest picks from ADHYA FANCY GENERAL STORE.",
        nullable=False,
    )
    updated_by_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)


class TrendingCuratedItem(Base, TimestampMixin):
    __tablename__ = "trending_curated_items"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), unique=True, index=True, nullable=False)
    is_featured: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_trending: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    priority: Mapped[int] = mapped_column(Integer, default=100, nullable=False, index=True)
    start_date: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    end_date: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False, index=True)
    created_by_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    product = relationship("Product")


class ProductEngagementEvent(Base):
    __tablename__ = "product_engagement_events"
    __table_args__ = (
        Index("ix_engagement_prod_type_created", "product_id", "event_type", "created_at"),
        Index("ix_engagement_dedup", "product_id", "event_type", "session_hash", "created_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), nullable=False, index=True)
    event_type: Mapped[str] = mapped_column(String(32), nullable=False, index=True)  # view, cart_add, wishlist_add
    session_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
