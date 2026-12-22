from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, File, Request, UploadFile
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.cache import cache_get, cache_invalidate_prefix, cache_set
from app.core.database import get_db
from app.core.deps import record_audit_log, require_roles
from app.core.storage import ALLOWED_IMAGE_EXTENSIONS, save_uploaded_file
from app.models.auth import User
from app.models.settings import BusinessSetting

router = APIRouter(prefix="/settings", tags=["Business Settings"])


class BusinessSettingUpdate(BaseModel):
    legal_business_name: Optional[str] = None
    store_display_name: Optional[str] = None
    logo_url: Optional[str] = None
    upi_qr_image_url: Optional[str] = None
    upi_payment_instructions: Optional[str] = None
    brand_colors: Optional[Dict[str, str]] = None
    store_description: Optional[str] = None
    owner_name: Optional[str] = None
    contact_number: Optional[str] = None
    whatsapp_number: Optional[str] = None
    business_email: Optional[str] = None
    physical_address: Optional[str] = None
    state: Optional[str] = None
    district: Optional[str] = None
    city: Optional[str] = None
    pin_code: Optional[str] = None
    google_maps_url: Optional[str] = None
    gstin: Optional[str] = None
    registration_details: Optional[str] = None
    opening_hours: Optional[Dict[str, Any]] = None
    weekly_holidays: Optional[List[str]] = None
    store_pickup_instructions: Optional[str] = None
    delivery_service_areas: Optional[List[str]] = None
    customer_support_details: Optional[Dict[str, Any]] = None
    return_refund_policy: Optional[str] = None
    privacy_policy: Optional[str] = None
    terms_conditions: Optional[str] = None
    shipping_delivery_policy: Optional[str] = None
    ai_assistant_enabled: Optional[bool] = None
    homepage_config: Optional[Dict[str, Any]] = None


@router.get("")
def get_public_settings(db: Session = Depends(get_db)):
    cached = cache_get("settings:public")
    if cached is not None:
        return cached
    setting = db.execute(select(BusinessSetting)).scalar_one_or_none()
    if not setting:
        setting = BusinessSetting()
        db.add(setting)
        db.commit()
        db.refresh(setting)
    result = {
        "id": setting.id,
        "legal_business_name": setting.legal_business_name,
        "store_display_name": setting.store_display_name,
        "logo_url": setting.logo_url,
        "upi_qr_image_url": setting.upi_qr_image_url,
        "upi_payment_instructions": setting.upi_payment_instructions,
        "brand_colors": setting.brand_colors,
        "store_description": setting.store_description,
        "contact_number": setting.contact_number,
        "whatsapp_number": setting.whatsapp_number,
        "business_email": setting.business_email,
        "physical_address": setting.physical_address,
        "state": setting.state,
        "district": setting.district,
        "city": setting.city,
        "pin_code": setting.pin_code,
        "google_maps_url": setting.google_maps_url,
        "gstin": setting.gstin,
        "opening_hours": setting.opening_hours,
        "weekly_holidays": setting.weekly_holidays,
        "store_pickup_instructions": setting.store_pickup_instructions,
        "delivery_service_areas": setting.delivery_service_areas,
        "customer_support_details": setting.customer_support_details,
        "return_refund_policy": setting.return_refund_policy,
        "privacy_policy": setting.privacy_policy,
        "terms_conditions": setting.terms_conditions,
        "shipping_delivery_policy": setting.shipping_delivery_policy,
        "currency_code": setting.currency_code,
        "currency_symbol": setting.currency_symbol,
        "timezone": setting.timezone,
        "ai_assistant_enabled": setting.ai_assistant_enabled,
        "homepage_config": setting.homepage_config,
    }
    cache_set("settings:public", result, ttl_seconds=300)
    return result


@router.patch("")
def update_business_settings(
    payload: BusinessSettingUpdate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("super_admin", "store_owner", "store_manager")),
):
    setting = db.execute(select(BusinessSetting)).scalar_one_or_none()
    if not setting:
        setting = BusinessSetting()
        db.add(setting)
    updates = payload.model_dump(exclude_unset=True)
    for k, v in updates.items():
        setattr(setting, k, v)
    record_audit_log(db, admin.id, "settings.update", "business_settings", str(setting.id), updates, request)
    db.commit()
    db.refresh(setting)
    cache_invalidate_prefix("settings:")
    return {"message": "Business settings updated", "updated_fields": list(updates.keys())}


@router.post("/upi-qr")
async def upload_upi_qr(
    request: Request,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("super_admin", "store_owner", "store_manager")),
):
    storage_key, _, _ = await save_uploaded_file(
        file, folder="settings", allowed_extensions=ALLOWED_IMAGE_EXTENSIONS, is_private=False
    )
    url = f"/media/public/{storage_key}"
    setting = db.execute(select(BusinessSetting)).scalar_one_or_none()
    if not setting:
        setting = BusinessSetting()
        db.add(setting)
    setting.upi_qr_image_url = url
    record_audit_log(db, admin.id, "settings.upi_qr_upload", "business_settings", str(setting.id), {"url": url}, request)
    db.commit()
    cache_invalidate_prefix("settings:")
    return {"upi_qr_image_url": url}


@router.post("/logo")
async def upload_store_logo(
    request: Request,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("super_admin", "store_owner", "store_manager")),
):
    storage_key, _, _ = await save_uploaded_file(
        file, folder="settings", allowed_extensions=ALLOWED_IMAGE_EXTENSIONS, is_private=False
    )
    url = f"/media/public/{storage_key}"
    setting = db.execute(select(BusinessSetting)).scalar_one_or_none()
    if not setting:
        setting = BusinessSetting()
        db.add(setting)
    setting.logo_url = url
    record_audit_log(db, admin.id, "settings.logo_upload", "business_settings", str(setting.id), {"url": url}, request)
    db.commit()
    cache_invalidate_prefix("settings:")
    return {"logo_url": url}
