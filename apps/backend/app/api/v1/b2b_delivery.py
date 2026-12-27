import csv
from datetime import datetime, timezone
from decimal import Decimal
import io
import secrets
from typing import List, Optional
from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile, status
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, record_audit_log, require_permissions, require_roles
from app.models.auth import User
from app.models.b2b_support import BulkQuotationRequest, Quotation, QuotationItem
from app.models.customer import BusinessProfile
from app.models.delivery import (
    BengaluruLocality,
    BengaluruZone,
    DeliveryArea,
    DeliveryAssignment,
    DeliveryEvent,
    DeliverySetting,
    PickupRecord,
    Shipment,
    ShippingZone,
)

router = APIRouter(tags=["B2B & Delivery"])


# ---------- B2B ----------

class BusinessRegister(BaseModel):
    company_name: str
    business_type: str = "corporate"
    gstin: Optional[str] = None
    pan: Optional[str] = None
    billing_address: Optional[str] = None
    contact_person: str
    contact_phone: str


@router.post("/b2b/register", status_code=status.HTTP_201_CREATED)
def register_business_account(payload: BusinessRegister, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    existing = db.execute(select(BusinessProfile).where(BusinessProfile.user_id == user.id)).scalar_one_or_none()
    if existing:
        for k, v in payload.model_dump().items():
            setattr(existing, k, v)
        db.commit()
        return {"id": existing.id, "is_approved": existing.is_approved}
    bp = BusinessProfile(user_id=user.id, **payload.model_dump())
    db.add(bp)
    db.commit()
    db.refresh(bp)
    return {"id": bp.id, "is_approved": bp.is_approved}


@router.get("/b2b/profile")
def get_business_profile(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    bp = db.execute(select(BusinessProfile).where(BusinessProfile.user_id == user.id)).scalar_one_or_none()
    if not bp:
        return {"registered": False}
    return {
        "registered": True,
        "id": bp.id,
        "company_name": bp.company_name,
        "business_type": bp.business_type,
        "gstin": bp.gstin,
        "is_approved": bp.is_approved,
    }


class BulkQuoteRequestIn(BaseModel):
    organization_name: str
    contact_name: str
    contact_phone: str
    gstin: Optional[str] = None
    po_reference: Optional[str] = None
    items_requested: list
    notes: Optional[str] = None


@router.post("/b2b/quotations/request", status_code=status.HTTP_201_CREATED)
def request_bulk_quotation(payload: BulkQuoteRequestIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    req = BulkQuotationRequest(
        request_number=f"RFQ-{secrets.token_hex(4).upper()}",
        user_id=user.id,
        **payload.model_dump(),
    )
    db.add(req)
    db.flush()
    req.request_number = f"RFQ-{req.id:06d}"
    db.commit()
    return {"id": req.id, "request_number": req.request_number, "status": req.status}


@router.get("/b2b/quotations")
def list_my_quotations(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    reqs = db.execute(select(BulkQuotationRequest).where(BulkQuotationRequest.user_id == user.id).order_by(BulkQuotationRequest.id.desc())).scalars().all()
    return {
        "requests": [
            {
                "id": r.id,
                "request_number": r.request_number,
                "organization_name": r.organization_name,
                "status": r.status,
                "items_requested": r.items_requested,
                "created_at": r.created_at,
            }
            for r in reqs
        ]
    }


class QuoteItemIn(BaseModel):
    product_id: Optional[int] = None
    description: str
    quantity: int
    unit_price: Decimal


class AdminCreateQuotation(BaseModel):
    items: List[QuoteItemIn]
    tax_rate: Decimal = Decimal("18.00")


@router.post("/b2b/admin/requests/{req_id}/quote", status_code=status.HTTP_201_CREATED)
def admin_issue_quotation(
    req_id: int,
    payload: AdminCreateQuotation,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("orders:manage")),
):
    req = db.get(BulkQuotationRequest, req_id)
    if not req:
        raise HTTPException(status_code=404, detail="Quotation request not found.")
    subtotal = sum(i.unit_price * i.quantity for i in payload.items)
    tax = (subtotal * payload.tax_rate / Decimal("100.00")).quantize(Decimal("0.01"))
    total = subtotal + tax
    q = Quotation(
        request_id=req.id,
        quotation_number=f"QTN-{secrets.token_hex(4).upper()}",
        subtotal=subtotal,
        tax_amount=tax,
        total_amount=total,
        created_by_id=admin.id,
    )
    db.add(q)
    db.flush()
    q.quotation_number = f"QTN-{q.id:06d}"
    for item in payload.items:
        db.add(QuotationItem(
            quotation_id=q.id,
            product_id=item.product_id,
            description=item.description,
            quantity=item.quantity,
            unit_price=item.unit_price,
            line_total=item.unit_price * item.quantity,
        ))
    req.status = "quoted"
    db.commit()
    return {"id": q.id, "quotation_number": q.quotation_number, "total_amount": float(total)}


# ---------- Delivery & PIN Code Check ----------

import re


@router.get("/delivery/check/{pin_code}")
def check_pincode_serviceability(pin_code: str, db: Session = Depends(get_db)):
    pin = pin_code.strip()
    if not re.fullmatch(r"[1-9][0-9]{5}", pin):
        raise HTTPException(status_code=400, detail="Please enter a valid 6-digit PIN code.")
    area = db.execute(select(DeliveryArea).where(DeliveryArea.pin_code == pin, DeliveryArea.is_serviceable == True)).scalar_one_or_none()
    if not area:
        return {
            "valid_format": True,
            "pin_code": pin,
            "serviceable": False,
            "store_pickup_available": True,
            "message": "Unable to deliver the product to this location. Please change the PIN code.",
        }
    zone = db.get(ShippingZone, area.zone_id)
    ds = db.execute(select(DeliverySetting)).scalar_one_or_none()
    min_order_val = float(ds.minimum_order_value) if ds else 500.0
    free_enabled = ds.free_delivery_enabled if ds else True
    configured_charge = float(ds.delivery_charge) if ds else 0.0
    effective_charge = 0.0 if free_enabled else configured_charge
    return {
        "valid_format": True,
        "pin_code": area.pin_code,
        "serviceable": True,
        "area_name": area.area_name,
        "city": area.city,
        "cod_available": area.cod_available,
        "express_available": area.express_available,
        "base_charge": effective_charge,
        "minimum_order_value": min_order_val,
        "free_delivery_enabled": free_enabled,
        "free_shipping_above": min_order_val if free_enabled else None,
        "estimated_days": f"{zone.estimated_days_min}-{zone.estimated_days_max} days" if zone else "1-2 days",
        "message": (
            f"FREE Home Delivery on orders ₹{int(min_order_val)}+ (or Free Store Pickup at Yaranadahalli)."
            if free_enabled
            else f"Delivery available (₹{effective_charge:.0f} delivery charge)."
        ),
    }


class DeliveryAreaCreate(BaseModel):
    pin_code: str
    area_name: str
    city: str
    cod_available: bool = True
    express_available: bool = False


@router.post("/delivery/areas", status_code=status.HTTP_201_CREATED)
def add_delivery_area(
    payload: DeliveryAreaCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("delivery:manage")),
):
    zone = db.execute(select(ShippingZone).where(ShippingZone.is_active == True)).scalar_one_or_none()
    if not zone:
        zone = ShippingZone(name="Default Zone")
        db.add(zone)
        db.flush()
    area = DeliveryArea(zone_id=zone.id, **payload.model_dump())
    db.add(area)
    db.commit()
    return {"id": area.id, "pin_code": area.pin_code}


@router.get("/delivery/staff/assignments")
def list_driver_assignments(
    user: User = Depends(require_permissions("delivery:execute")),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        select(DeliveryAssignment, Shipment)
        .join(Shipment, DeliveryAssignment.shipment_id == Shipment.id)
        .where(DeliveryAssignment.delivery_staff_id == user.id)
    ).all()
    return {
        "assignments": [
            {
                "assignment_id": a.id,
                "shipment_id": s.id,
                "order_id": s.order_id,
                "status": a.status,
                "tracking_number": s.tracking_number,
            }
            for a, s in rows
        ]
    }


# ---------- Delivery Policy Settings (₹500 Minimum Home Delivery) ----------

def get_or_create_delivery_setting(db: Session) -> DeliverySetting:
    ds = db.execute(select(DeliverySetting)).scalar_one_or_none()
    if not ds:
        ds = DeliverySetting(
            minimum_order_value=Decimal("500.00"),
            delivery_charge=Decimal("0.00"),
            free_delivery_enabled=True,
            home_delivery_minimum_enabled=True,
            store_pickup_enabled=True,
        )
        db.add(ds)
        db.commit()
        db.refresh(ds)
    return ds


class DeliverySettingUpdate(BaseModel):
    minimum_order_value: Optional[Decimal] = None
    delivery_charge: Optional[Decimal] = None
    free_delivery_enabled: Optional[bool] = None
    home_delivery_minimum_enabled: Optional[bool] = None
    store_pickup_enabled: Optional[bool] = None


@router.get("/delivery/settings")
def get_delivery_settings(db: Session = Depends(get_db)):
    ds = get_or_create_delivery_setting(db)
    return {
        "minimum_order_value": float(ds.minimum_order_value),
        "delivery_charge": float(ds.delivery_charge),
        "free_delivery_enabled": ds.free_delivery_enabled,
        "home_delivery_minimum_enabled": ds.home_delivery_minimum_enabled,
        "store_pickup_enabled": ds.store_pickup_enabled,
        "updated_at": ds.updated_at,
    }


@router.patch("/delivery/settings")
def update_delivery_settings(
    payload: DeliverySettingUpdate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("super_admin")),
):
    ds = get_or_create_delivery_setting(db)
    updates = payload.model_dump(exclude_unset=True)
    if "minimum_order_value" in updates and updates["minimum_order_value"] is not None and updates["minimum_order_value"] < 0:
        raise HTTPException(status_code=400, detail="Minimum order value cannot be negative.")
    if "delivery_charge" in updates and updates["delivery_charge"] is not None and updates["delivery_charge"] < 0:
        raise HTTPException(status_code=400, detail="Delivery charge cannot be negative.")
    for k, v in updates.items():
        setattr(ds, k, v)
    ds.updated_by_id = admin.id
    record_audit_log(
        db,
        admin.id,
        "delivery_settings.update",
        "delivery_settings",
        str(ds.id),
        {k: (float(v) if isinstance(v, Decimal) else v) for k, v in updates.items()},
        request,
    )
    db.commit()
    db.refresh(ds)
    return {
        "minimum_order_value": float(ds.minimum_order_value),
        "delivery_charge": float(ds.delivery_charge),
        "free_delivery_enabled": ds.free_delivery_enabled,
        "home_delivery_minimum_enabled": ds.home_delivery_minimum_enabled,
        "store_pickup_enabled": ds.store_pickup_enabled,
        "updated_at": ds.updated_at,
    }


# ---------- Bengaluru 5 Zones & 110 Verified Localities ----------

def _allowed_pins(loc: BengaluruLocality) -> set[str]:
    pins = {loc.pincode.strip()}
    if loc.additional_pincodes:
        for p in loc.additional_pincodes.split(","):
            if p.strip():
                pins.add(p.strip())
    return pins


@router.get("/delivery/bengaluru/zones")
def list_bengaluru_zones(include_inactive: bool = False, db: Session = Depends(get_db)):
    stmt = select(BengaluruZone).order_by(BengaluruZone.display_order, BengaluruZone.id)
    if not include_inactive:
        stmt = stmt.where(BengaluruZone.is_active == True)
    zones = db.execute(stmt).scalars().all()
    counts = dict(
        db.execute(
            select(BengaluruLocality.zone_id, func.count(BengaluruLocality.id))
            .where(BengaluruLocality.is_active == True)
            .group_by(BengaluruLocality.zone_id)
        ).all()
    )
    return {
        "zones": [
            {
                "id": z.id,
                "zone_name": z.zone_name,
                "zone_code": z.zone_code,
                "display_order": z.display_order,
                "is_active": z.is_active,
                "locality_count": int(counts.get(z.id, 0)),
            }
            for z in zones
        ]
    }


@router.get("/delivery/bengaluru/localities")
def list_bengaluru_localities(
    zone_id: Optional[int] = None,
    q: Optional[str] = None,
    include_inactive: bool = False,
    db: Session = Depends(get_db),
):
    stmt = select(BengaluruLocality).order_by(BengaluruLocality.locality_name)
    if not include_inactive:
        stmt = stmt.where(BengaluruLocality.is_active == True)
    if zone_id is not None:
        stmt = stmt.where(BengaluruLocality.zone_id == zone_id)
    if q and q.strip():
        term = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                BengaluruLocality.locality_name.ilike(term),
                BengaluruLocality.pincode.ilike(term),
                BengaluruLocality.locality_code.ilike(term),
            )
        )
    locs = db.execute(stmt).scalars().all()
    zones_by_id = {z.id: z for z in db.execute(select(BengaluruZone)).scalars().all()}
    return {
        "total": len(locs),
        "localities": [
            {
                "id": l.id,
                "zone_id": l.zone_id,
                "zone_name": zones_by_id[l.zone_id].zone_name if l.zone_id in zones_by_id else None,
                "locality_name": l.locality_name,
                "locality_code": l.locality_code,
                "pincode": l.pincode,
                "additional_pincodes": [p.strip() for p in (l.additional_pincodes or "").split(",") if p.strip()],
                "verification_status": l.verification_status,
                "data_source": l.data_source,
                "is_active": l.is_active,
            }
            for l in locs
        ],
    }


