import csv
from datetime import datetime, timedelta, timezone
from decimal import Decimal
import io
from pathlib import Path
import secrets
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile, status
from fastapi.responses import Response, StreamingResponse
from pydantic import BaseModel, Field
try:
    import pymupdf
except ImportError:  # pragma: no cover
    pymupdf = None  # type: ignore[assignment]
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.cache import cache_invalidate_prefix
from app.core.config import get_settings
from app.core.database import get_db
from app.core.deps import record_audit_log, require_permissions, require_roles
from app.models.auth import AuditLog, User
from app.models.b2b_support import BulkQuotationRequest, SupportTicket
from app.models.catalogue import (
    Brand,
    Category,
    Product,
    ProductPriceHistory,
    ProductReview,
    ProductVariant,
)
from app.models.commerce import (
    Coupon,
    Invoice,
    Order,
    OrderItem,
    OrderItemStatusHistory,
    OrderStatusHistory,
    Payment,
    Refund,
)
from app.models.inventory import (
    GoodsReceipt,
    Inventory,
    PurchaseOrder,
    PurchaseOrderItem,
    StockLocation,
    StockMovement,
    Supplier,
)
from app.models.services import CustomizationProject, PrintingOrder
from app.models.settings import BusinessSetting

router = APIRouter(prefix="/admin", tags=["Enterprise Admin Platform"])
settings = get_settings()

VALID_ITEM_STATUSES = {
    "pending",
    "confirmed",
    "processing",
    "packed",
    "shipped",
    "out_for_delivery",
    "delivered",
    "cancelled",
    "return_requested",
    "returned",
    "refund_pending",
    "refunded",
}


def _slugify(text: str) -> str:
    import re
    return re.sub(r"[^a-zA-Z0-9]+", "-", text.strip().lower()).strip("-") or "item"


def _resolve_date_range(period: str, start_date: Optional[str], end_date: Optional[str]):
    now = datetime.now(timezone.utc)
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    if period == "today":
        return today_start, now
    if period == "yesterday":
        return today_start - timedelta(days=1), today_start
    if period == "7d":
        return today_start - timedelta(days=7), now
    if period == "30d":
        return today_start - timedelta(days=30), now
    if period == "this_month":
        return today_start.replace(day=1), now
    if period == "prev_month":
        first_this = today_start.replace(day=1)
        last_prev = first_this - timedelta(seconds=1)
        return last_prev.replace(day=1, hour=0, minute=0, second=0, microsecond=0), first_this
    if period == "this_year":
        return today_start.replace(month=1, day=1), now
    if period == "custom" and start_date:
        try:
            s = datetime.fromisoformat(start_date).replace(tzinfo=timezone.utc)
            e = datetime.fromisoformat(end_date).replace(tzinfo=timezone.utc) if end_date else now
            return s, e
        except ValueError:
            pass
    return None, now


# ---------- 1. Executive Analytics, Activity Feed & Critical Alerts ----------

