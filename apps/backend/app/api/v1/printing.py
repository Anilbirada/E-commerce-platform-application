from decimal import Decimal
import secrets
from typing import Optional
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.cache import cache_get, cache_invalidate_prefix, cache_set
from app.core.database import get_db
from app.core.deps import get_current_user, require_permissions
from app.core.storage import ALLOWED_PRINT_EXTENSIONS, get_local_file_path, save_uploaded_file
from app.models.auth import User
from app.models.services import (
    PrintingJobStatusHistory,
    PrintingOrder,
    PrintingOrderFile,
    PrintingPriceRule,
    PrintingService,
)

router = APIRouter(prefix="/printing", tags=["Printing & Xerox Services"])


class QuoteCalcRequest(BaseModel):
    color_mode: str = "bw"
    paper_size: str = "A4"
    sided: str = "single"
    paper_type: str = "standard_75gsm"
    page_count: Optional[int] = None
    copies: int = 1
    binding_type: Optional[str] = None
    lamination: bool = False


def _calculate_print_quote_detailed(db: Session, req: QuoteCalcRequest) -> dict:
    if not req.page_count or req.page_count <= 0:
        return {"requires_manual_quote": True, "quoted_amount": None, "breakdown": None}
    rule = db.execute(
        select(PrintingPriceRule).where(
            PrintingPriceRule.color_mode == req.color_mode,
            PrintingPriceRule.paper_size == req.paper_size,
            PrintingPriceRule.sided == req.sided,
            PrintingPriceRule.is_active == True,
        )
    ).scalar_one_or_none()
    if not rule or rule.requires_business_confirmation:
        return {"requires_manual_quote": True, "quoted_amount": None, "breakdown": None}

    total_pages = req.page_count * req.copies
    base_charge = (rule.price_per_page * total_pages).quantize(Decimal("0.01"))
    binding_charge = Decimal("0.00")
    if req.binding_type in ("spiral", "comb"):
        binding_charge = (rule.binding_price * req.copies).quantize(Decimal("0.01"))
    lamination_charge = Decimal("0.00")
    if req.lamination:
        lamination_charge = (rule.lamination_price_per_page * total_pages).quantize(Decimal("0.01"))
    total = (base_charge + binding_charge + lamination_charge).quantize(Decimal("0.01"))
    return {
        "requires_manual_quote": False,
        "quoted_amount": total,
        "breakdown": {
            "printing_type": rule.service_name or f"{req.color_mode.upper()} {req.paper_size} ({req.sided}-sided)",
            "pricing_basis": rule.pricing_basis,
            "unit_price": float(rule.price_per_page),
            "page_count": req.page_count,
            "copies": req.copies,
            "sided": req.sided,
            "paper_size": req.paper_size,
            "base_printing_charge": float(base_charge),
            "binding_charge": float(binding_charge),
            "lamination_charge": float(lamination_charge),
            "total_amount": float(total),
        },
    }


def _calculate_print_quote(db: Session, req: QuoteCalcRequest) -> tuple[bool, Optional[Decimal]]:
    res = _calculate_print_quote_detailed(db, req)
    return res["requires_manual_quote"], res["quoted_amount"]


@router.get("/services")
def list_printing_services(db: Session = Depends(get_db)):
    cached = cache_get("printing:services")
    if cached is not None:
        return cached
    services = db.execute(select(PrintingService).where(PrintingService.is_active == True)).scalars().all()
    rules = db.execute(select(PrintingPriceRule).where(PrintingPriceRule.is_active == True)).scalars().all()
    result = {
        "services": [{"id": s.id, "name": s.name, "slug": s.slug, "description": s.description} for s in services],
        "price_rules": [
            {
                "id": r.id,
                "service_name": r.service_name,
                "color_mode": r.color_mode,
                "paper_size": r.paper_size,
                "sided": r.sided,
                "paper_type": r.paper_type,
                "pricing_basis": r.pricing_basis,
                "requires_business_confirmation": r.requires_business_confirmation,
                "price_per_page": float(r.price_per_page),
                "binding_price": float(r.binding_price),
                "lamination_price_per_page": float(r.lamination_price_per_page),
            }
            for r in rules
        ],
    }
    cache_set("printing:services", result, ttl_seconds=300)
    return result