@router.get("/delivery/bengaluru/localities/{locality_id}")
def get_bengaluru_locality(locality_id: int, db: Session = Depends(get_db)):
    loc = db.get(BengaluruLocality, locality_id)
    if not loc:
        raise HTTPException(status_code=404, detail="Locality not found.")
    zone = db.get(BengaluruZone, loc.zone_id)
    return {
        "id": loc.id,
        "zone_id": loc.zone_id,
        "zone_name": zone.zone_name if zone else None,
        "locality_name": loc.locality_name,
        "locality_code": loc.locality_code,
        "pincode": loc.pincode,
        "additional_pincodes": [p.strip() for p in (loc.additional_pincodes or "").split(",") if p.strip()],
        "verification_status": loc.verification_status,
        "data_source": loc.data_source,
        "is_active": loc.is_active,
    }


class BengaluruValidateIn(BaseModel):
    zone_id: int
    locality_id: int
    pincode: str


@router.post("/delivery/bengaluru/validate")
def validate_bengaluru_location(payload: BengaluruValidateIn, db: Session = Depends(get_db)):
    loc = db.get(BengaluruLocality, payload.locality_id)
    if not loc or not loc.is_active:
        raise HTTPException(status_code=400, detail="Selected Bengaluru locality is invalid or inactive.")
    if loc.zone_id != payload.zone_id:
        raise HTTPException(status_code=400, detail="Selected locality does not belong to the chosen Bengaluru zone.")
    pin = payload.pincode.strip()
    if pin not in _allowed_pins(loc):
        raise HTTPException(
            status_code=400,
            detail=f"PIN code '{pin}' does not match {loc.locality_name} (expected {', '.join(sorted(_allowed_pins(loc)))}).",
        )
    zone = db.get(BengaluruZone, loc.zone_id)
    return {"valid": True, "zone_name": zone.zone_name if zone else None, "locality_name": loc.locality_name, "pincode": pin}