@router.get("/analytics")
def get_executive_analytics(
    period: str = Query("30d"),
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("dashboard:view")),
):
    range_start, range_end = _resolve_date_range(period, start_date, end_date)
    order_stmt = select(Order).options(selectinload(Order.items))
    if range_start:
        order_stmt = order_stmt.where(Order.created_at >= range_start, Order.created_at <= range_end)
    orders = db.execute(order_stmt).scalars().all()

    non_cancelled = [o for o in orders if o.order_status != "cancelled"]
    paid_orders = [o for o in non_cancelled if o.payment_status == "paid"]

    gross_sales = sum(float(o.total_amount) for o in non_cancelled)
    net_sales = sum(float(o.total_amount) for o in paid_orders)
    total_discounts = sum(float(o.discount_amount) for o in non_cancelled)
    total_tax = sum(float(o.tax_amount) for o in non_cancelled)

    refund_stmt = select(func.coalesce(func.sum(Refund.amount), 0)).where(Refund.status == "processed")
    if range_start:
        refund_stmt = refund_stmt.where(Refund.created_at >= range_start, Refund.created_at <= range_end)
    total_refunds = float(db.execute(refund_stmt).scalar() or 0)

    retail_rev = sum(float(o.total_amount) for o in paid_orders if o.order_type == "b2c")
    wholesale_rev = sum(float(o.total_amount) for o in paid_orders if o.order_type == "b2b")

    print_stmt = select(func.coalesce(func.sum(PrintingOrder.quoted_amount), 0)).where(PrintingOrder.payment_status == "paid")
    if range_start:
        print_stmt = print_stmt.where(PrintingOrder.created_at >= range_start, PrintingOrder.created_at <= range_end)
    printing_rev = float(db.execute(print_stmt).scalar() or 0)

    cust_stmt = select(func.coalesce(func.sum(CustomizationProject.quoted_price), 0)).where(CustomizationProject.status == "completed")
    if range_start:
        cust_stmt = cust_stmt.where(CustomizationProject.created_at >= range_start, CustomizationProject.created_at <= range_end)
    custom_rev = float(db.execute(cust_stmt).scalar() or 0)

    status_dist = {
        "pending": 0,
        "confirmed": 0,
        "processing": 0,
        "packed": 0,
        "shipped": 0,
        "out_for_delivery": 0,
        "delivered": 0,
        "cancelled": 0,
        "returned": 0,
    }
    for o in orders:
        if o.order_status in status_dist:
            status_dist[o.order_status] += 1

    # Top products from actual OrderItem records
    prod_sales: Dict[str, Dict[str, Any]] = {}
    for o in non_cancelled:
        for it in o.items:
            key = it.sku
            if key not in prod_sales:
                prod_sales[key] = {"sku": it.sku, "name": it.product_name, "qty": 0, "revenue": 0.0}
            prod_sales[key]["qty"] += it.quantity
            prod_sales[key]["revenue"] += float(it.line_total)
    top_products = sorted(prod_sales.values(), key=lambda x: x["revenue"], reverse=True)[:10]

    # Critical alerts from real DB
    low_stock_rows = db.execute(
        select(Inventory).where((Inventory.quantity_on_hand - Inventory.quantity_reserved) <= Inventory.reorder_level, Inventory.quantity_on_hand > 0)
    ).scalars().all()
    out_of_stock_rows = db.execute(select(Inventory).where(Inventory.quantity_on_hand <= 0)).scalars().all()
    pending_upi = db.execute(select(func.count(Payment.id)).where(Payment.provider == "upi_qr", Payment.status == "pending_verification")).scalar() or 0
    failed_payments = db.execute(select(func.count(Payment.id)).where(Payment.status == "failed")).scalar() or 0
    pending_refunds = db.execute(select(func.count(Refund.id)).where(Refund.status == "requested")).scalar() or 0
    pending_print_jobs = db.execute(select(func.count(PrintingOrder.id)).where(PrintingOrder.status.in_(["uploaded", "pending_approval"]))).scalar() or 0
    pending_orders_cnt = db.execute(select(func.count(Order.id)).where(Order.order_status == "pending")).scalar() or 0

    alerts = [
        {"type": "critical", "title": "Out-of-Stock Variants", "count": len(out_of_stock_rows), "tab": "inventory"},
        {"type": "warning", "title": "Low-Stock Variants", "count": len(low_stock_rows), "tab": "inventory"},
        {"type": "warning", "title": "Pending Order Confirmations", "count": pending_orders_cnt, "tab": "orders"},
        {"type": "warning", "title": "Pending UPI Verifications", "count": pending_upi, "tab": "payments"},
        {"type": "critical", "title": "Failed Payments", "count": failed_payments, "tab": "payments"},
        {"type": "info", "title": "Refund Requests Pending", "count": pending_refunds, "tab": "refunds"},
        {"type": "info", "title": "Printing Jobs Waiting Approval", "count": pending_print_jobs, "tab": "printing"},
    ]

    recent_logs = db.execute(select(AuditLog).order_by(AuditLog.id.desc()).limit(15)).scalars().all()
    activity_feed = [
        {
            "id": l.id,
            "action": l.action,
            "resource_type": l.resource_type,
            "resource_id": l.resource_id,
            "details": l.details,
            "created_at": l.created_at,
        }
        for l in recent_logs
    ]

    aov = round(gross_sales / len(non_cancelled), 2) if non_cancelled else 0.0

    return {
        "period": period,
        "summary": {
            "gross_sales": round(gross_sales, 2),
            "net_sales": round(net_sales, 2),
            "discounts": round(total_discounts, 2),
            "tax": round(total_tax, 2),
            "refunds": round(total_refunds, 2),
            "order_count": len(orders),
            "average_order_value": aov,
            "retail_revenue": round(retail_rev, 2),
            "wholesale_revenue": round(wholesale_rev, 2),
            "printing_revenue": round(printing_rev, 2),
            "customized_gift_revenue": round(custom_rev, 2),
        },
        "order_distribution": status_dist,
        "top_products": top_products,
        "alerts": alerts,
        "activity_feed": activity_feed,
    }


@router.get("/reports/export")
def export_admin_report(
    report: str = Query("sales"),
    fmt: str = Query("csv"),
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("dashboard:view")),
):
    rows: List[Dict[str, Any]] = []
    if report == "inventory":
        invs = db.execute(select(Inventory)).scalars().all()
        for inv in invs:
            prod = db.get(Product, inv.product_id)
            rows.append({
                "sku": prod.sku if prod else "",
                "product_name": prod.name if prod else "",
                "on_hand": inv.quantity_on_hand,
                "reserved": inv.quantity_reserved,
                "available": inv.quantity_on_hand - inv.quantity_reserved,
                "reorder_level": inv.reorder_level,
            })
    else:
        orders = db.execute(select(Order).order_by(Order.id.desc())).scalars().all()
        for o in orders:
            rows.append({
                "order_number": o.order_number,
                "order_type": o.order_type,
                "order_status": o.order_status,
                "payment_status": o.payment_status,
                "payment_method": o.payment_method,
                "subtotal": float(o.subtotal),
                "discount": float(o.discount_amount),
                "tax": float(o.tax_amount),
                "total": float(o.total_amount),
                "created_at": str(o.created_at),
            })

    buf = io.StringIO()
    if rows:
        writer = csv.DictWriter(buf, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename=adhya_{report}_report.csv"},
    )