@router.post("/quote")
def calculate_quote(payload: QuoteCalcRequest, db: Session = Depends(get_db)):
    res = _calculate_print_quote_detailed(db, payload)
    return {
        "requires_manual_quote": res["requires_manual_quote"],
        "quoted_amount": float(res["quoted_amount"]) if res["quoted_amount"] is not None else None,
        "breakdown": res["breakdown"],
        "currency": "INR",
    }


@router.post("/orders", status_code=status.HTTP_201_CREATED)
async def create_printing_order(
    file: UploadFile = File(...),
    color_mode: str = Form("bw"),
    paper_size: str = Form("A4"),
    sided: str = Form("single"),
    paper_type: str = Form("standard_75gsm"),
    copies: int = Form(1),
    page_count: Optional[int] = Form(None),
    binding_type: Optional[str] = Form(None),
    lamination: bool = Form(False),
    fulfilment_type: str = Form("store_pickup"),
    special_instructions: Optional[str] = Form(None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    storage_key, sha256, size_bytes = await save_uploaded_file(
        file, folder="printing", allowed_extensions=ALLOWED_PRINT_EXTENSIONS, is_private=True
    )

    manual, amount = _calculate_print_quote(
        db,
        QuoteCalcRequest(
            color_mode=color_mode,
            paper_size=paper_size,
            sided=sided,
            paper_type=paper_type,
            page_count=page_count,
            copies=copies,
            binding_type=binding_type,
            lamination=lamination,
        ),
    )

    po = PrintingOrder(
        print_order_number=f"PRT-{secrets.token_hex(4).upper()}",
        user_id=user.id,
        color_mode=color_mode,
        paper_size=paper_size,
        sided=sided,
        paper_type=paper_type,
        copies=copies,
        page_count=page_count,
        binding_type=binding_type,
        lamination=lamination,
        special_instructions=special_instructions,
        requires_manual_quote=manual,
        quoted_amount=amount,
        fulfilment_type=fulfilment_type,
        status="submitted" if manual else "quoted",
    )
    db.add(po)
    db.flush()
    po.print_order_number = f"PRT-{po.id:06d}"

    db.add(PrintingOrderFile(
        printing_order_id=po.id,
        original_filename=file.filename or "document",
        storage_key=storage_key,
        file_size_bytes=size_bytes,
        sha256_hash=sha256,
        detected_pages=page_count,
    ))
    db.add(PrintingJobStatusHistory(printing_order_id=po.id, status=po.status, note="Order submitted", actor_user_id=user.id))
    db.commit()
    return {
        "id": po.id,
        "print_order_number": po.print_order_number,
        "requires_manual_quote": po.requires_manual_quote,
        "quoted_amount": float(po.quoted_amount) if po.quoted_amount is not None else None,
        "status": po.status,
    }


@router.get("/orders")
def list_my_printing_orders(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.execute(
        select(PrintingOrder).options(selectinload(PrintingOrder.files)).where(PrintingOrder.user_id == user.id).order_by(PrintingOrder.id.desc())
    ).scalars().all()
    return {
        "orders": [
            {
                "id": o.id,
                "print_order_number": o.print_order_number,
                "color_mode": o.color_mode,
                "paper_size": o.paper_size,
                "copies": o.copies,
                "page_count": o.page_count,
                "requires_manual_quote": o.requires_manual_quote,
                "quoted_amount": float(o.quoted_amount) if o.quoted_amount is not None else None,
                "status": o.status,
                "created_at": o.created_at,
                "files": [{"id": f.id, "filename": f.original_filename, "size_bytes": f.file_size_bytes} for f in o.files],
            }
            for o in rows
        ]
    }


@router.get("/files/{file_id}/download")
def download_printing_file(file_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    f = db.get(PrintingOrderFile, file_id)
    if not f:
        raise HTTPException(status_code=404, detail="File not found.")
    order = db.get(PrintingOrder, f.printing_order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")
    if not user.is_staff and order.user_id != user.id:
        raise HTTPException(status_code=403, detail="Unauthorized access to printing document.")
    path = get_local_file_path(f.storage_key)
    if not path:
        raise HTTPException(status_code=404, detail="Stored file not found.")
    return FileResponse(path, filename=f.original_filename)


class PrintingStaffUpdate(BaseModel):
    status: str
    quoted_amount: Optional[Decimal] = None
    rejection_reason: Optional[str] = None
    note: Optional[str] = None


@router.get("/staff/orders")
def staff_list_printing_orders(
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("printing:manage")),
):
    rows = db.execute(select(PrintingOrder).options(selectinload(PrintingOrder.files)).order_by(PrintingOrder.id.desc())).scalars().all()
    return {
        "orders": [
            {
                "id": o.id,
                "print_order_number": o.print_order_number,
                "user_id": o.user_id,
                "color_mode": o.color_mode,
                "paper_size": o.paper_size,
                "sided": o.sided,
                "copies": o.copies,
                "page_count": o.page_count,
                "quoted_amount": float(o.quoted_amount) if o.quoted_amount is not None else None,
                "status": o.status,
                "files": [{"id": f.id, "filename": f.original_filename} for f in o.files],
            }
            for o in rows
        ]
    }


@router.patch("/staff/orders/{order_id}")
def staff_update_printing_order(
    order_id: int,
    payload: PrintingStaffUpdate,
    db: Session = Depends(get_db),
    staff: User = Depends(require_permissions("printing:manage")),
):
    order = db.get(PrintingOrder, order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Printing order not found.")
    order.status = payload.status
    if payload.quoted_amount is not None:
        order.quoted_amount = payload.quoted_amount
        order.requires_manual_quote = False
    if payload.rejection_reason is not None:
        order.rejection_reason = payload.rejection_reason
    db.add(PrintingJobStatusHistory(printing_order_id=order.id, status=payload.status, note=payload.note, actor_user_id=staff.id))
    db.commit()
    return {"id": order.id, "status": order.status}


class PrintingPriceRuleIn(BaseModel):
    service_name: Optional[str] = None
    color_mode: str
    paper_size: str
    sided: str = "single"
    paper_type: str = "standard_75gsm"
    pricing_basis: str = "per_page"
    requires_business_confirmation: bool = False
    price_per_page: Decimal
    binding_price: Decimal = Decimal("30.00")
    lamination_price_per_page: Decimal = Decimal("60.00")
    is_active: bool = True


class PrintingPriceRulePatch(BaseModel):
    service_name: Optional[str] = None
    pricing_basis: Optional[str] = None
    requires_business_confirmation: Optional[bool] = None
    price_per_page: Optional[Decimal] = None
    binding_price: Optional[Decimal] = None
    lamination_price_per_page: Optional[Decimal] = None
    is_active: Optional[bool] = None


@router.get("/admin/price-rules")
def admin_list_price_rules(
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("printing:manage")),
):
    rules = db.execute(select(PrintingPriceRule).order_by(PrintingPriceRule.id)).scalars().all()
    return {
        "price_rules": [
            {
                "id": r.id,
                "service_name": r.service_name,
                "color_mode": r.color_mode,
                "paper_size": r.paper_size,
                "sided": r.sided,
                "paper_type": r.paper_type,
                "pricing_basis": r.pricing_basis,
                "requires_business_confirmation": r.requires_business_confirmation,
                "price_per_page": float(r.price_per_page),
                "binding_price": float(r.binding_price),
                "lamination_price_per_page": float(r.lamination_price_per_page),
                "is_active": r.is_active,
            }
            for r in rules
        ]
    }


@router.post("/admin/price-rules", status_code=status.HTTP_201_CREATED)
def admin_create_price_rule(
    payload: PrintingPriceRuleIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("printing:manage")),
):
    rule = PrintingPriceRule(**payload.model_dump())
    db.add(rule)
    db.commit()
    db.refresh(rule)
    cache_invalidate_prefix("printing:")
    return {"id": rule.id, "service_name": rule.service_name}


@router.patch("/admin/price-rules/{rule_id}")
def admin_update_price_rule(
    rule_id: int,
    payload: PrintingPriceRulePatch,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("printing:manage")),
):
    rule = db.get(PrintingPriceRule, rule_id)
    if not rule:
        raise HTTPException(status_code=404, detail="Printing price rule not found.")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(rule, k, v)
    db.commit()
    db.refresh(rule)
    cache_invalidate_prefix("printing:")
    return {"id": rule.id, "price_per_page": float(rule.price_per_page), "pricing_basis": rule.pricing_basis}
