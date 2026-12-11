from typing import Optional
from sqlalchemy import Boolean, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base
from app.models.base import TimestampMixin


class BusinessSetting(Base, TimestampMixin):
    """Single-row (or multi-branch) configurable business & onboarding settings.
    Never hardcode client details in code; all values are editable from Admin Portal.
    """
    __tablename__ = "business_settings"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    legal_business_name: Mapped[str] = mapped_column(String(255), default="[TO BE PROVIDED]")
    store_display_name: Mapped[str] = mapped_column(String(255), default="[CLIENT TO CONFIRM]")
    logo_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    brand_colors: Mapped[dict] = mapped_column(
        JSON,
        default=lambda: {
            "primary": "#2463EB",
            "deep_navy": "#102A56",
            "background": "#F7F9FC",
            "surface": "#FFFFFF",
            "text": "#172033",
            "secondary_text": "#64748B",
            "accent": "#F59E0B",
            "success": "#16A34A",
            "error": "#DC2626",
        },
    )
    store_description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    owner_name: Mapped[str] = mapped_column(String(255), default="[TO BE PROVIDED]")
    contact_number: Mapped[str] = mapped_column(String(32), default="[TO BE PROVIDED]")
    whatsapp_number: Mapped[str] = mapped_column(String(32), default="[TO BE PROVIDED]")
    business_email: Mapped[str] = mapped_column(String(255), default="[TO BE PROVIDED]")

    physical_address: Mapped[str] = mapped_column(Text, default="[TO BE PROVIDED]")
    state: Mapped[str] = mapped_column(String(100), default="[TO BE CONFIRMED]")
    district: Mapped[str] = mapped_column(String(100), default="[TO BE CONFIRMED]")
    city: Mapped[str] = mapped_column(String(100), default="[TO BE CONFIRMED]")
    pin_code: Mapped[str] = mapped_column(String(16), default="[TO BE CONFIRMED]")

    gstin: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    registration_details: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    opening_hours: Mapped[dict] = mapped_column(
        JSON, default=lambda: {"status": "[TO BE CONFIRMED]", "open": "09:00", "close": "21:00"}
    )
    weekly_holidays: Mapped[list] = mapped_column(JSON, default=list)
    store_pickup_instructions: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    delivery_service_areas: Mapped[list] = mapped_column(JSON, default=list)

    customer_support_details: Mapped[dict] = mapped_column(JSON, default=dict)
    return_refund_policy: Mapped[str] = mapped_column(Text, default="[TO BE CONFIRMED]")
    privacy_policy: Mapped[str] = mapped_column(Text, default="[TO BE CONFIRMED]")
    terms_conditions: Mapped[str] = mapped_column(Text, default="[TO BE CONFIRMED]")
    shipping_delivery_policy: Mapped[str] = mapped_column(Text, default="[TO BE CONFIRMED]")

    currency_code: Mapped[str] = mapped_column(String(8), default="INR")
    currency_symbol: Mapped[str] = mapped_column(String(8), default="₹")
    timezone: Mapped[str] = mapped_column(String(64), default="Asia/Kolkata")
    ai_assistant_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    homepage_config: Mapped[dict] = mapped_column(JSON, default=dict)
