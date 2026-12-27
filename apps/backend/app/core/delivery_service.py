"""Central Delivery Serviceability & Bengaluru PIN Validation Engine.

Single authoritative backend service used by:
- Product Detail Page PIN checker (GET /api/v1/delivery/check/{pin_code})
- Cart & Checkout address validation (POST /api/v1/delivery/validate-address & POST /api/v1/checkout)
- Customer Address management
- Admin Portal delivery management
"""
from decimal import Decimal
import re
from typing import Any, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.delivery import (
    BengaluruLocality,
    BengaluruPincodeMapping,
    BengaluruZone,
    DeliveryArea,
    DeliverySetting,
    ShippingZone,
)

PIN_REGEX = re.compile(r"^[1-9][0-9]{5}$")


def is_valid_pin_format(pin_code: Optional[str]) -> bool:
    return bool(pin_code and PIN_REGEX.fullmatch(pin_code.strip()))


def get_delivery_policy(db: Session) -> dict[str, Any]:
    ds = db.execute(select(DeliverySetting)).scalar_one_or_none()
    min_order_val = float(ds.minimum_order_value) if ds else 500.0
    free_enabled = bool(ds.free_delivery_enabled) if ds else True
    min_enabled = bool(ds.home_delivery_minimum_enabled) if ds else True
    configured_charge = float(ds.delivery_charge) if ds else 0.0
    pickup_enabled = bool(ds.store_pickup_enabled) if ds else True
    effective_charge = 0.0 if free_enabled else configured_charge
    return {
        "minimum_order_value": min_order_val,
        "free_delivery_enabled": free_enabled,
        "home_delivery_minimum_enabled": min_enabled,
        "delivery_charge": effective_charge,
        "store_pickup_enabled": pickup_enabled,
    }


def get_locality_allowed_pins(db: Session, locality: BengaluruLocality) -> set[str]:
    pins: set[str] = set()
    if locality.pincode and locality.pincode.strip():
        pins.add(locality.pincode.strip())
    if locality.additional_pincodes:
        for p in locality.additional_pincodes.split(","):
            if p.strip():
                pins.add(p.strip())
    mapped = db.execute(
        select(BengaluruPincodeMapping.pin_code).where(
            BengaluruPincodeMapping.locality_id == locality.id,
            BengaluruPincodeMapping.is_active == True,
        )
    ).scalars().all()
    for p in mapped:
        if p and p.strip():
            pins.add(p.strip())
    return pins


