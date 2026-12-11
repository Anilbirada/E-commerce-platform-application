from decimal import Decimal
import hmac
import hashlib
import secrets
from typing import Optional
from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from pydantic import BaseModel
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


def _serialize_order(o: Order, db: Session) -> dict:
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


@router.get("/orders")
def list_my_orders(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    orders = db.execute(
        select(Order)
        .options(selectinload(Order.items), selectinload(Order.status_history))
        .where(Order.user_id == user.id)
        .order_by(Order.id.desc())
    ).scalars().all()
    return {"orders": [_serialize_order(o, db) for o in orders]}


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
    return {"message": "Order cancelled", "order_status": order.order_status}


# ---------- Admin Order Management ----------

class AdminOrderStatusUpdate(BaseModel):
    order_status: str
    note: Optional[str] = None


@router.get("/admin/orders")
def admin_list_orders(
    status_filter: Optional[str] = None,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("orders:manage")),
):
    stmt = select(Order).options(selectinload(Order.items), selectinload(Order.status_history)).order_by(Order.id.desc())
    if status_filter:
        stmt = stmt.where(Order.order_status == status_filter)
    orders = db.execute(stmt).scalars().all()
    return {"orders": [_serialize_order(o, db) for o in orders]}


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

    provider = payload.provider or settings.PAYMENT_PROVIDER
    provider_order_id = f"pg_ord_{secrets.token_hex(8)}"

    payment = Payment(
        order_id=order.id,
        provider=provider,
        provider_order_id=provider_order_id,
        amount=order.total_amount,
        currency="INR",
        status="created",
    )
    db.add(payment)
    db.commit()
    return {
        "payment_id": payment.id,
        "provider": provider,
        "provider_order_id": provider_order_id,
        "amount": float(order.total_amount),
        "currency": "INR",
        "test_mode": settings.PAYMENT_TEST_MODE,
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
