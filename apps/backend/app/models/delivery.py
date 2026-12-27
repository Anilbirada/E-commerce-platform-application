from datetime import datetime
from decimal import Decimal
from typing import Optional
from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, Numeric, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base
from app.models.base import TimestampMixin, utcnow


class ShippingZone(Base, TimestampMixin):
    __tablename__ = "shipping_zones"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    base_charge: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=Decimal("40.00"), nullable=False)
    free_shipping_above: Mapped[Optional[Decimal]] = mapped_column(Numeric(10, 2), default=Decimal("499.00"), nullable=True)
    estimated_days_min: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    estimated_days_max: Mapped[int] = mapped_column(Integer, default=3, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class DeliveryArea(Base, TimestampMixin):
    __tablename__ = "delivery_areas"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    zone_id: Mapped[int] = mapped_column(ForeignKey("shipping_zones.id", ondelete="CASCADE"), nullable=False, index=True)
    pin_code: Mapped[str] = mapped_column(String(12), unique=True, index=True, nullable=False)
    area_name: Mapped[str] = mapped_column(String(150), nullable=False)
    city: Mapped[str] = mapped_column(String(100), nullable=False)
    cod_available: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    express_available: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_serviceable: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class Shipment(Base, TimestampMixin):
    __tablename__ = "shipments"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"), unique=True, nullable=False)
    tracking_number: Mapped[Optional[str]] = mapped_column(String(100), unique=True, index=True, nullable=True)
    carrier_name: Mapped[str] = mapped_column(String(100), default="Local Store Delivery", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="pending", nullable=False)  # pending, packed, shipped, out_for_delivery, delivered, failed
    estimated_delivery_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    delivered_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class DeliveryAssignment(Base, TimestampMixin):
    __tablename__ = "delivery_assignments"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    shipment_id: Mapped[int] = mapped_column(ForeignKey("shipments.id", ondelete="CASCADE"), nullable=False, index=True)
    delivery_staff_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(32), default="assigned", nullable=False)  # assigned, picked_up, delivered, failed
    proof_of_delivery_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    delivery_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)


class DeliveryEvent(Base):
    __tablename__ = "delivery_events"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    shipment_id: Mapped[int] = mapped_column(ForeignKey("shipments.id", ondelete="CASCADE"), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(32), nullable=False)
    location: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    description: Mapped[str] = mapped_column(String(255), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class PickupRecord(Base, TimestampMixin):
    __tablename__ = "pickup_records"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"), unique=True, nullable=False)
    pickup_code: Mapped[str] = mapped_column(String(16), nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="awaiting_packing", nullable=False)  # awaiting_packing, ready_for_pickup, picked_up
    verified_by_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    picked_up_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class DeliverySetting(Base, TimestampMixin):
    """Store-wide delivery threshold & free home delivery policy (default ₹500 min, ₹0 charge)."""

    __tablename__ = "delivery_settings"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    minimum_order_value: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("500.00"), nullable=False)
    delivery_charge: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"), nullable=False)
    free_delivery_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    home_delivery_minimum_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    store_pickup_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    updated_by_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)


class BengaluruZone(Base, TimestampMixin):
    __tablename__ = "bengaluru_zones"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    zone_name: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    zone_code: Mapped[str] = mapped_column(String(32), unique=True, index=True, nullable=False)
    display_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class BengaluruLocality(Base, TimestampMixin):
    __tablename__ = "bengaluru_localities"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    zone_id: Mapped[int] = mapped_column(ForeignKey("bengaluru_zones.id", ondelete="RESTRICT"), nullable=False, index=True)
    locality_name: Mapped[str] = mapped_column(String(150), nullable=False, index=True)
    alternative_names: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    locality_code: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    pincode: Mapped[str] = mapped_column(String(12), nullable=False, index=True)
    additional_pincodes: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)  # comma-separated extra PINs if applicable
    verification_status: Mapped[str] = mapped_column(String(32), default="verified", nullable=False)
    data_source: Mapped[str] = mapped_column(String(200), default="India Post / BBMP Bengaluru Directory", nullable=False)
    store_delivery_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    last_verified_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class BengaluruPincodeMapping(Base, TimestampMixin):
    """Normalized many-to-many / one-to-many mapping between Bengaluru localities and India Post PIN codes."""

    __tablename__ = "bengaluru_pincode_mappings"
    __table_args__ = (
        UniqueConstraint("locality_id", "pin_code", "post_office_name", name="uq_blr_loc_pin_po"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    locality_id: Mapped[int] = mapped_column(ForeignKey("bengaluru_localities.id", ondelete="CASCADE"), nullable=False, index=True)
    pin_code: Mapped[str] = mapped_column(String(12), nullable=False, index=True)
    post_office_name: Mapped[str] = mapped_column(String(150), nullable=False)
    district: Mapped[str] = mapped_column(String(100), default="Bengaluru Urban", nullable=False)
    state: Mapped[str] = mapped_column(String(100), default="Karnataka", nullable=False)
    taluk: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    postal_delivery_status: Mapped[str] = mapped_column(String(32), default="Delivery", nullable=False)
    store_serviceable: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    verification_source: Mapped[str] = mapped_column(String(200), default="India Post Bengaluru Directory", nullable=False)
    last_verified_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