def check_pin_serviceability(
    db: Session,
    pin_code: str,
    *,
    order_amount: Optional[float] = None,
    zone_id: Optional[int] = None,
    locality_id: Optional[int] = None,
) -> dict[str, Any]:
    """Centralized PIN & Bengaluru locality serviceability check."""
    pin = (pin_code or "").strip()
    policy = get_delivery_policy(db)
    min_val = policy["minimum_order_value"]
    free_enabled = policy["free_delivery_enabled"]
    min_enabled = policy["home_delivery_minimum_enabled"]
    effective_charge = policy["delivery_charge"]
    pickup_enabled = policy["store_pickup_enabled"]

    if not is_valid_pin_format(pin):
        return {
            "valid_format": False,
            "pin_code": pin,
            "serviceable": False,
            "postal_valid": False,
            "store_pickup_available": pickup_enabled,
            "minimum_order_value": min_val,
            "free_delivery_enabled": free_enabled,
            "base_charge": effective_charge,
            "matches": [],
            "message": "Please enter a valid 6-digit PIN code.",
        }

    # 1. Query normalized bengaluru_pincode_mappings first
    rows = db.execute(
        select(BengaluruPincodeMapping, BengaluruLocality, BengaluruZone)
        .join(BengaluruLocality, BengaluruPincodeMapping.locality_id == BengaluruLocality.id)
        .join(BengaluruZone, BengaluruLocality.zone_id == BengaluruZone.id)
        .where(BengaluruPincodeMapping.pin_code == pin)
        .order_by(BengaluruZone.display_order, BengaluruLocality.locality_name, BengaluruPincodeMapping.post_office_name)
    ).all()

    all_matches: list[dict[str, Any]] = []
    serviceable_matches: list[dict[str, Any]] = []
    for m, loc, z in rows:
        item = {
            "mapping_id": m.id,
            "locality_id": loc.id,
            "locality_name": loc.locality_name,
            "alternative_names": loc.alternative_names,
            "zone_id": z.id,
            "zone_name": z.zone_name,
            "zone_code": z.zone_code,
            "pin_code": m.pin_code,
            "post_office_name": m.post_office_name,
            "district": m.district,
            "state": m.state,
            "taluk": m.taluk,
            "postal_delivery_status": m.postal_delivery_status,
            "store_serviceable": bool(m.is_active and m.store_serviceable and loc.is_active and loc.store_delivery_enabled and z.is_active),
            "verification_source": m.verification_source,
        }
        all_matches.append(item)
        if item["store_serviceable"]:
            serviceable_matches.append(item)

    # 2. Fallback to bengaluru_localities direct pincode / additional_pincodes if mapping table not yet populated for that locality
    if not all_matches:
        locs = db.execute(
            select(BengaluruLocality, BengaluruZone)
            .join(BengaluruZone, BengaluruLocality.zone_id == BengaluruZone.id)
            .where(
                (BengaluruLocality.pincode == pin)
                | (BengaluruLocality.additional_pincodes.ilike(f"%{pin}%"))
            )
            .order_by(BengaluruZone.display_order, BengaluruLocality.locality_name)
        ).all()
        for loc, z in locs:
            allowed = {loc.pincode.strip()} | {p.strip() for p in (loc.additional_pincodes or "").split(",") if p.strip()}
            if pin not in allowed:
                continue
            item = {
                "mapping_id": None,
                "locality_id": loc.id,
                "locality_name": loc.locality_name,
                "alternative_names": loc.alternative_names,
                "zone_id": z.id,
                "zone_name": z.zone_name,
                "zone_code": z.zone_code,
                "pin_code": pin,
                "post_office_name": f"{loc.locality_name} S.O",
                "district": "Bengaluru Urban",
                "state": "Karnataka",
                "taluk": "Bengaluru",
                "postal_delivery_status": "Delivery",
                "store_serviceable": bool(loc.is_active and loc.store_delivery_enabled and z.is_active),
                "verification_source": loc.data_source,
            }
            all_matches.append(item)
            if item["store_serviceable"]:
                serviceable_matches.append(item)

    # Filter if specific locality_id or zone_id was requested
    filtered_serviceable = serviceable_matches
    if locality_id is not None:
        filtered_serviceable = [m for m in filtered_serviceable if m["locality_id"] == locality_id]
    if zone_id is not None:
        filtered_serviceable = [m for m in filtered_serviceable if m["zone_id"] == zone_id]

    if filtered_serviceable:
        primary = filtered_serviceable[0]
        below_min = bool(min_enabled and order_amount is not None and float(order_amount) < min_val)
        remaining = max(0.0, round(min_val - float(order_amount), 2)) if order_amount is not None else 0.0

        if below_min:
            msg = (
                f"Delivery is available in your area ({primary['locality_name']}, {primary['zone_name']}) "
                f"for orders of ₹{int(min_val)} or more. You can also choose store pickup."
            )
        elif free_enabled:
            msg = (
                f"✓ Great! Delivery is available at your Bengaluru location. "
                f"FREE Home Delivery on orders ₹{int(min_val)}+ (or Free Store Pickup at Yaranadahalli)."
            )
        else:
            msg = f"✓ Great! Delivery is available at your Bengaluru location (₹{effective_charge:.0f} delivery charge)."

        return {
            "valid_format": True,
            "pin_code": pin,
            "serviceable": True,
            "postal_valid": True,
            "is_bengaluru": True,
            "area_name": primary["locality_name"],
            "locality_id": primary["locality_id"],
            "locality_name": primary["locality_name"],
            "zone_id": primary["zone_id"],
            "zone_name": primary["zone_name"],
            "post_office_name": primary["post_office_name"],
            "city": "Bengaluru",
            "district": primary["district"],
            "state": primary["state"],
            "cod_available": True,
            "express_available": True,
            "base_charge": effective_charge,
            "minimum_order_value": min_val,
            "free_delivery_enabled": free_enabled,
            "free_shipping_above": min_val if free_enabled else None,
            "order_eligible_for_home_delivery": not below_min,
            "remaining_for_free_delivery": remaining if below_min else 0.0,
            "store_pickup_available": pickup_enabled,
            "estimated_days": "1-2 days",
            "multiple_localities": len({m["locality_id"] for m in filtered_serviceable}) > 1,
            "matches": filtered_serviceable,
            "message": msg,
        }

    # Known Bengaluru postal PIN, but currently disabled for store delivery
    if all_matches:
        first = all_matches[0]
        return {
            "valid_format": True,
            "pin_code": pin,
            "serviceable": False,
            "postal_valid": True,
            "is_bengaluru": True,
            "area_name": first["locality_name"],
            "zone_name": first["zone_name"],
            "city": "Bengaluru",
            "state": first["state"],
            "base_charge": effective_charge,
            "minimum_order_value": min_val,
            "free_delivery_enabled": free_enabled,
            "store_pickup_available": pickup_enabled,
            "matches": all_matches,
            "message": (
                f"{first['locality_name']} (PIN {pin}) is currently outside our active home delivery coverage. "
                "You can still choose Free Store Pickup at Yaranadahalli."
            ),
        }

    # 3. Fallback to legacy DeliveryArea table (for any custom non-Bengaluru serviceable PINs added by Admin)
    area = db.execute(
        select(DeliveryArea).where(DeliveryArea.pin_code == pin, DeliveryArea.is_serviceable == True)
    ).scalar_one_or_none()
    if area:
        sz = db.get(ShippingZone, area.zone_id)
        below_min = bool(min_enabled and order_amount is not None and float(order_amount) < min_val)
        return {
            "valid_format": True,
            "pin_code": area.pin_code,
            "serviceable": True,
            "postal_valid": True,
            "is_bengaluru": area.city.strip().lower() in ("bengaluru", "bangalore"),
            "area_name": area.area_name,
            "locality_name": area.area_name,
            "zone_name": sz.name if sz else area.city,
            "city": area.city,
            "state": "Karnataka",
            "cod_available": area.cod_available,
            "express_available": area.express_available,
            "base_charge": effective_charge,
            "minimum_order_value": min_val,
            "free_delivery_enabled": free_enabled,
            "free_shipping_above": min_val if free_enabled else None,
            "order_eligible_for_home_delivery": not below_min,
            "store_pickup_available": pickup_enabled,
            "estimated_days": f"{sz.estimated_days_min}-{sz.estimated_days_max} days" if sz else "1-3 days",
            "matches": [],
            "message": (
                f"Delivery is available in your area for orders of ₹{int(min_val)} or more. You can also choose store pickup."
                if below_min
                else f"✓ Great! Delivery is available at {area.area_name}, {area.city}. FREE Home Delivery on orders ₹{int(min_val)}+."
            ),
        }

    # 4. Uncovered / unverified PIN code
    return {
        "valid_format": True,
        "pin_code": pin,
        "serviceable": False,
        "postal_valid": False,
        "is_bengaluru": False,
        "base_charge": effective_charge,
        "minimum_order_value": min_val,
        "free_delivery_enabled": free_enabled,
        "store_pickup_available": pickup_enabled,
        "matches": [],
        "message": (
            f"Home delivery is currently not available for PIN {pin}. "
            "We deliver across verified Bengaluru localities, or you can choose Free Store Pickup at Yaranadahalli."
        ),
    }