# ---------- 2. Order Item-Level Status & Partial Fulfilment ----------

class OrderItemStatusUpdate(BaseModel):
    item_status: str
    processed_qty: Optional[int] = None
    packed_qty: Optional[int] = None
    shipped_qty: Optional[int] = None
    delivered_qty: Optional[int] = None
    cancelled_qty: Optional[int] = None
    returned_qty: Optional[int] = None
    cancellation_reason: Optional[str] = None
    note: Optional[str] = None


def _sync_parent_order_status(order: Order) -> str:
    items = order.items
    if not items:
        return order.order_status
    statuses = {it.item_status for it in items}
    if all(it.cancelled_qty >= it.quantity or it.item_status == "cancelled" for it in items):
        return "cancelled"
    if all(it.delivered_qty + it.cancelled_qty >= it.quantity and it.delivered_qty > 0 for it in items):
        return "delivered"
    if any(it.shipped_qty > 0 or it.item_status in ("shipped", "out_for_delivery") for it in items):
        return "shipped"
    if any(it.packed_qty > 0 or it.item_status == "packed" for it in items):
        return "packed"
    if any(it.processed_qty > 0 or it.item_status in ("processing", "confirmed") for it in items):
        return "processing"
    if "returned" in statuses:
        return "returned"
    return order.order_status


@router.patch("/orders/{order_id}/items/{item_id}/status")
def update_order_item_status(
    order_id: int,
    item_id: int,
    payload: OrderItemStatusUpdate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("orders:manage")),
):
    new_status = payload.item_status.strip().lower()
    if new_status not in VALID_ITEM_STATUSES:
        raise HTTPException(status_code=400, detail=f"Invalid item_status '{new_status}'.")

    order = db.execute(select(Order).options(selectinload(Order.items)).where(Order.id == order_id)).scalar_one_or_none()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")

    item = next((i for i in order.items if i.id == item_id), None)
    if not item:
        raise HTTPException(status_code=404, detail="Order item not found.")

    ordered = item.quantity
    for qty_field in ("processed_qty", "packed_qty", "shipped_qty", "delivered_qty", "cancelled_qty", "returned_qty"):
        val = getattr(payload, qty_field)
        if val is not None:
            if val < 0 or val > ordered:
                raise HTTPException(status_code=400, detail=f"{qty_field} ({val}) cannot exceed ordered quantity ({ordered}).")
            setattr(item, qty_field, val)

    if (item.delivered_qty + item.cancelled_qty) > ordered:
        raise HTTPException(status_code=400, detail="Delivered + cancelled quantity cannot exceed ordered quantity.")

    item.item_status = new_status
    if payload.cancellation_reason:
        item.cancellation_reason = payload.cancellation_reason

    db.add(OrderItemStatusHistory(
        order_item_id=item.id,
        order_id=order.id,
        status=new_status,
        quantity_affected=payload.delivered_qty or payload.shipped_qty or payload.packed_qty or payload.cancelled_qty or ordered,
        note=payload.note or f"Item {item.sku} marked {new_status}",
        actor_user_id=admin.id,
    ))

    derived_order_status = _sync_parent_order_status(order)
    if derived_order_status != order.order_status:
        order.order_status = derived_order_status
        db.add(OrderStatusHistory(
            order_id=order.id,
            status=derived_order_status,
            note=f"Updated from item {item.sku} -> {new_status}",
            actor_user_id=admin.id,
        ))

    record_audit_log(db, admin.id, "order_item.status_update", "order_item", str(item.id), payload.model_dump(), request)
    db.commit()
    return {
        "order_id": order.id,
        "order_status": order.order_status,
        "item_id": item.id,
        "item_status": item.item_status,
        "delivered_qty": item.delivered_qty,
        "cancelled_qty": item.cancelled_qty,
    }


# ---------- 3. Immutable Invoice Generation, PDF Streaming & Credit Notes ----------

