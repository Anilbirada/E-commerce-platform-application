from datetime import datetime
from typing import Optional
from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base
from app.models.base import TimestampMixin


class HomepageBanner(Base, TimestampMixin):
    __tablename__ = "homepage_banners"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    tag: Mapped[str] = mapped_column(String(80), nullable=False)
    title: Mapped[str] = mapped_column(String(180), nullable=False)
    subtitle: Mapped[str] = mapped_column(String(360), nullable=False)
    cta_label: Mapped[str] = mapped_column(String(80), default="Shop Now", nullable=False)
    cta_href: Mapped[str] = mapped_column(String(300), default="/products", nullable=False)
    image_url: Mapped[str] = mapped_column(String(500), nullable=False)
    bg_gradient: Mapped[str] = mapped_column(
        String(160),
        default="from-[#153E75] via-[#2563EB] to-[#06B6D4]",
        nullable=False,
    )
    display_order: Mapped[int] = mapped_column(Integer, default=10, nullable=False, index=True)
    start_date: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    end_date: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False, index=True)
    updated_by_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)


class HomepageSectionConfig(Base, TimestampMixin):
    __tablename__ = "homepage_section_configs"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    section_key: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    subtitle: Mapped[str] = mapped_column(String(320), default="", nullable=False)
    display_order: Mapped[int] = mapped_column(Integer, default=10, nullable=False, index=True)
    is_visible: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    item_limit: Mapped[int] = mapped_column(Integer, default=10, nullable=False)
    updated_by_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