def validate_full_delivery_address(
    db: Session,
    *,
    city: str,
    pin_code: str,
    zone_id: Optional[int] = None,
    locality_id: Optional[int] = None,
    order_amount: Optional[float] = None,
) -> dict[str, Any]:
    """Authoritative backend address validation shared by /delivery/validate-address and /checkout."""
    pin = (pin_code or "").strip()
    if not is_valid_pin_format(pin):
        return {"valid": False, "error": "Please enter a valid 6-digit PIN code."}

    is_blr = (city or "").strip().lower() in ("bengaluru", "bangalore")
    if is_blr or locality_id is not None:
        if locality_id is None:
            # Check if PIN itself is a serviceable Bengaluru PIN
            res = check_pin_serviceability(db, pin, order_amount=order_amount, zone_id=zone_id)
            if not res["serviceable"]:
                return {"valid": False, "error": res["message"]}
            return {
                "valid": True,
                "zone_id": res.get("zone_id"),
                "zone_name": res.get("zone_name"),
                "locality_id": res.get("locality_id"),
                "locality_name": res.get("locality_name"),
                "pin_code": pin,
                "post_office_name": res.get("post_office_name"),
                "serviceability": res,
            }

        loc = db.get(BengaluruLocality, int(locality_id))
        if not loc or not loc.is_active or not loc.store_delivery_enabled:
            return {"valid": False, "error": "Selected Bengaluru locality is invalid or currently disabled for delivery."}
        if zone_id is not None and int(zone_id) != loc.zone_id:
            return {"valid": False, "error": "Selected locality does not belong to the chosen Bengaluru zone."}

        allowed_pins = get_locality_allowed_pins(db, loc)
        if pin not in allowed_pins:
            return {
                "valid": False,
                "error": f"PIN code '{pin}' does not match {loc.locality_name} (expected {', '.join(sorted(allowed_pins))}).",
            }

        res = check_pin_serviceability(db, pin, order_amount=order_amount, zone_id=loc.zone_id, locality_id=loc.id)
        if not res["serviceable"]:
            return {"valid": False, "error": res["message"]}

        zone = db.get(BengaluruZone, loc.zone_id)
        return {
            "valid": True,
            "zone_id": loc.zone_id,
            "zone_name": zone.zone_name if zone else None,
            "locality_id": loc.id,
            "locality_name": loc.locality_name,
            "pin_code": pin,
            "post_office_name": res.get("post_office_name"),
            "serviceability": res,
        }

    # Non-Bengaluru address: validate via central serviceability check
    res = check_pin_serviceability(db, pin, order_amount=order_amount)
    if not res["serviceable"]:
        return {"valid": False, "error": res["message"]}
    return {"valid": True, "pin_code": pin, "serviceability": res}