def _render_invoice_pdf(inv: Invoice, order: Order, biz: Optional[BusinessSetting]) -> bytes:
    doc = pymupdf.open()
    page = doc.new_page(width=595, height=842)
    y = 45

    biz_name = biz.legal_business_name if biz else "ADHYA FANCY GENERAL STORE"
    biz_addr = biz.physical_address if biz else "#108, Pillappa Building, Near Saphalamma Kattemaraya Temple, Yaranadahalli, Karnataka - 560105"
    biz_phone = biz.contact_number if biz else "7676997703, 6361076303"
    biz_email = biz.business_email if biz else "Adhyafancygeneralstore@gmail.com"

    page.insert_text((40, y), biz_name, fontsize=16, fontname="helv")
    y += 18
    page.insert_text((40, y), biz_addr[:90], fontsize=9)
    y += 13
    page.insert_text((40, y), f"Phone: {biz_phone} | Email: {biz_email}", fontsize=9)
    if inv.seller_gstin:
        y += 13
        page.insert_text((40, y), f"Seller GSTIN: {inv.seller_gstin}", fontsize=9)

    y += 22
    page.draw_line((40, y), (555, y))
    y += 18
    page.insert_text((40, y), f"TAX INVOICE: {inv.invoice_number}", fontsize=13)
    page.insert_text((360, y), f"Date: {inv.issued_at.strftime('%d-%m-%Y') if inv.issued_at else ''}", fontsize=10)
    y += 16
    page.insert_text((40, y), f"Order ID: {order.order_number} ({order.order_type.upper()})", fontsize=10)
    page.insert_text((360, y), f"Payment: {order.payment_method.upper()} ({order.payment_status})", fontsize=10)
    y += 20

    addr = order.shipping_address_snapshot or {}
    cust_name = addr.get("full_name") or order.guest_email or "Customer"
    cust_phone = addr.get("phone") or order.guest_phone or ""
    page.insert_text((40, y), f"Bill / Ship To: {cust_name} ({cust_phone})", fontsize=10)
    if inv.buyer_gstin:
        y += 14
        page.insert_text((40, y), f"Buyer GSTIN: {inv.buyer_gstin}", fontsize=9)

    y += 22
    page.draw_line((40, y), (555, y))
    y += 14
    page.insert_text((40, y), "Item", fontsize=9)
    page.insert_text((270, y), "SKU", fontsize=9)
    page.insert_text((360, y), "Qty", fontsize=9)
    page.insert_text((410, y), "Rate", fontsize=9)
    page.insert_text((490, y), "Total", fontsize=9)
    y += 8
    page.draw_line((40, y), (555, y))
    y += 14

    for it in order.items:
        page.insert_text((40, y), it.product_name[:38], fontsize=9)
        page.insert_text((270, y), it.sku[:16], fontsize=9)
        page.insert_text((360, y), str(it.quantity), fontsize=9)
        page.insert_text((410, y), f"INR {float(it.unit_price):.2f}", fontsize=9)
        page.insert_text((490, y), f"INR {float(it.line_total):.2f}", fontsize=9)
        y += 16
        if y > 720:
            page = doc.new_page(width=595, height=842)
            y = 50

    y += 10
    page.draw_line((40, y), (555, y))
    y += 18
    page.insert_text((360, y), f"Taxable: INR {float(inv.taxable_amount):.2f}", fontsize=10)
    y += 14
    page.insert_text((360, y), f"CGST: INR {float(inv.cgst_amount):.2f} | SGST: INR {float(inv.sgst_amount):.2f}", fontsize=10)
    y += 14
    page.insert_text((360, y), f"Delivery: INR {float(order.delivery_charge):.2f}", fontsize=10)
    y += 16
    page.insert_text((360, y), f"GRAND TOTAL: INR {float(inv.total_amount):.2f}", fontsize=12)

    y += 35
    page.insert_text((40, y), "Authorized Signatory - Adhya Fancy General Store. Thank you for your business!", fontsize=9)
    return doc.tobytes()


@router.get("/invoices")
def list_invoices(
    q: Optional[str] = None,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("orders:manage")),
):
    stmt = select(Invoice).order_by(Invoice.id.desc())
    if q:
        term = f"%{q.strip()}%"
        stmt = stmt.where(Invoice.invoice_number.ilike(term))
    invs = db.execute(stmt).scalars().all()
    return {
        "invoices": [
            {
                "id": inv.id,
                "order_id": inv.order_id,
                "invoice_number": inv.invoice_number,
                "invoice_type": inv.invoice_type,
                "status": inv.status,
                "taxable_amount": float(inv.taxable_amount),
                "cgst_amount": float(inv.cgst_amount),
                "sgst_amount": float(inv.sgst_amount),
                "total_amount": float(inv.total_amount),
                "credit_note_number": inv.credit_note_number,
                "issued_at": inv.issued_at,
            }
            for inv in invs
        ]
    }


@router.post("/invoices/generate/{order_id}", status_code=status.HTTP_201_CREATED)
def generate_order_invoice(
    order_id: int,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("orders:manage")),
):
    order = db.execute(select(Order).options(selectinload(Order.items)).where(Order.id == order_id)).scalar_one_or_none()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")
    existing = db.execute(select(Invoice).where(Invoice.order_id == order.id)).scalar_one_or_none()
    if existing:
        return {"id": existing.id, "invoice_number": existing.invoice_number, "already_exists": True}

    biz = db.execute(select(BusinessSetting)).scalar_one_or_none()
    year = datetime.now(timezone.utc).year
    inv_num = f"INV-{year}-{order.id:05d}"

    taxable = max(Decimal("0.00"), order.subtotal - order.discount_amount)
    half_tax = (order.tax_amount / Decimal("2")).quantize(Decimal("0.01"))
    inv = Invoice(
        order_id=order.id,
        invoice_number=inv_num,
        seller_gstin=biz.gstin if biz else None,
        taxable_amount=taxable,
        cgst_amount=half_tax,
        sgst_amount=order.tax_amount - half_tax,
        igst_amount=Decimal("0.00"),
        total_amount=order.total_amount,
        invoice_type="wholesale" if order.order_type == "b2b" else "retail",
        status="issued",
        issued_by_id=admin.id,
    )
    db.add(inv)
    db.flush()

    pdf_bytes = _render_invoice_pdf(inv, order, biz)
    inv_dir = Path(settings.LOCAL_STORAGE_PATH).resolve() / "private" / "invoices"
    inv_dir.mkdir(parents=True, exist_ok=True)
    storage_key = f"private/invoices/{inv.invoice_number}.pdf"
    (Path(settings.LOCAL_STORAGE_PATH).resolve() / storage_key).write_bytes(pdf_bytes)
    inv.pdf_storage_key = storage_key

    record_audit_log(db, admin.id, "invoice.generate", "invoice", str(inv.id), {"invoice_number": inv.invoice_number}, request)
    db.commit()
    return {"id": inv.id, "invoice_number": inv.invoice_number, "total_amount": float(inv.total_amount)}


