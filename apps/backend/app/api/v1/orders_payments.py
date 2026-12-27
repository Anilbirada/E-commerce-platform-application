from datetime import datetime, timezone
from decimal import Decimal
import hmac
import hashlib
import secrets
from typing import Optional
import httpx
from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.config import get_settings
from app.core.database import get_db
from app.core.deps import get_current_user, record_audit_log, require_permissions
from app.models.auth import User
from app.models.commerce import (
    Invoice,
    Order,
    OrderNote,
    OrderStatusHistory,
    Payment,
    PaymentTransaction,
    PaymentWebhookEvent,
    Refund,
)
from app.models.delivery import PickupRecord, Shipment

router = APIRouter(tags=["Orders, Payments & Refunds"])
settings = get_settings()


def _serialize_order(
    o: Order,
    db: Session,
    shipment: Optional[Shipment] = None,
    pickup: Optional[PickupRecord] = None,
    invoice: Optional[Invoice] = None,
    preloaded: bool = False,
) -> dict:
    if not preloaded:
        shipment = db.execute(select(Shipment).where(Shipment.order_id == o.id)).scalar_one_or_none()
        pickup = db.execute(select(PickupRecord).where(PickupRecord.order_id == o.id)).scalar_one_or_none()
        invoice = db.execute(select(Invoice).where(Invoice.order_id == o.id)).scalar_one_or_none()
    return {
        "id": o.id,
        "order_number": o.order_number,
        "user_id": o.user_id,
        "order_type": o.order_type,
        "fulfilment_type": o.fulfilment_type,
        "order_status": o.order_status,
        "payment_status": o.payment_status,
        "payment_method": o.payment_method,
        "subtotal": float(o.subtotal),
        "discount_amount": float(o.discount_amount),
        "tax_amount": float(o.tax_amount),
        "delivery_charge": float(o.delivery_charge),
        "total_amount": float(o.total_amount),
        "shipping_address": o.shipping_address_snapshot,
        "created_at": o.created_at,
        "items": [
            {
                "id": i.id,
                "product_id": i.product_id,
                "product_name": i.product_name,
                "sku": i.sku,
                "variant_label": i.variant_label,
                "quantity": i.quantity,
                "unit_price": float(i.unit_price),
                "tax_amount": float(i.tax_amount),
                "line_total": float(i.line_total),
                "item_status": getattr(i, "item_status", "pending"),
                "processed_qty": getattr(i, "processed_qty", 0),
                "packed_qty": getattr(i, "packed_qty", 0),
                "shipped_qty": getattr(i, "shipped_qty", 0),
                "delivered_qty": getattr(i, "delivered_qty", 0),
                "cancelled_qty": getattr(i, "cancelled_qty", 0),
                "returned_qty": getattr(i, "returned_qty", 0),
                "cancellation_reason": getattr(i, "cancellation_reason", None),
                "refund_amount": float(getattr(i, "refund_amount", 0)),
            }
            for i in o.items
        ],
        "status_history": [
            {"status": h.status, "note": h.note, "created_at": h.created_at}
            for h in o.status_history
        ],
        "shipment": {
            "tracking_number": shipment.tracking_number,
            "carrier_name": shipment.carrier_name,
            "status": shipment.status,
        } if shipment else None,
        "pickup": {
            "pickup_code": pickup.pickup_code,
            "status": pickup.status,
        } if pickup else None,
        "invoice": {
            "invoice_number": invoice.invoice_number,
            "taxable_amount": float(invoice.taxable_amount),
            "cgst_amount": float(invoice.cgst_amount),
            "sgst_amount": float(invoice.sgst_amount),
            "total_amount": float(invoice.total_amount),
        } if invoice else None,
    }


def _serialize_orders_batch(orders: list[Order], db: Session) -> list[dict]:
    if not orders:
        return []
    oids = [o.id for o in orders]
    shipments = {s.order_id: s for s in db.execute(select(Shipment).where(Shipment.order_id.in_(oids))).scalars().all()}
    pickups = {p.order_id: p for p in db.execute(select(PickupRecord).where(PickupRecord.order_id.in_(oids))).scalars().all()}
    invoices = {inv.order_id: inv for inv in db.execute(select(Invoice).where(Invoice.order_id.in_(oids))).scalars().all()}
    return [
        _serialize_order(o, db, shipment=shipments.get(o.id), pickup=pickups.get(o.id), invoice=invoices.get(o.id), preloaded=True)
        for o in orders
    ]