class LocalityCreateIn(BaseModel):
    zone_id: int
    locality_name: str
    pincode: str
    additional_pincodes: Optional[str] = None
    data_source: str = "Admin Verified"


class LocalityUpdateIn(BaseModel):
    zone_id: Optional[int] = None
    locality_name: Optional[str] = None
    pincode: Optional[str] = None
    additional_pincodes: Optional[str] = None
    is_active: Optional[bool] = None
    verification_status: Optional[str] = None


@router.post("/delivery/admin/localities", status_code=status.HTTP_201_CREATED)
def admin_create_locality(
    payload: LocalityCreateIn,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("delivery:manage")),
):
    zone = db.get(BengaluruZone, payload.zone_id)
    if not zone:
        raise HTTPException(status_code=404, detail="Bengaluru zone not found.")
    if not re.fullmatch(r"[1-9]\d{5}", payload.pincode.strip()):
        raise HTTPException(status_code=400, detail="Please enter a valid 6-digit PIN code.")
    code = f"{zone.zone_code}_{re.sub(r'[^A-Z0-9]+', '_', payload.locality_name.strip().upper()).strip('_')}"[:64]
    if db.execute(select(BengaluruLocality).where(BengaluruLocality.locality_code == code)).scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Locality already exists in this zone.")
    loc = BengaluruLocality(
        zone_id=zone.id,
        locality_name=payload.locality_name.strip(),
        locality_code=code,
        pincode=payload.pincode.strip(),
        additional_pincodes=payload.additional_pincodes,
        data_source=payload.data_source,
        verification_status="verified",
        is_active=True,
    )
    db.add(loc)
    db.flush()
    record_audit_log(db, admin.id, "locality.create", "bengaluru_locality", str(loc.id), {"name": loc.locality_name, "pincode": loc.pincode}, request)
    db.commit()
    db.refresh(loc)
    return {"id": loc.id, "locality_code": loc.locality_code, "locality_name": loc.locality_name, "pincode": loc.pincode}


