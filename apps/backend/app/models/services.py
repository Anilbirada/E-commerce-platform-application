from datetime import datetime
from decimal import Decimal
from typing import List, Optional
from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, JSON, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.core.database import Base
from app.models.base import TimestampMixin, utcnow


class PrintingService(Base, TimestampMixin):
    __tablename__ = "printing_services"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    slug: Mapped[str] = mapped_column(String(160), unique=True, nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class PrintingPriceRule(Base, TimestampMixin):
    __tablename__ = "printing_price_rules"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    color_mode: Mapped[str] = mapped_column(String(16), nullable=False)  # bw | color
    paper_size: Mapped[str] = mapped_column(String(16), nullable=False)  # A4 | A3 | Aadhaar | Custom
    sided: Mapped[str] = mapped_column(String(16), nullable=False)       # single | double
    paper_type: Mapped[str] = mapped_column(String(32), default="standard_75gsm", nullable=False)
    pricing_basis: Mapped[str] = mapped_column(String(32), default="per_page", nullable=False)  # per_page | per_sheet | per_job | per_item | starting_price
    service_name: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    requires_business_confirmation: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    price_per_page: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    binding_price: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=Decimal("30.00"), nullable=False)
    lamination_price_per_page: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=Decimal("15.00"), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class PrintingOrder(Base, TimestampMixin):
    __tablename__ = "printing_orders"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    print_order_number: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    color_mode: Mapped[str] = mapped_column(String(16), nullable=False)
    paper_size: Mapped[str] = mapped_column(String(16), nullable=False)
    sided: Mapped[str] = mapped_column(String(16), nullable=False)
    paper_type: Mapped[str] = mapped_column(String(32), default="standard_75gsm", nullable=False)
    copies: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    page_count: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    binding_type: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)  # none | spiral | comb
    lamination: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    special_instructions: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    requires_manual_quote: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    quoted_amount: Mapped[Optional[Decimal]] = mapped_column(Numeric(12, 2), nullable=True)
    fulfilment_type: Mapped[str] = mapped_column(String(32), default="store_pickup", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="submitted", nullable=False, index=True)  # submitted, quoted, approved, queued, printing, completed, ready_for_pickup, dispatched, rejected
    payment_status: Mapped[str] = mapped_column(String(32), default="pending", nullable=False)
    rejection_reason: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)

    files: Mapped[List["PrintingOrderFile"]] = relationship(back_populates="printing_order", cascade="all, delete-orphan")


class PrintingOrderFile(Base):
    __tablename__ = "printing_order_files"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    printing_order_id: Mapped[int] = mapped_column(ForeignKey("printing_orders.id", ondelete="CASCADE"), nullable=False, index=True)
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    storage_key: Mapped[str] = mapped_column(String(500), nullable=False)
    file_size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    sha256_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    detected_pages: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    uploaded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    printing_order: Mapped["PrintingOrder"] = relationship(back_populates="files")


class PrintingJobStatusHistory(Base):
    __tablename__ = "printing_job_status_history"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    printing_order_id: Mapped[int] = mapped_column(ForeignKey("printing_orders.id", ondelete="CASCADE"), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(32), nullable=False)
    note: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    actor_user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class CustomizationTemplate(Base, TimestampMixin):
    __tablename__ = "customization_templates"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    product_type: Mapped[str] = mapped_column(String(64), nullable=False, index=True)  # tshirt, hoodie, mug, bottle, phone_case, frame, cushion, keychain, diary, calendar
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    base_price: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    available_colors: Mapped[list] = mapped_column(JSON, default=list)
    available_sizes: Mapped[list] = mapped_column(JSON, default=list)
    canvas_config: Mapped[dict] = mapped_column(JSON, default=dict)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class CustomizationProject(Base, TimestampMixin):
    __tablename__ = "customization_projects"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    project_number: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    template_id: Mapped[int] = mapped_column(ForeignKey("customization_templates.id", ondelete="RESTRICT"), nullable=False)
    selected_color: Mapped[str] = mapped_column(String(64), nullable=False)
    selected_size: Mapped[str] = mapped_column(String(64), nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    design_state: Mapped[dict] = mapped_column(JSON, default=dict)
    preview_disclaimer_accepted: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    quoted_price: Mapped[Optional[Decimal]] = mapped_column(Numeric(12, 2), nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="draft", nullable=False, index=True)  # draft, submitted, revision_requested, approved, in_production, completed, dispatched

    artworks: Mapped[List["CustomizationArtwork"]] = relationship(back_populates="project", cascade="all, delete-orphan")


class CustomizationArtwork(Base):
    __tablename__ = "customization_artwork"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("customization_projects.id", ondelete="CASCADE"), nullable=False, index=True)
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    storage_key: Mapped[str] = mapped_column(String(500), nullable=False)
    sha256_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    uploaded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    project: Mapped["CustomizationProject"] = relationship(back_populates="artworks")


class CustomizationApproval(Base):
    __tablename__ = "customization_approvals"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("customization_projects.id", ondelete="CASCADE"), nullable=False, index=True)
    reviewer_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    decision: Mapped[str] = mapped_column(String(32), nullable=False)  # approved | revision_requested
    comments: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