@router.get("/invoices/{invoice_id}/pdf")
def download_invoice_pdf(
    invoice_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("orders:manage")),
):
    inv = db.get(Invoice, invoice_id)
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found.")
    order = db.execute(select(Order).options(selectinload(Order.items)).where(Order.id == inv.order_id)).scalar_one_or_none()
    biz = db.execute(select(BusinessSetting)).scalar_one_or_none()
    pdf_bytes = _render_invoice_pdf(inv, order, biz)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f"inline; filename={inv.invoice_number}.pdf"},
    )


@router.post("/invoices/{invoice_id}/credit-note")
def issue_credit_note(
    invoice_id: int,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("orders:manage")),
):
    inv = db.get(Invoice, invoice_id)
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found.")
    if inv.status == "credited":
        raise HTTPException(status_code=409, detail="Credit note already issued for this invoice.")
    inv.status = "credited"
    inv.credit_note_number = f"CN-{inv.invoice_number}"
    record_audit_log(db, admin.id, "invoice.credit_note", "invoice", str(inv.id), {"credit_note": inv.credit_note_number}, request)
    db.commit()
    return {"id": inv.id, "status": inv.status, "credit_note_number": inv.credit_note_number}


# ---------- 4. Bulk Pricing Management ----------

class BulkPriceItem(BaseModel):
    product_id: int
    mrp: Optional[Decimal] = None
    selling_price: Decimal
    wholesale_price: Optional[Decimal] = None


class BulkPriceUpdateIn(BaseModel):
    confirm: bool = False
    publish_priced: bool = True
    items: List[BulkPriceItem]