@router.patch("/delivery/admin/localities/{locality_id}")
def admin_update_locality(
    locality_id: int,
    payload: LocalityUpdateIn,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("delivery:manage")),
):
    loc = db.get(BengaluruLocality, locality_id)
    if not loc:
        raise HTTPException(status_code=404, detail="Locality not found.")
    updates = payload.model_dump(exclude_unset=True)
    if "zone_id" in updates and updates["zone_id"] is not None:
        if not db.get(BengaluruZone, updates["zone_id"]):
            raise HTTPException(status_code=404, detail="Target zone not found.")
    if "pincode" in updates and updates["pincode"] is not None:
        if not re.fullmatch(r"[1-9]\d{5}", updates["pincode"].strip()):
            raise HTTPException(status_code=400, detail="Please enter a valid 6-digit PIN code.")
        updates["pincode"] = updates["pincode"].strip()
    for k, v in updates.items():
        setattr(loc, k, v)
    record_audit_log(db, admin.id, "locality.update", "bengaluru_locality", str(loc.id), updates, request)
    db.commit()
    return {"id": loc.id, "locality_name": loc.locality_name, "zone_id": loc.zone_id, "pincode": loc.pincode, "is_active": loc.is_active}


@router.get("/delivery/admin/localities/export-csv")
def admin_export_localities_csv(
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("delivery:manage")),
):
    zones = {z.id: z for z in db.execute(select(BengaluruZone)).scalars().all()}
    locs = db.execute(select(BengaluruLocality).order_by(BengaluruLocality.zone_id, BengaluruLocality.locality_name)).scalars().all()
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["locality_code", "zone_code", "zone_name", "locality_name", "pincode", "additional_pincodes", "is_active", "verification_status", "data_source"])
    for l in locs:
        z = zones.get(l.zone_id)
        w.writerow([l.locality_code, z.zone_code if z else "", z.zone_name if z else "", l.locality_name, l.pincode, l.additional_pincodes or "", l.is_active, l.verification_status, l.data_source])
    return PlainTextResponse(buf.getvalue(), media_type="text/csv")