@router.get("/orders")
def list_my_orders(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    orders = db.execute(
        select(Order)
        .options(selectinload(Order.items), selectinload(Order.status_history))
        .where(Order.user_id == user.id)
        .order_by(Order.id.desc())
        .limit(50)
    ).scalars().all()
    return {"orders": _serialize_orders_batch(orders, db)}


@router.get("/orders/{order_id}")
def get_order_detail(order_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    order = db.execute(
        select(Order)
        .options(selectinload(Order.items), selectinload(Order.status_history))
        .where(Order.id == order_id)
    ).scalar_one_or_none()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")
    # Object-level authorization: customers can ONLY access their own orders
    if not user.is_staff and order.user_id != user.id:
        raise HTTPException(status_code=403, detail="Not authorized to view this order.")
    return _serialize_order(order, db)


@router.get("/orders/{order_id}/invoice/pdf")
def download_my_order_invoice_pdf(
    order_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Customer-scoped invoice PDF download (BUG-020 / MF-03). Validates strict order ownership."""
    from app.api.v1.enterprise_admin import _render_invoice_pdf
    from app.models.settings import BusinessSetting

    order = db.execute(
        select(Order).options(selectinload(Order.items)).where(Order.id == order_id)
    ).scalar_one_or_none()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")
    if not user.is_staff and order.user_id != user.id:
        raise HTTPException(status_code=403, detail="Not authorized to download this invoice.")

    inv = db.execute(select(Invoice).where(Invoice.order_id == order.id)).scalar_one_or_none()
    if not inv:
        taxable = max(Decimal("0.00"), order.subtotal - order.discount_amount)
        half_tax = (order.tax_amount / Decimal("2.00")).quantize(Decimal("0.01"))
        inv = Invoice(
            order_id=order.id,
            invoice_number=f"INV-{order.order_number}-{order.id:04d}",
            invoice_type="wholesale" if order.order_type == "b2b" else "retail",
            status="issued",
            taxable_amount=taxable,
            cgst_amount=half_tax,
            sgst_amount=order.tax_amount - half_tax,
            igst_amount=Decimal("0.00"),
            total_amount=order.total_amount,
            issued_by_id=user.id,
            issued_at=datetime.now(timezone.utc),
        )
        db.add(inv)
        db.commit()
        db.refresh(inv)

    biz = db.execute(select(BusinessSetting)).scalar_one_or_none()
    pdf_bytes = _render_invoice_pdf(inv, order, biz)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{inv.invoice_number}.pdf"'},
    )


class OrderCancelRequest(BaseModel):
    reason: str = "Customer requested cancellation"


@router.post("/orders/{order_id}/cancel")
def cancel_order(order_id: int, payload: OrderCancelRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    order = db.get(Order, order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")
    if not user.is_staff and order.user_id != user.id:
        raise HTTPException(status_code=403, detail="Not authorized.")
    if order.order_status in ("shipped", "out_for_delivery", "delivered", "cancelled"):
        raise HTTPException(status_code=400, detail=f"Cannot cancel order in '{order.order_status}' state.")
    order.order_status = "cancelled"
    db.add(OrderStatusHistory(order_id=order.id, status="cancelled", note=payload.reason, actor_user_id=user.id))
    db.commit()
    try:
        from app.core.notifications import trigger_order_status_notification
        trigger_order_status_notification(db, order, "cancelled", note=payload.reason, notify_admin=True)
    except Exception:
        pass
    return {"message": "Order cancelled", "order_status": order.order_status}


# ---------- Admin Order Management ----------

class AdminOrderStatusUpdate(BaseModel):
    order_status: str
    note: Optional[str] = None


@router.get("/admin/orders")
def admin_list_orders(
    q: Optional[str] = None,
    status_filter: Optional[str] = None,
    payment_status: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    locality: Optional[str] = None,
    sort: str = "latest",
    page: int = 1,
    page_size: int = 25,
    limit: Optional[int] = None,
    offset: Optional[int] = None,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("orders:manage")),
):
    from sqlalchemy import func, or_

    stmt = select(Order).options(selectinload(Order.items), selectinload(Order.status_history))
    if status_filter:
        stmt = stmt.where(Order.order_status == status_filter)
    if payment_status:
        stmt = stmt.where(Order.payment_status == payment_status)
    if date_from:
        try:
            dt_from = datetime.fromisoformat(date_from)
            stmt = stmt.where(Order.created_at >= dt_from)
        except ValueError:
            pass
    if date_to:
        try:
            dt_to = datetime.fromisoformat(date_to) + timedelta(days=1)
            stmt = stmt.where(Order.created_at < dt_to)
        except ValueError:
            pass

    stmt = stmt.order_by(Order.id.asc() if sort == "oldest" else Order.id.desc())
    all_orders = db.execute(stmt).scalars().all()

    # Apply text & locality filters cleanly across order_number, customer name/mobile, product names & shipping snapshot
    q_low = (q or "").strip().lower()
    loc_low = (locality or "").strip().lower()
    if q_low or loc_low:
        user_ids = {o.user_id for o in all_orders if o.user_id}
        umap = {u.id: u for u in db.execute(select(User).where(User.id.in_(user_ids))).scalars().all()} if user_ids else {}
        filtered = []
        for o in all_orders:
            snap = o.shipping_address_snapshot or {}
            u = umap.get(o.user_id)
            if q_low:
                haystack = " ".join(filter(None, [
                    o.order_number,
                    u.full_name if u else None,
                    u.mobile if u else None,
                    o.guest_phone,
                    o.guest_email,
                    str(snap.get("full_name", "")),
                    str(snap.get("phone", "")),
                    " ".join(it.product_name for it in (o.items or [])),
                ])).lower()
                if q_low not in haystack:
                    continue
            if loc_low:
                loc_str = " ".join(filter(None, [
                    str(snap.get("locality", "")),
                    str(snap.get("zone_name", "")),
                    str(snap.get("city", "")),
                    str(snap.get("pin_code", "")),
                ])).lower()
                if loc_low not in loc_str:
                    continue
            filtered.append(o)
        all_orders = filtered

    total = len(all_orders)
    eff_limit = min(limit if limit is not None else page_size, 200)
    eff_offset = offset if offset is not None else max(0, (page - 1) * eff_limit)
    paged = all_orders[eff_offset : eff_offset + eff_limit]
    return {
        "orders": _serialize_orders_batch(paged, db),
        "total": total,
        "page": page,
        "page_size": eff_limit,
    }


@router.patch("/admin/orders/{order_id}/status")
def admin_update_order_status(
    order_id: int,
    payload: AdminOrderStatusUpdate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("orders:manage")),
):
    order = db.get(Order, order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")
    order.order_status = payload.order_status
    db.add(OrderStatusHistory(order_id=order.id, status=payload.order_status, note=payload.note, actor_user_id=admin.id))
    record_audit_log(db, admin.id, "order.status_update", "order", str(order.id), payload.model_dump(), request)
    db.commit()
    try:
        from app.core.notifications import trigger_order_status_notification
        trigger_order_status_notification(db, order, payload.order_status, note=payload.note)
    except Exception:
        pass
    return {"order_id": order.id, "order_status": order.order_status}


# ---------- Payments ----------

class PaymentCreateRequest(BaseModel):
    order_id: int
    provider: Optional[str] = None  # razorpay | cashfree | cod


class PaymentVerifyRequest(BaseModel):
    order_id: int
    provider_order_id: str
    provider_payment_id: str
    provider_signature: str


@router.post("/payments/create")
def create_payment_order(
    payload: PaymentCreateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    order = db.get(Order, payload.order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")
    if not user.is_staff and order.user_id != user.id:
        raise HTTPException(status_code=403, detail="Not authorized.")
    if order.payment_status == "paid":
        raise HTTPException(status_code=400, detail="Order is already paid.")

    provider = payload.provider or settings.PAYMENT_PROVIDER
    provider_order_id = f"pg_ord_{secrets.token_hex(8)}"
    raw_resp: dict = {}

    if provider == "razorpay" and settings.RAZORPAY_KEY_ID and settings.RAZORPAY_KEY_SECRET:
        amount_paise = int((order.total_amount * Decimal("100")).quantize(Decimal("1")))
        try:
            resp = httpx.post(
                "https://api.razorpay.com/v1/orders",
                auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET),
                json={
                    "amount": amount_paise,
                    "currency": "INR",
                    "receipt": order.order_number,
                    "notes": {"order_id": str(order.id), "order_number": order.order_number},
                },
                timeout=10.0,
            )
            if resp.status_code not in (200, 201):
                raise HTTPException(status_code=502, detail="Razorpay order creation failed.")
            raw_resp = resp.json()
            provider_order_id = raw_resp["id"]
        except httpx.RequestError as exc:
            raise HTTPException(status_code=502, detail=f"Razorpay gateway unreachable: {exc}") from exc
    elif provider == "razorpay" and not settings.PAYMENT_TEST_MODE:
        raise HTTPException(status_code=503, detail="Razorpay credentials are not configured.")

    payment = Payment(
        order_id=order.id,
        provider=provider,
        provider_order_id=provider_order_id,
        amount=order.total_amount,
        currency="INR",
        status="created",
        raw_response=raw_resp,
    )
    db.add(payment)
    db.commit()
    return {
        "payment_id": payment.id,
        "provider": provider,
        "provider_order_id": provider_order_id,
        "key_id": settings.RAZORPAY_KEY_ID or None,
        "amount": float(order.total_amount),
        "amount_paise": int((order.total_amount * Decimal("100")).quantize(Decimal("1"))),
        "currency": "INR",
        "test_mode": settings.PAYMENT_TEST_MODE and not bool(settings.RAZORPAY_KEY_ID),
    }


class UpiQrSubmitRequest(BaseModel):
    order_id: int
    upi_reference: str = Field(..., min_length=6, max_length=128)


@router.post("/payments/upi-qr/submit")
def submit_upi_qr_payment(
    payload: UpiQrSubmitRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    order = db.get(Order, payload.order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")
    if not user.is_staff and order.user_id != user.id:
        raise HTTPException(status_code=403, detail="Not authorized.")
    if order.payment_status == "paid":
        raise HTTPException(status_code=400, detail="Order is already paid.")

    ref = payload.upi_reference.strip()
    existing_pending = db.execute(
        select(Payment).where(
            Payment.order_id == order.id,
            Payment.provider == "upi_qr",
            Payment.status.in_(["pending_verification", "captured"]),
        )
    ).scalar_one_or_none()
    if existing_pending:
        raise HTTPException(status_code=409, detail="A UPI payment submission already exists for this order.")

    payment = Payment(
        order_id=order.id,
        provider="upi_qr",
        provider_order_id=f"upi_{order.order_number}_{secrets.token_hex(4)}",
        upi_reference=ref,
        amount=order.total_amount,
        currency="INR",
        status="pending_verification",
        method="upi_qr",
    )
    db.add(payment)
    order.payment_method = "upi_qr"
    order.payment_status = "pending_verification"
    db.add(OrderStatusHistory(
        order_id=order.id,
        status=order.order_status,
        note=f"UPI QR reference submitted ({ref}) — awaiting admin verification",
        actor_user_id=user.id,
    ))
    db.commit()
    db.refresh(payment)
    return {
        "payment_id": payment.id,
        "order_id": order.id,
        "order_number": order.order_number,
        "payment_status": order.payment_status,
        "order_status": order.order_status,
        "upi_reference": payment.upi_reference,
        "message": "UPI payment reference submitted. Order will be confirmed after admin verification.",
    }


@router.post("/payments/verify")
def verify_payment_signature(
    payload: PaymentVerifyRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    payment = db.execute(
        select(Payment).where(Payment.provider_order_id == payload.provider_order_id, Payment.order_id == payload.order_id)
    ).scalar_one_or_none()
    if not payment:
        raise HTTPException(status_code=404, detail="Payment record not found.")

    secret = settings.RAZORPAY_KEY_SECRET if payment.provider == "razorpay" else settings.CASHFREE_SECRET_KEY
    if not secret and settings.PAYMENT_TEST_MODE:
        secret = "test_mode_secret"
    elif not secret:
        raise HTTPException(status_code=503, detail="Payment gateway credentials not configured.")

    msg = f"{payload.provider_order_id}|{payload.provider_payment_id}".encode("utf-8")
    expected_sig = hmac.new(secret.encode("utf-8"), msg, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected_sig, payload.provider_signature):
        payment.status = "failed"
        db.commit()
        raise HTTPException(status_code=400, detail="Invalid payment signature.")

    if payment.status != "captured":
        payment.status = "captured"
        payment.provider_payment_id = payload.provider_payment_id
        db.add(PaymentTransaction(
            payment_id=payment.id,
            transaction_type="capture",
            amount=payment.amount,
            status="success",
            provider_reference=payload.provider_payment_id,
        ))
        order = db.get(Order, payment.order_id)
        if order:
            order.payment_status = "paid"
            if order.order_status == "pending":
                order.order_status = "confirmed"
                db.add(OrderStatusHistory(order_id=order.id, status="confirmed", note="Payment verified"))
    db.commit()
    return {"verified": True, "payment_status": "paid"}


@router.post("/payments/webhook/{provider}")
async def payment_webhook(
    provider: str,
    request: Request,
    x_webhook_signature: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
):
    body = await request.body()
    data = await request.json()
    event_id = str(data.get("event_id") or data.get("id") or "")
    event_type = str(data.get("event") or data.get("event_type") or "unknown")
    if not event_id:
        raise HTTPException(status_code=400, detail="Missing event_id.")

    # Idempotency check
    existing = db.execute(
        select(PaymentWebhookEvent).where(PaymentWebhookEvent.provider == provider, PaymentWebhookEvent.event_id == event_id)
    ).scalar_one_or_none()
    if existing:
        return {"status": "already_processed"}

    webhook_secret = settings.RAZORPAY_WEBHOOK_SECRET if provider == "razorpay" else settings.CASHFREE_WEBHOOK_SECRET
    if webhook_secret:
        expected = hmac.new(webhook_secret.encode("utf-8"), body, hashlib.sha256).hexdigest()
        if not x_webhook_signature or not hmac.compare_digest(expected, x_webhook_signature):
            raise HTTPException(status_code=401, detail="Invalid webhook signature.")

    db.add(PaymentWebhookEvent(provider=provider, event_id=event_id, event_type=event_type, payload=data, processed=True))

    provider_order_id = data.get("provider_order_id")
    if provider_order_id and event_type == "payment.captured":
        payment = db.execute(select(Payment).where(Payment.provider_order_id == provider_order_id)).scalar_one_or_none()
        if payment and payment.status != "captured":
            payment.status = "captured"
            payment.provider_payment_id = data.get("provider_payment_id")
            db.add(PaymentTransaction(
                payment_id=payment.id,
                transaction_type="capture",
                amount=payment.amount,
                status="success",
                provider_reference=payment.provider_payment_id,
            ))
            order = db.get(Order, payment.order_id)
            if order:
                order.payment_status = "paid"
                if order.order_status == "pending":
                    order.order_status = "confirmed"
                    db.add(OrderStatusHistory(order_id=order.id, status="confirmed", note="Webhook payment captured"))
    db.commit()
    return {"status": "processed"}


# ---------- Refunds ----------

class RefundRequest(BaseModel):
    order_id: int
    amount: Decimal
    reason: str


@router.post("/refunds", status_code=status.HTTP_201_CREATED)
def request_refund(
    payload: RefundRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    order = db.get(Order, payload.order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")
    if not user.is_staff and order.user_id != user.id:
        raise HTTPException(status_code=403, detail="Not authorized.")
    if payload.amount <= 0 or payload.amount > order.total_amount:
        raise HTTPException(status_code=400, detail="Invalid refund amount.")
    ref = Refund(order_id=order.id, amount=payload.amount, reason=payload.reason, status="requested")
    db.add(ref)
    db.commit()
    db.refresh(ref)
    return {"id": ref.id, "status": ref.status}


# ---------- Admin Payment & Refund Management ----------

@router.get("/admin/payments")
def admin_list_payments(
    provider: Optional[str] = None,
    status_filter: Optional[str] = None,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("orders:manage")),
):
    stmt = select(Payment).order_by(Payment.id.desc())
    if provider:
        stmt = stmt.where(Payment.provider == provider)
    if status_filter:
        stmt = stmt.where(Payment.status == status_filter)
    payments = db.execute(stmt).scalars().all()
    results = []
    for p in payments:
        order = db.get(Order, p.order_id)
        results.append({
            "id": p.id,
            "order_id": p.order_id,
            "order_number": order.order_number if order else None,
            "provider": p.provider,
            "provider_order_id": p.provider_order_id,
            "provider_payment_id": p.provider_payment_id,
            "upi_reference": p.upi_reference,
            "amount": float(p.amount),
            "currency": p.currency,
            "status": p.status,
            "method": p.method,
            "verification_notes": p.verification_notes,
            "verified_at": p.verified_at,
            "created_at": p.created_at,
        })
    return {"payments": results}


class UpiVerifyDecision(BaseModel):
    decision: str  # approve | reject
    notes: Optional[str] = None


@router.post("/admin/payments/{payment_id}/verify-upi")
def admin_verify_upi_payment(
    payment_id: int,
    payload: UpiVerifyDecision,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("orders:manage")),
):
    payment = db.get(Payment, payment_id)
    if not payment:
        raise HTTPException(status_code=404, detail="Payment record not found.")
    if payment.provider != "upi_qr":
        raise HTTPException(status_code=400, detail="Only UPI QR payments require manual UPI verification.")
    if payment.status in ("captured", "rejected", "refunded"):
        raise HTTPException(status_code=409, detail=f"Payment already finalized in '{payment.status}' status.")

    decision = payload.decision.lower().strip()
    if decision not in ("approve", "reject"):
        raise HTTPException(status_code=400, detail="Decision must be 'approve' or 'reject'.")

    order = db.get(Order, payment.order_id)
    now = datetime.now(timezone.utc)
    payment.verified_by_id = admin.id
    payment.verified_at = now
    payment.verification_notes = payload.notes

    if decision == "approve":
        payment.status = "captured"
        payment.provider_payment_id = payment.upi_reference
        db.add(PaymentTransaction(
            payment_id=payment.id,
            transaction_type="capture",
            amount=payment.amount,
            status="success",
            provider_reference=payment.upi_reference,
        ))
        if order:
            order.payment_status = "paid"
            if order.order_status == "pending":
                order.order_status = "confirmed"
                db.add(OrderStatusHistory(
                    order_id=order.id,
                    status="confirmed",
                    note=f"UPI QR payment verified by admin ({payment.upi_reference})",
                    actor_user_id=admin.id,
                ))
    else:
        payment.status = "rejected"
        if order:
            order.payment_status = "failed"
            db.add(OrderStatusHistory(
                order_id=order.id,
                status=order.order_status,
                note=f"UPI QR payment rejected by admin: {payload.notes or 'Verification failed'}",
                actor_user_id=admin.id,
            ))

    record_audit_log(
        db, admin.id, "payment.upi_verify", "payment", str(payment.id),
        {"decision": decision, "upi_reference": payment.upi_reference, "notes": payload.notes}, request
    )
    db.commit()
    if order:
        try:
            from app.core.notifications import trigger_order_status_notification
            ev = "payment_success" if decision == "approve" else "payment_failed"
            trigger_order_status_notification(db, order, ev, note=payload.notes, notify_admin=True)
        except Exception:
            pass
    return {"payment_id": payment.id, "status": payment.status, "order_payment_status": order.payment_status if order else None}


@router.get("/admin/refunds")
def admin_list_refunds(
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("orders:manage")),
):
    refunds = db.execute(select(Refund).order_by(Refund.id.desc())).scalars().all()
    results = []
    for r in refunds:
        order = db.get(Order, r.order_id)
        results.append({
            "id": r.id,
            "order_id": r.order_id,
            "order_number": order.order_number if order else None,
            "amount": float(r.amount),
            "reason": r.reason,
            "status": r.status,
            "provider_refund_id": r.provider_refund_id,
            "created_at": r.created_at,
        })
    return {"refunds": results}


class RefundProcessRequest(BaseModel):
    decision: str  # process | reject


@router.post("/admin/refunds/{refund_id}/process")
def admin_process_refund(
    refund_id: int,
    payload: RefundProcessRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("orders:manage")),
):
    ref = db.get(Refund, refund_id)
    if not ref:
        raise HTTPException(status_code=404, detail="Refund record not found.")
    if ref.status in ("processed", "rejected"):
        raise HTTPException(status_code=409, detail=f"Refund already finalized in '{ref.status}' status.")

    decision = payload.decision.lower().strip()
    if decision not in ("process", "reject"):
        raise HTTPException(status_code=400, detail="Decision must be 'process' or 'reject'.")

    order = db.get(Order, ref.order_id)
    if decision == "process":
        ref.status = "processed"
        ref.provider_refund_id = f"rfnd_{secrets.token_hex(6)}"
        if order:
            order.order_status = "refunded"
            order.payment_status = "refunded"
            db.add(OrderStatusHistory(
                order_id=order.id,
                status="refunded",
                note=f"Refund ₹{ref.amount} processed ({ref.provider_refund_id})",
                actor_user_id=admin.id,
            ))
    else:
        ref.status = "rejected"

    record_audit_log(db, admin.id, "refund.process", "refund", str(ref.id), {"decision": decision}, request)
    db.commit()
    if order and decision == "process":
        try:
            from app.core.notifications import trigger_order_status_notification
            trigger_order_status_notification(db, order, "refunded", note=f"Refund ₹{ref.amount} completed")
        except Exception:
            pass
    return {"id": ref.id, "status": ref.status, "provider_refund_id": ref.provider_refund_id}