@router.post("/pricing/bulk-update")
def bulk_update_prices(
    payload: BulkPriceUpdateIn,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    preview = []
    for row in payload.items:
        prod = db.get(Product, row.product_id)
        if not prod:
            continue
        if row.selling_price <= 0 or (row.mrp is not None and row.mrp < 0) or (row.wholesale_price is not None and row.wholesale_price < 0):
            raise HTTPException(status_code=400, detail=f"Selling price must be > 0 and prices cannot be negative for product {prod.id}.")
        effective_mrp = row.mrp if row.mrp is not None else prod.mrp
        if effective_mrp and effective_mrp > 0 and row.selling_price > effective_mrp:
            raise HTTPException(status_code=400, detail=f"Selling price cannot exceed MRP for product {prod.id}.")
        preview.append({
            "product_id": prod.id,
            "sku": prod.sku,
            "name": prod.name,
            "old_selling_price": float(prod.selling_price),
            "new_selling_price": float(row.selling_price),
            "old_mrp": float(prod.mrp),
            "new_mrp": float(effective_mrp if effective_mrp else row.selling_price),
            "will_publish": bool(payload.publish_priced and prod.publication_status == "draft"),
        })
        if payload.confirm:
            prev = prod.selling_price
            if row.mrp is not None:
                prod.mrp = row.mrp
            elif not prod.mrp or prod.mrp < row.selling_price:
                prod.mrp = row.selling_price
            prod.selling_price = row.selling_price
            if row.wholesale_price is not None:
                prod.wholesale_price = row.wholesale_price
            prod.verification_status = "verified"
            if payload.publish_priced and prod.publication_status == "draft":
                prod.publication_status = "published"
                prod.status = "active"
            for v in prod.variants:
                v.selling_price = row.selling_price
                if row.mrp is not None:
                    v.mrp = row.mrp
                elif not v.mrp or v.mrp < row.selling_price:
                    v.mrp = row.selling_price
                if row.wholesale_price is not None:
                    v.wholesale_price = row.wholesale_price
            db.add(ProductPriceHistory(
                product_id=prod.id,
                previous_online_reference_price=prev,
                new_online_reference_price=row.selling_price,
                source_name="Admin Bulk Price Update",
                price_difference=row.selling_price - prev,
                update_status="approved",
                approved_by_id=admin.id,
            ))

    if payload.confirm:
        record_audit_log(db, admin.id, "pricing.bulk_update", "product", "bulk", {"count": len(preview)}, request)
        db.commit()
        cache_invalidate_prefix("products:public:")
        cache_invalidate_prefix("categories:")
    return {"confirmed": payload.confirm, "affected_count": len(preview), "changes": preview}


@router.get("/pricing/export-csv")
def export_pricing_csv(
    price_pending_only: bool = Query(False),
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("products:manage")),
):
    stmt = select(Product).where(Product.status != "archived").order_by(Product.sku.asc())
    if price_pending_only:
        stmt = stmt.where(or_(Product.selling_price == 0, Product.selling_price.is_(None)))
    products = db.execute(stmt).scalars().all()
    cat_map = {c.id: c.name for c in db.execute(select(Category)).scalars().all()}

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([
        "sku",
        "product_name",
        "category",
        "current_mrp",
        "current_selling_price",
        "current_wholesale_price",
        "new_mrp",
        "new_selling_price",
        "new_wholesale_price",
        "publication_status",
    ])
    for p in products:
        writer.writerow([
            p.sku,
            p.name,
            cat_map.get(p.category_id, ""),
            float(p.mrp or 0),
            float(p.selling_price or 0),
            float(p.wholesale_price) if p.wholesale_price is not None else "",
            float(p.mrp or 0) if p.mrp and p.mrp > 0 else "",
            float(p.selling_price or 0) if p.selling_price and p.selling_price > 0 else "",
            float(p.wholesale_price) if p.wholesale_price is not None else "",
            p.publication_status,
        ])
    filename = "adhya_price_pending.csv" if price_pending_only else "adhya_product_pricing.csv"
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/pricing/import-csv")
async def import_pricing_csv(
    request: Request,
    file: UploadFile = File(...),
    confirm: bool = Query(False),
    publish_priced: bool = Query(True),
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    raw = await file.read()
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw.decode("latin-1")

    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames or "sku" not in [f.strip().lower() for f in reader.fieldnames]:
        raise HTTPException(status_code=400, detail="CSV must include a 'sku' column and 'new_selling_price' (or 'selling_price').")

    changes: List[Dict[str, Any]] = []
    errors: List[Dict[str, Any]] = []
    skipped = 0

    for row_idx, raw_row in enumerate(reader, start=2):
        row = {(k or "").strip().lower(): (v or "").strip() for k, v in raw_row.items()}
        sku = row.get("sku", "")
        if not sku:
            skipped += 1
            continue
        sp_str = row.get("new_selling_price") or row.get("selling_price") or ""
        mrp_str = row.get("new_mrp") or row.get("mrp") or ""
        ws_str = row.get("new_wholesale_price") or row.get("wholesale_price") or ""
        if not sp_str:
            skipped += 1
            continue

        prod = db.execute(select(Product).where(Product.sku == sku)).scalar_one_or_none()
        if not prod:
            errors.append({"row": row_idx, "sku": sku, "error": "SKU not found"})
            continue

        try:
            new_sp = Decimal(sp_str)
            new_mrp = Decimal(mrp_str) if mrp_str else (prod.mrp if prod.mrp and prod.mrp >= new_sp else new_sp)
            new_ws = Decimal(ws_str) if ws_str else None
        except Exception:
            errors.append({"row": row_idx, "sku": sku, "error": "Invalid numeric price format"})
            continue

        if new_sp <= 0:
            errors.append({"row": row_idx, "sku": sku, "error": "Selling price must be greater than 0"})
            continue
        if new_mrp < 0 or (new_ws is not None and new_ws < 0):
            errors.append({"row": row_idx, "sku": sku, "error": "Prices cannot be negative"})
            continue
        if new_mrp > 0 and new_sp > new_mrp:
            errors.append({"row": row_idx, "sku": sku, "error": f"Selling price ({new_sp}) cannot exceed MRP ({new_mrp})"})
            continue

        changes.append({
            "row": row_idx,
            "product_id": prod.id,
            "sku": prod.sku,
            "name": prod.name,
            "old_selling_price": float(prod.selling_price or 0),
            "new_selling_price": float(new_sp),
            "old_mrp": float(prod.mrp or 0),
            "new_mrp": float(new_mrp),
            "will_publish": bool(publish_priced and prod.publication_status == "draft"),
        })

        if confirm:
            prev = prod.selling_price or Decimal("0.00")
            prod.mrp = new_mrp
            prod.selling_price = new_sp
            if new_ws is not None:
                prod.wholesale_price = new_ws
            prod.verification_status = "verified"
            if publish_priced and prod.publication_status == "draft":
                prod.publication_status = "published"
                prod.status = "active"
            for v in prod.variants:
                v.mrp = new_mrp
                v.selling_price = new_sp
                if new_ws is not None:
                    v.wholesale_price = new_ws
            db.add(ProductPriceHistory(
                product_id=prod.id,
                previous_online_reference_price=prev,
                new_online_reference_price=new_sp,
                source_name="Admin CSV Bulk Price Import",
                price_difference=new_sp - prev,
                update_status="approved",
                approved_by_id=admin.id,
            ))

    if confirm and changes:
        record_audit_log(
            db,
            admin.id,
            "pricing.csv_import",
            "product",
            "csv_bulk",
            {"updated_count": len(changes), "error_count": len(errors)},
            request,
        )
        db.commit()
        cache_invalidate_prefix("products:public:")
        cache_invalidate_prefix("categories:")

    return {
        "confirmed": confirm,
        "affected_count": len(changes),
        "skipped_count": skipped,
        "error_count": len(errors),
        "errors": errors[:50],
        "changes": changes[:100],
    }


@router.get("/price-history")
def list_price_history(
    product_id: Optional[int] = None,
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("products:manage")),
):
    stmt = select(ProductPriceHistory).order_by(ProductPriceHistory.id.desc()).limit(limit)
    if product_id is not None:
        stmt = stmt.where(ProductPriceHistory.product_id == product_id)
    rows = db.execute(stmt).scalars().all()
    pids = list({r.product_id for r in rows})
    prods = {p.id: p for p in db.execute(select(Product).where(Product.id.in_(pids))).scalars().all()} if pids else {}
    return {
        "history": [
            {
                "id": r.id,
                "product_id": r.product_id,
                "product_name": prods[r.product_id].name if r.product_id in prods else None,
                "sku": prods[r.product_id].sku if r.product_id in prods else None,
                "old_price": float(r.previous_online_reference_price) if r.previous_online_reference_price is not None else None,
                "new_price": float(r.new_online_reference_price),
                "price_difference": float(r.price_difference),
                "source_name": r.source_name,
                "approved_by_id": r.approved_by_id,
                "created_at": r.created_at,
            }
            for r in rows
        ]
    }