@router.post("/delivery/admin/localities/import-csv")
async def admin_import_localities_csv(
    request: Request,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("delivery:manage")),
):
    raw = (await file.read()).decode("utf-8", errors="ignore")
    reader = csv.DictReader(io.StringIO(raw))
    zones_by_code = {z.zone_code.upper(): z for z in db.execute(select(BengaluruZone)).scalars().all()}
    zones_by_name = {z.zone_name.lower(): z for z in zones_by_code.values()}
    created = 0
    updated = 0
    for row in reader:
        lname = (row.get("locality_name") or "").strip()
        pin = (row.get("pincode") or "").strip()
        zkey = (row.get("zone_code") or "").strip().upper()
        zname = (row.get("zone_name") or "").strip().lower()
        zone = zones_by_code.get(zkey) or zones_by_name.get(zname)
        if not lname or not re.fullmatch(r"[1-9]\d{5}", pin) or not zone:
            continue
        code = (row.get("locality_code") or f"{zone.zone_code}_{re.sub(r'[^A-Z0-9]+', '_', lname.upper()).strip('_')}").strip()[:64]
        existing = db.execute(select(BengaluruLocality).where(BengaluruLocality.locality_code == code)).scalar_one_or_none()
        if existing:
            existing.zone_id = zone.id
            existing.locality_name = lname
            existing.pincode = pin
            existing.additional_pincodes = (row.get("additional_pincodes") or "").strip() or None
            updated += 1
        else:
            db.add(BengaluruLocality(
                zone_id=zone.id,
                locality_name=lname,
                locality_code=code,
                pincode=pin,
                additional_pincodes=(row.get("additional_pincodes") or "").strip() or None,
                verification_status="verified",
                data_source=(row.get("data_source") or "CSV Import").strip(),
                is_active=True,
            ))
            created += 1
    record_audit_log(db, admin.id, "locality.import_csv", "bengaluru_locality", "bulk", {"created": created, "updated": updated}, request)
    db.commit()
    return {"created": created, "updated": updated}
