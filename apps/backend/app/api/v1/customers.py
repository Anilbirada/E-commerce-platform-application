from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.auth import User
from app.models.catalogue import Product
from app.models.customer import (
    CustomerAddress,
    CustomerPreference,
    CustomerProfile,
    RecentlyViewedProduct,
    Wishlist,
    WishlistItem,
)

router = APIRouter(prefix="/customers", tags=["Customers"])


class ProfileUpdate(BaseModel):
    full_name: Optional[str] = None
    email: Optional[str] = None
    mobile: Optional[str] = None
    gstin: Optional[str] = None
    customer_type: Optional[str] = None
    profile_photo_url: Optional[str] = None


class AddressCreate(BaseModel):
    label: str = "Home"
    recipient_name: str
    phone: str
    line1: str
    line2: Optional[str] = None
    landmark: Optional[str] = None
    city: str
    district: Optional[str] = None
    state: str
    pin_code: str
    zone_id: Optional[int] = None
    locality_id: Optional[int] = None
    zone_name: Optional[str] = None
    locality_name: Optional[str] = None
    house_number: Optional[str] = None
    building_name: Optional[str] = None
    street_name: Optional[str] = None
    delivery_instructions: Optional[str] = None
    is_default: bool = False


class AddressUpdate(BaseModel):
    label: Optional[str] = None
    recipient_name: Optional[str] = None
    phone: Optional[str] = None
    line1: Optional[str] = None
    line2: Optional[str] = None
    landmark: Optional[str] = None
    city: Optional[str] = None
    district: Optional[str] = None
    state: Optional[str] = None
    pin_code: Optional[str] = None
    zone_id: Optional[int] = None
    locality_id: Optional[int] = None
    zone_name: Optional[str] = None
    locality_name: Optional[str] = None
    house_number: Optional[str] = None
    building_name: Optional[str] = None
    street_name: Optional[str] = None
    delivery_instructions: Optional[str] = None
    is_default: Optional[bool] = None


class PreferenceUpdate(BaseModel):
    email_notifications: Optional[bool] = None
    sms_notifications: Optional[bool] = None
    whatsapp_notifications: Optional[bool] = None
    marketing_opt_in: Optional[bool] = None


def _ensure_profile(db: Session, user: User) -> CustomerProfile:
    prof = db.execute(select(CustomerProfile).where(CustomerProfile.user_id == user.id)).scalar_one_or_none()
    if not prof:
        prof = CustomerProfile(user_id=user.id, customer_code=f"CUST-{user.id:06d}")
        db.add(prof)
        db.flush()
    return prof