# ---------- 5. Coupons, Brands, Suppliers & POs, Reviews, System Health ----------

class CouponCreate(BaseModel):
    code: str
    description: Optional[str] = None
    discount_type: str = "percentage"
    discount_value: Decimal
    min_order_value: Decimal = Decimal("0.00")
    max_discount_amount: Optional[Decimal] = None
    usage_limit: Optional[int] = None
    is_active: bool = True


@router.get("/coupons")
def admin_list_coupons(db: Session = Depends(get_db), _: User = Depends(require_permissions("orders:manage"))):
    rows = db.execute(select(Coupon).order_by(Coupon.id.desc())).scalars().all()
    return {
        "coupons": [
            {
                "id": c.id,
                "code": c.code,
                "description": c.description,
                "discount_type": c.discount_type,
                "discount_value": float(c.discount_value),
                "min_order_value": float(c.min_order_value),
                "max_discount_amount": float(c.max_discount_amount) if c.max_discount_amount else None,
                "usage_limit": c.usage_limit,
                "times_used": c.times_used,
                "is_active": c.is_active,
            }
            for c in rows
        ]
    }


@router.post("/coupons", status_code=status.HTTP_201_CREATED)
def admin_create_coupon(
    payload: CouponCreate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("orders:manage")),
):
    code = payload.code.strip().upper()
    if db.execute(select(Coupon).where(Coupon.code == code)).scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Coupon code already exists.")
    c = Coupon(**payload.model_dump(exclude={"code"}), code=code)
    db.add(c)
    record_audit_log(db, admin.id, "coupon.create", "coupon", code, payload.model_dump(mode="json"), request)
    db.commit()
    db.refresh(c)
    return {"id": c.id, "code": c.code}


@router.patch("/coupons/{coupon_id}/toggle")
def admin_toggle_coupon(
    coupon_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("orders:manage")),
):
    c = db.get(Coupon, coupon_id)
    if not c:
        raise HTTPException(status_code=404, detail="Coupon not found.")
    c.is_active = not c.is_active
    db.commit()
    return {"id": c.id, "is_active": c.is_active}


@router.get("/brands")
def admin_list_brands(db: Session = Depends(get_db)):
    rows = db.execute(select(Brand).order_by(Brand.name)).scalars().all()
    return {"brands": [{"id": b.id, "name": b.name, "slug": b.slug, "is_active": b.is_active} for b in rows]}


class BrandCreate(BaseModel):
    name: str
    description: Optional[str] = None


@router.post("/brands", status_code=status.HTTP_201_CREATED)
def admin_create_brand(
    payload: BrandCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("products:manage")),
):
    slug = _slugify(payload.name)
    if db.execute(select(Brand).where(Brand.slug == slug)).scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Brand already exists.")
    b = Brand(name=payload.name.strip(), slug=slug, description=payload.description)
    db.add(b)
    db.commit()
    db.refresh(b)
    return {"id": b.id, "name": b.name, "slug": b.slug}


@router.get("/suppliers")
def admin_list_suppliers(db: Session = Depends(get_db), _: User = Depends(require_permissions("inventory:manage"))):
    rows = db.execute(select(Supplier).order_by(Supplier.id.desc())).scalars().all()
    return {"suppliers": [{"id": s.id, "name": s.name, "phone": s.phone, "email": s.email, "gstin": s.gstin} for s in rows]}


class SupplierCreate(BaseModel):
    name: str
    phone: Optional[str] = None
    email: Optional[str] = None
    gstin: Optional[str] = None
    address: Optional[str] = None


@router.post("/suppliers", status_code=status.HTTP_201_CREATED)
def admin_create_supplier(
    payload: SupplierCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("inventory:manage")),
):
    s = Supplier(**payload.model_dump())
    db.add(s)
    db.commit()
    db.refresh(s)
    return {"id": s.id, "name": s.name}


@router.get("/purchase-orders")
def admin_list_purchase_orders(db: Session = Depends(get_db), _: User = Depends(require_permissions("inventory:manage"))):
    pos = db.execute(select(PurchaseOrder).order_by(PurchaseOrder.id.desc())).scalars().all()
    return {
        "purchase_orders": [
            {
                "id": po.id,
                "po_number": po.po_number,
                "supplier_id": po.supplier_id,
                "status": po.status,
                "total_amount": float(po.total_amount),
                "created_at": po.created_at,
            }
            for po in pos
        ]
    }


