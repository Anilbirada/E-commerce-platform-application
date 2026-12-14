from datetime import datetime, timezone
from decimal import Decimal
import secrets
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, require_permissions
from app.models.auth import User
from app.models.b2b_support import BulkQuotationRequest, Quotation, QuotationItem
from app.models.customer import BusinessProfile
from app.models.delivery import DeliveryArea, DeliveryAssignment, DeliveryEvent, PickupRecord, Shipment, ShippingZone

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
    return {
        "valid_format": True,
        "pin_code": area.pin_code,
        "serviceable": True,
        "area_name": area.area_name,
        "city": area.city,
        "cod_available": area.cod_available,
        "express_available": area.express_available,
        "base_charge": float(zone.base_charge) if zone else 40.0,
        "free_shipping_above": float(zone.free_shipping_above) if zone and zone.free_shipping_above else None,
        "estimated_days": f"{zone.estimated_days_min}-{zone.estimated_days_max} days" if zone else "1-3 days",
        "message": "Great! Delivery is available at your location.",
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