@router.get("/profile")
def get_profile(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    prof = _ensure_profile(db, user)
    db.commit()
    return {
        "customer_code": prof.customer_code,
        "full_name": user.full_name,
        "email": user.email,
        "mobile": user.mobile,
        "mobile_verified": user.mobile_verified,
        "email_verified": user.email_verified,
        "customer_type": prof.customer_type,
        "gstin": prof.gstin,
        "profile_photo_url": prof.profile_photo_url,
        "account_status": prof.account_status,
        "created_at": user.created_at,
    }


@router.patch("/profile")
def update_profile(payload: ProfileUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    prof = _ensure_profile(db, user)
    if payload.full_name is not None:
        clean_name = payload.full_name.strip()
        if len(clean_name) < 2:
            raise HTTPException(status_code=400, detail="Full name must be at least 2 characters.")
        user.full_name = clean_name
    if payload.email is not None:
        clean_email = payload.email.strip().lower()
        if clean_email and clean_email != (user.email or "").lower():
            if "@" not in clean_email or "." not in clean_email.split("@")[-1]:
                raise HTTPException(status_code=400, detail="Please enter a valid email address.")
            dup = db.execute(select(User).where(User.email == clean_email, User.id != user.id)).scalar_one_or_none()
            if dup:
                raise HTTPException(status_code=409, detail="Email address is already in use by another account.")
            user.email = clean_email
            user.email_verified = False
    if payload.mobile is not None:
        clean_mob = "".join(ch for ch in payload.mobile if ch.isdigit())
        if clean_mob and clean_mob != (user.mobile or ""):
            if len(clean_mob) < 10 or len(clean_mob) > 15:
                raise HTTPException(status_code=400, detail="Please enter a valid 10-digit mobile number.")
            dup = db.execute(select(User).where(User.mobile == clean_mob, User.id != user.id)).scalar_one_or_none()
            if dup:
                raise HTTPException(status_code=409, detail="Mobile number is already in use by another account.")
            user.mobile = clean_mob
            user.mobile_verified = False
    if payload.gstin is not None:
        prof.gstin = payload.gstin.strip()
    if payload.customer_type in ("individual", "business"):
        prof.customer_type = payload.customer_type
    if payload.profile_photo_url is not None:
        prof.profile_photo_url = payload.profile_photo_url
    db.commit()
    return {
        "message": "Profile updated",
        "full_name": user.full_name,
        "email": user.email,
        "mobile": user.mobile,
    }


def _validate_bengaluru_fields(db: Session, data: dict) -> None:
    locality_id = data.get("locality_id")
    if not locality_id:
        return
    from app.models.delivery import BengaluruLocality, BengaluruZone

    loc = db.get(BengaluruLocality, locality_id)
    if not loc or not loc.is_active:
        raise HTTPException(status_code=400, detail="Selected Bengaluru locality is invalid or inactive.")
    zone_id = data.get("zone_id")
    if zone_id is not None and loc.zone_id != zone_id:
        raise HTTPException(status_code=400, detail="Selected locality does not match the selected Bengaluru zone.")
    pin = (data.get("pin_code") or "").strip()
    allowed = {loc.pincode.strip()} | {p.strip() for p in (loc.additional_pincodes or "").split(",") if p.strip()}
    if pin and pin not in allowed:
        raise HTTPException(status_code=400, detail=f"PIN code '{pin}' does not match {loc.locality_name}.")
    zone = db.get(BengaluruZone, loc.zone_id)
    data["zone_id"] = loc.zone_id
    data["zone_name"] = zone.zone_name if zone else None
    data["locality_name"] = loc.locality_name
    if not pin:
        data["pin_code"] = loc.pincode


@router.get("/addresses")
def list_addresses(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    prof = _ensure_profile(db, user)
    addrs = db.execute(select(CustomerAddress).where(CustomerAddress.customer_id == prof.id)).scalars().all()
    return [
        {
            "id": a.id,
            "label": a.label,
            "recipient_name": a.recipient_name,
            "phone": a.phone,
            "line1": a.line1,
            "line2": a.line2,
            "landmark": a.landmark,
            "city": a.city,
            "district": a.district,
            "state": a.state,
            "pin_code": a.pin_code,
            "zone_id": a.zone_id,
            "locality_id": a.locality_id,
            "zone_name": a.zone_name,
            "locality_name": a.locality_name,
            "house_number": a.house_number,
            "building_name": a.building_name,
            "street_name": a.street_name,
            "delivery_instructions": a.delivery_instructions,
            "is_default": a.is_default,
        }
        for a in addrs
    ]


@router.post("/addresses", status_code=status.HTTP_201_CREATED)
def create_address(payload: AddressCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    prof = _ensure_profile(db, user)
    data = payload.model_dump()
    _validate_bengaluru_fields(db, data)
    if data.get("is_default"):
        existing = db.execute(select(CustomerAddress).where(CustomerAddress.customer_id == prof.id)).scalars().all()
        for a in existing:
            a.is_default = False
    addr = CustomerAddress(customer_id=prof.id, **data)
    db.add(addr)
    db.commit()
    db.refresh(addr)
    return {"id": addr.id, "message": "Address saved", "zone_name": addr.zone_name, "locality_name": addr.locality_name}


@router.patch("/addresses/{address_id}")
def update_address(
    address_id: int,
    payload: AddressUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    prof = _ensure_profile(db, user)
    addr = db.execute(
        select(CustomerAddress).where(CustomerAddress.id == address_id, CustomerAddress.customer_id == prof.id)
    ).scalar_one_or_none()
    if not addr:
        raise HTTPException(status_code=404, detail="Address not found.")

    changes = payload.model_dump(exclude_unset=True)
    required_fields = ("label", "recipient_name", "phone", "line1", "city", "state", "pin_code")
    if any(field in changes and changes[field] is None for field in required_fields):
        raise HTTPException(status_code=422, detail="Required address fields cannot be null.")
    if "locality_id" in changes or "zone_id" in changes:
        merged = {
            "zone_id": changes.get("zone_id", addr.zone_id),
            "locality_id": changes.get("locality_id", addr.locality_id),
            "pin_code": changes.get("pin_code", addr.pin_code),
        }
        _validate_bengaluru_fields(db, merged)
        changes.update(merged)
    if changes.get("is_default") is True:
        existing = db.execute(select(CustomerAddress).where(CustomerAddress.customer_id == prof.id)).scalars().all()
        for existing_address in existing:
            existing_address.is_default = existing_address.id == addr.id
    for field, value in changes.items():
        setattr(addr, field, value)
    db.commit()
    return {"message": "Address updated"}


@router.delete("/addresses/{address_id}")
def delete_address(address_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    prof = _ensure_profile(db, user)
    addr = db.execute(
        select(CustomerAddress).where(CustomerAddress.id == address_id, CustomerAddress.customer_id == prof.id)
    ).scalar_one_or_none()
    if not addr:
        raise HTTPException(status_code=404, detail="Address not found.")
    db.delete(addr)
    db.commit()
    return {"message": "Address deleted"}


@router.get("/wishlist")
def get_wishlist(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    wl = db.execute(select(Wishlist).where(Wishlist.user_id == user.id)).scalar_one_or_none()
    if not wl:
        return {"items": []}
    items = db.execute(
        select(WishlistItem, Product)
        .join(Product, WishlistItem.product_id == Product.id)
        .where(WishlistItem.wishlist_id == wl.id)
    ).all()
    return {
        "items": [
            {
                "id": wi.id,
                "product_id": p.id,
                "name": p.name,
                "slug": p.slug,
                "selling_price": float(p.selling_price),
                "mrp": float(p.mrp),
            }
            for wi, p in items
        ]
    }


@router.post("/wishlist/{product_id}")
def add_to_wishlist(product_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not db.get(Product, product_id):
        raise HTTPException(status_code=404, detail="Product not found.")
    wl = db.execute(select(Wishlist).where(Wishlist.user_id == user.id)).scalar_one_or_none()
    if not wl:
        wl = Wishlist(user_id=user.id)
        db.add(wl)
        db.flush()
    existing = db.execute(
        select(WishlistItem).where(WishlistItem.wishlist_id == wl.id, WishlistItem.product_id == product_id)
    ).scalar_one_or_none()
    if not existing:
        db.add(WishlistItem(wishlist_id=wl.id, product_id=product_id))
    db.commit()
    return {"message": "Added to wishlist"}


@router.delete("/wishlist/{product_id}")
def remove_from_wishlist(product_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    wl = db.execute(select(Wishlist).where(Wishlist.user_id == user.id)).scalar_one_or_none()
    if wl:
        item = db.execute(
            select(WishlistItem).where(WishlistItem.wishlist_id == wl.id, WishlistItem.product_id == product_id)
        ).scalar_one_or_none()
        if item:
            db.delete(item)
            db.commit()
    return {"message": "Removed from wishlist"}


@router.get("/preferences")
def get_preferences(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    pref = db.execute(select(CustomerPreference).where(CustomerPreference.user_id == user.id)).scalar_one_or_none()
    if not pref:
        pref = CustomerPreference(user_id=user.id)
        db.add(pref)
        db.commit()
        db.refresh(pref)
    return {
        "email_notifications": pref.email_notifications,
        "sms_notifications": pref.sms_notifications,
        "whatsapp_notifications": pref.whatsapp_notifications,
        "marketing_opt_in": pref.marketing_opt_in,
    }


@router.patch("/preferences")
def update_preferences(payload: PreferenceUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    pref = db.execute(select(CustomerPreference).where(CustomerPreference.user_id == user.id)).scalar_one_or_none()
    if not pref:
        pref = CustomerPreference(user_id=user.id)
        db.add(pref)
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(pref, k, v)
    db.commit()
    return {"message": "Preferences updated"}