@router.get("/system-health")
def admin_system_health(db: Session = Depends(get_db), _: User = Depends(require_permissions("dashboard:view"))):
    db_ok = True
    try:
        prod_count = db.execute(select(func.count(Product.id))).scalar() or 0
        order_count = db.execute(select(func.count(Order.id))).scalar() or 0
    except Exception:
        db_ok = False
        prod_count = 0
        order_count = 0
    storage_path = Path(settings.LOCAL_STORAGE_PATH).resolve()
    return {
        "backend": "operational",
        "database": "connected" if db_ok else "error",
        "storage_backend": settings.STORAGE_BACKEND,
        "storage_writable": storage_path.exists(),
        "products_count": prod_count,
        "orders_count": order_count,
        "timezone": "Asia/Kolkata",
        "currency": "INR",
    }


# ---------- 6. Bulk OCR Product Title, Spec & Category Cleaner (BUG-006, BUG-014, IMP-002) ----------

import re as _re

_OCR_TYPO_MAP = {
    "NowAvailable": "Now Available",
    "in6Stunning": "in 6 Stunning",
    "RubyRed": "Ruby Red",
    "Fewellerg": "Jewellery",
    "Jewellerg": "Jewellery",
    "Hoshion": "Fashion",
    "Ohrehion": "Fashion",
    "PREMIUN": "PREMIUM",
    "IQUID": "LIQUID",
    "Dentonic": "Pentonic",
    "SmoothWriting": "Smooth Writing",
    "WritingforLife": "Writing for Life",
    "UltraSmooth": "Ultra Smooth",
    "ForSchool&DalyUse": "For School & Daily Use",
    "DalyUse": "Daily Use",
    "EXTRADARK": "Extra Dark",
    "DustFree": "Dust Free",
    "Prics": "Price",
    "Eariings": "Earrings",
    "Fingers Rings": "Finger Rings",
}

_SPEC_KEY_NORMALIZE = {
    "brand": "Brand",
    "availability": "Availability",
    "material": "Material",
    "size": "Size",
    "colour": "Color",
    "color": "Color",
    "weight": "Weight",
    "dimensions": "Dimensions",
    "model_number": "Model Number",
}


def _clean_ocr_title(name: str) -> str:
    s = (name or "").strip()
    for bad, good in _OCR_TYPO_MAP.items():
        s = s.replace(bad, good)
    s = _re.sub(r"\b(MFS|DOMS|APSARA|CAMLIN|LAKME)\s+\1\b", r"\1", s, flags=_re.IGNORECASE)
    s = _re.sub(r"([a-z])([A-Z])", r"\1 \2", s)
    s = _re.sub(r"\s{2,}", " ", s).strip()
    return s


def _normalize_specs(specs: Optional[dict]) -> Optional[dict]:
    if not isinstance(specs, dict):
        return specs
    out = {}
    for k, v in specs.items():
        nk = _SPEC_KEY_NORMALIZE.get(str(k).lower(), str(k).replace("_", " ").title())
        out[nk] = v
    return out


@router.get("/catalogue/ocr-cleaner/preview")
def preview_ocr_catalogue_cleanup(
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("products:manage")),
):
    prods = db.execute(select(Product).where(Product.status != "archived").order_by(Product.id.desc())).scalars().all()
    suggestions = []
    for p in prods:
        cleaned_name = _clean_ocr_title(p.name)
        norm_specs = _normalize_specs(p.specifications)
        name_changed = cleaned_name != p.name
        specs_changed = norm_specs != p.specifications
        if name_changed or specs_changed:
            suggestions.append({
                "product_id": p.id,
                "sku": p.sku,
                "original_name": p.name,
                "suggested_name": cleaned_name,
                "name_changed": name_changed,
                "specs_changed": specs_changed,
                "confidence": "high",
            })
        if len(suggestions) >= limit:
            break
    return {"total_suggestions": len(suggestions), "suggestions": suggestions}


class OcrApplyRequest(BaseModel):
    product_ids: Optional[List[int]] = None


@router.post("/catalogue/ocr-cleaner/apply")
def apply_ocr_catalogue_cleanup(
    payload: OcrApplyRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    stmt = select(Product).where(Product.status != "archived")
    if payload.product_ids:
        stmt = stmt.where(Product.id.in_(payload.product_ids))
    prods = db.execute(stmt).scalars().all()
    updated = 0
    for p in prods:
        cleaned_name = _clean_ocr_title(p.name)
        norm_specs = _normalize_specs(p.specifications)
        if cleaned_name != p.name or norm_specs != p.specifications:
            p.name = cleaned_name
            p.specifications = norm_specs
            updated += 1
    if updated:
        record_audit_log(db, admin.id, "catalogue.ocr_clean", "products", "bulk", {"updated_count": updated}, request)
        db.commit()
        cache_invalidate_prefix("products:public:")
        cache_invalidate_prefix("categories:")
    return {"updated_count": updated}
