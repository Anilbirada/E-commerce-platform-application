"""
Adhya Fancy General Store — Real-Time Multi-Channel Order Notification Engine.
Supports:
- Persistent PostgreSQL notification records with strict idempotency keys
- In-memory Server-Sent Events (SSE) broadcaster for real-time Admin pop-ups (+ polling fallback)
- Real SMTP HTML email delivery with automatic retry tracking (never fakes delivery when unconfigured)
- Provider-gated WhatsApp / SMS dispatch hooks
- All 11 order lifecycle events with strict payment honesty (COD = 'Pending – Cash on Delivery')
"""
import asyncio
from datetime import datetime, timezone
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
import json
import logging
import smtplib
from typing import Any, Callable, Dict, List, Optional, Set
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.auth import User
from app.models.b2b_support import Notification
from app.models.commerce import Order
from app.models.settings import BusinessSetting

logger = logging.getLogger("adhya.notifications")

# ---------- Real-Time SSE Pub/Sub Hub for Admin Portal ----------

class _AdminNotificationHub:
    def __init__(self) -> None:
        self._queues: Set[asyncio.Queue] = set()

    def subscribe(self) -> asyncio.Queue:
        q: asyncio.Queue = asyncio.Queue(maxsize=100)
        self._queues.add(q)
        return q

    def unsubscribe(self, q: asyncio.Queue) -> None:
        self._queues.discard(q)

    def publish(self, event_payload: Dict[str, Any]) -> None:
        dead: List[asyncio.Queue] = []
        for q in list(self._queues):
            try:
                q.put_nowait(event_payload)
            except asyncio.QueueFull:
                dead.append(q)
            except Exception:
                dead.append(q)
        for q in dead:
            self._queues.discard(q)


admin_notification_hub = _AdminNotificationHub()


# Optional test/provider hook so tests can simulate temporary SMTP outages deterministically
_email_sender_override: Optional[Callable[[str, str, str], None]] = None


def set_email_sender_override(fn: Optional[Callable[[str, str, str], None]]) -> None:
    global _email_sender_override
    _email_sender_override = fn


DEFAULT_NOTIFICATION_CONFIG: Dict[str, Any] = {
    "admin_emails": ["Adhyafancygeneralstore@gmail.com"],
    "customer_email_enabled": True,
    "admin_email_enabled": True,
    "admin_popup_enabled": True,
    "customer_popup_enabled": True,
    "whatsapp_enabled": False,
    "sms_enabled": False,
    "browser_notifications_enabled": True,
    "sound_enabled": True,
    "templates": {
        "customer_order_placed": "Thank you for shopping with ADHYA FANCY GENERAL STORE! Your order #{order_number} has been received successfully. You can view your order details and track its status from your account.",
        "admin_new_order": "NEW ORDER RECEIVED: {order_number} from {customer_name} (₹{total_amount}) — {payment_status_label}.",
    },
}


def get_notification_config(db: Session) -> Dict[str, Any]:
    biz = db.execute(select(BusinessSetting)).scalar_one_or_none()
    cfg = dict(DEFAULT_NOTIFICATION_CONFIG)
    if biz and isinstance(biz.customer_support_details, dict):
        saved = biz.customer_support_details.get("notifications")
        if isinstance(saved, dict):
            cfg.update(saved)
            if isinstance(saved.get("templates"), dict):
                cfg["templates"] = {**DEFAULT_NOTIFICATION_CONFIG["templates"], **saved["templates"]}
    if not cfg.get("admin_emails"):
        fallback_email = (biz.business_email if biz and biz.business_email else "Adhyafancygeneralstore@gmail.com")
        cfg["admin_emails"] = [fallback_email]
    return cfg


def format_payment_status_label(order: Order) -> str:
    """Strictly distinguish order placement from verified payment."""
    ps = (order.payment_status or "pending").lower()
    pm = (order.payment_method or "cod").lower()
    if ps == "paid":
        return "Paid (Verified)"
    if ps == "failed":
        return "Payment Failed"
    if ps == "refunded":
        return "Refunded"
    if pm == "cod":
        return "Pending – Cash on Delivery"
    if pm == "upi_qr":
        return "Pending – UPI Verification Required"
    return "Pending Payment"


def _send_smtp_email(to_email: str, subject: str, html_body: str) -> None:
    if _email_sender_override is not None:
        _email_sender_override(to_email, subject, html_body)
        return

    cfg = get_settings()
    if not cfg.SMTP_HOST or not cfg.SMTP_USER or not cfg.SMTP_PASSWORD:
        raise RuntimeError("SMTP provider credentials (SMTP_HOST/SMTP_USER/SMTP_PASSWORD) are not configured.")

    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"] = f"{cfg.APP_NAME} <{cfg.SMTP_FROM_EMAIL or cfg.SMTP_USER}>"
    msg["To"] = to_email
    msg.attach(MIMEText(html_body, "html", "utf-8"))

    with smtplib.SMTP(cfg.SMTP_HOST, cfg.SMTP_PORT, timeout=12) as server:
        if cfg.SMTP_USE_TLS:
            server.starttls()
        server.login(cfg.SMTP_USER, cfg.SMTP_PASSWORD)
        server.sendmail(msg["From"], [to_email], msg.as_string())


def _render_order_email_html(order: Order, heading: str, intro: str, is_admin: bool = False) -> str:
    cfg = get_settings()
    base_url = cfg.STOREFRONT_URL.rstrip("/")
    link = f"{base_url}/admin?tab=orders&order={order.id}" if is_admin else f"{base_url}/account?tab=orders&order={order.id}"
    btn_label = "Open Order in Admin Portal" if is_admin else "Track Your Order"
    addr = order.shipping_address_snapshot or {}
    addr_str = (
        "Physical Store Pickup — #108, Pillappa Building, Yaranadahalli, Karnataka – 560105"
        if order.fulfilment_type == "store_pickup"
        else ", ".join(filter(None, [addr.get("full_name"), addr.get("line1"), addr.get("locality"), addr.get("city"), addr.get("state"), addr.get("pin_code")]))
    )
    rows_html = "".join(
        f"<tr><td style='padding:8px;border-bottom:1px solid #e2e8f0'>{it.product_name} ({it.sku})</td>"
        f"<td style='padding:8px;border-bottom:1px solid #e2e8f0;text-align:center'>{it.quantity}</td>"
        f"<td style='padding:8px;border-bottom:1px solid #e2e8f0;text-align:right'>₹{float(it.line_total):.2f}</td></tr>"
        for it in (order.items or [])
    )
    pay_label = format_payment_status_label(order)
    return f"""
    <div style="font-family:Arial,sans-serif;max-width:620px;margin:0 auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden">
      <div style="background:#102A56;color:#fff;padding:20px 24px">
        <h2 style="margin:0;font-size:18px">ADHYA FANCY GENERAL STORE</h2>
        <p style="margin:4px 0 0;font-size:12px;color:#cbd5e1">#108, Pillappa Building, Yaranadahalli, Karnataka – 560105</p>
      </div>
      <div style="padding:24px;color:#0f172a">
        <h3 style="margin-top:0;color:#2563EB">{heading}</h3>
        <p style="font-size:14px;line-height:1.5">{intro}</p>
        <p style="font-size:13px"><strong>Order ID:</strong> {order.order_number} &nbsp;|&nbsp; <strong>Payment:</strong> {pay_label}</p>
        <table style="width:100%;border-collapse:collapse;font-size:13px;margin:14px 0">
          <thead><tr style="background:#f8fafc"><th style="padding:8px;text-align:left">Product</th><th style="padding:8px">Qty</th><th style="padding:8px;text-align:right">Total</th></tr></thead>
          <tbody>{rows_html}</tbody>
        </table>
        <p style="font-size:13px;margin:4px 0">Subtotal: ₹{float(order.subtotal):.2f} | Delivery: ₹{float(order.delivery_charge):.2f} | <strong>Final Total: ₹{float(order.total_amount):.2f}</strong></p>
        <p style="font-size:13px;margin:10px 0"><strong>Delivery Address:</strong> {addr_str}</p>
        <div style="margin:20px 0"><a href="{link}" style="background:#2563EB;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:bold;font-size:13px">{btn_label}</a></div>
        <p style="font-size:12px;color:#64748b">Support: 7676997703 / 6361076303 | Adhyafancygeneralstore@gmail.com</p>
      </div>
    </div>
    """


def _create_idempotent_notification(
    db: Session,
    *,
    idempotency_key: str,
    user_id: Optional[int],
    recipient_type: str,
    recipient_address: Optional[str],
    order: Optional[Order],
    notification_type: str,
    title: str,
    message: str,
    channel: str,
    metadata: Optional[Dict[str, Any]] = None,
    delivery_status: str = "delivered",
) -> Optional[Notification]:
    existing = db.execute(select(Notification).where(Notification.idempotency_key == idempotency_key)).scalar_one_or_none()
    if existing:
        return None
    n = Notification(
        user_id=user_id,
        recipient_type=recipient_type,
        recipient_address=recipient_address,
        order_id=order.id if order else None,
        order_number=order.order_number if order else None,
        notification_type=notification_type,
        title=title,
        message=message,
        channel=channel,
        is_read=False,
        delivery_status=delivery_status,
        idempotency_key=idempotency_key,
        metadata_json=metadata or {},
        sent_at=datetime.now(timezone.utc) if delivery_status in ("delivered", "sent") else None,
    )
    db.add(n)
    db.flush()
    return n


def dispatch_email_notification(db: Session, notif: Notification, html_body: str) -> Notification:
    """Attempt SMTP email delivery; record sent or failed + retry_count without creating duplicates."""
    if not notif.recipient_address:
        notif.delivery_status = "failed"
        notif.error_message = "Missing recipient email address."
        return notif
    try:
        _send_smtp_email(notif.recipient_address, notif.title, html_body)
        notif.delivery_status = "sent"
        notif.sent_at = datetime.now(timezone.utc)
        notif.error_message = None
    except Exception as exc:
        notif.delivery_status = "failed"
        notif.retry_count = (notif.retry_count or 0) + 1
        notif.error_message = str(exc)[:500]
        logger.warning("Email delivery failed for notification #%s (%s): %s", notif.id, notif.recipient_address, exc)
    return notif


def serialize_notification(n: Notification) -> Dict[str, Any]:
    return {
        "id": n.id,
        "user_id": n.user_id,
        "recipient_type": n.recipient_type,
        "recipient_address": n.recipient_address,
        "order_id": n.order_id,
        "order_number": n.order_number,
        "notification_type": n.notification_type,
        "title": n.title,
        "message": n.message,
        "channel": n.channel,
        "is_read": n.is_read,
        "delivery_status": n.delivery_status,
        "metadata": n.metadata_json or {},
        "sent_at": n.sent_at.isoformat() if n.sent_at else None,
        "retry_count": n.retry_count,
        "error_message": n.error_message,
        "created_at": n.created_at.isoformat() if n.created_at else None,
    }


def _build_order_metadata(order: Order, customer: Optional[User]) -> Dict[str, Any]:
    addr = order.shipping_address_snapshot or {}
    customer_name = (customer.full_name if customer else None) or addr.get("full_name") or "Guest Customer"
    customer_mobile = (customer.mobile if customer else None) or order.guest_phone or addr.get("phone") or ""
    products = [it.product_name for it in (order.items or [])]
    total_qty = sum(int(it.quantity or 0) for it in (order.items or []))
    locality = (
        "Store Pickup (Yaranadahalli)"
        if order.fulfilment_type == "store_pickup"
        else ", ".join(filter(None, [addr.get("locality"), addr.get("city") or "Bengaluru", addr.get("pin_code")]))
    )
    return {
        "order_id": order.id,
        "order_number": order.order_number,
        "customer_name": customer_name,
        "customer_mobile": customer_mobile,
        "products": products[:5],
        "total_quantity": total_qty,
        "total_amount": float(order.total_amount),
        "payment_method": order.payment_method,
        "payment_status": order.payment_status,
        "payment_status_label": format_payment_status_label(order),
        "order_status": order.order_status,
        "delivery_locality": locality,
        "fulfilment_type": order.fulfilment_type,
    }


def trigger_order_placed_notifications(db: Session, order: Order, customer: Optional[User] = None) -> Dict[str, Any]:
    """Trigger Customer + Admin in-app, real-time SSE, and Email notifications after successful order creation."""
    if customer is None and order.user_id:
        customer = db.get(User, order.user_id)
    cfg = get_notification_config(db)
    meta = _build_order_metadata(order, customer)
    pay_label = meta["payment_status_label"]
    cust_email = (customer.email if customer else None) or order.guest_email

    created_ids: List[int] = []

    # 1. Customer In-App Notification
    if order.user_id:
        c_msg = (
            f"Thank you for shopping with ADHYA FANCY GENERAL STORE! Your order #{order.order_number} "
            f"(₹{float(order.total_amount):.2f} · {pay_label}) has been received successfully."
        )
        cn = _create_idempotent_notification(
            db,
            idempotency_key=f"order:{order.id}:order_placed:customer:in_app",
            user_id=order.user_id,
            recipient_type="customer",
            recipient_address=cust_email,
            order=order,
            notification_type="order_placed",
            title=f"Order Confirmed — #{order.order_number}",
            message=c_msg,
            channel="in_app",
            metadata=meta,
            delivery_status="delivered",
        )
        if cn:
            created_ids.append(cn.id)

    # 2. Customer Email Notification
    if cfg.get("customer_email_enabled", True) and cust_email:
        ce = _create_idempotent_notification(
            db,
            idempotency_key=f"order:{order.id}:order_placed:customer:email",
            user_id=order.user_id,
            recipient_type="customer",
            recipient_address=cust_email,
            order=order,
            notification_type="order_placed",
            title=f"Order Confirmation #{order.order_number} — ADHYA FANCY GENERAL STORE",
            message=f"Your order #{order.order_number} for ₹{float(order.total_amount):.2f} ({pay_label}) has been placed.",
            channel="email",
            metadata=meta,
            delivery_status="pending",
        )
        if ce:
            html = _render_order_email_html(
                order,
                heading=f"Your Order #{order.order_number} Has Been Placed!",
                intro=f"Thank you for shopping with ADHYA FANCY GENERAL STORE! Your order #{order.order_number} has been received successfully.",
                is_admin=False,
            )
            dispatch_email_notification(db, ce, html)
            created_ids.append(ce.id)

    # 3. Admin In-App + Real-Time SSE Notification
    admin_title = f"NEW ORDER RECEIVED — {order.order_number}"
    admin_msg = (
        f"Customer: {meta['customer_name']} ({meta['customer_mobile'] or 'N/A'}) · "
        f"Items: {', '.join(meta['products'][:3])} (Qty: {meta['total_quantity']}) · "
        f"Amount: ₹{meta['total_amount']:.2f} · {pay_label} · {meta['delivery_locality']}"
    )
    an = _create_idempotent_notification(
        db,
        idempotency_key=f"order:{order.id}:order_placed:admin:in_app",
        user_id=None,
        recipient_type="admin",
        recipient_address=None,
        order=order,
        notification_type="order_placed",
        title=admin_title,
        message=admin_msg,
        channel="in_app",
        metadata=meta,
        delivery_status="delivered",
    )
    if an:
        created_ids.append(an.id)

    # 4. Admin Email Notification(s)
    if cfg.get("admin_email_enabled", True):
        for admin_email in cfg.get("admin_emails", []):
            ae_clean = str(admin_email).strip()
            if not ae_clean:
                continue
            ae = _create_idempotent_notification(
                db,
                idempotency_key=f"order:{order.id}:order_placed:admin:email:{ae_clean.lower()}",
                user_id=None,
                recipient_type="admin",
                recipient_address=ae_clean,
                order=order,
                notification_type="order_placed",
                title=f"🔔 New Order #{order.order_number} (₹{meta['total_amount']:.2f}) — {meta['customer_name']}",
                message=admin_msg,
                channel="email",
                metadata=meta,
                delivery_status="pending",
            )
            if ae:
                html = _render_order_email_html(
                    order,
                    heading=f"New Order Received: #{order.order_number}",
                    intro=admin_msg,
                    is_admin=True,
                )
                dispatch_email_notification(db, ae, html)
                created_ids.append(ae.id)

    db.commit()

    # Publish real-time SSE event to connected Admin Portal clients after commit
    if an:
        admin_notification_hub.publish({"event": "new_notification", "data": serialize_notification(an)})

    return {"created_notification_ids": created_ids}


STATUS_EVENT_MAP: Dict[str, tuple[str, str, str]] = {
    "payment_success": ("payment_success", "Payment Confirmed", "Your payment for order #{order_number} (₹{total}) has been verified successfully."),
    "payment_failed": ("payment_failed", "Payment Verification Failed", "Payment for order #{order_number} could not be verified. Please retry payment or contact support."),
    "confirmed": ("order_confirmed", "Order Confirmed", "Your order #{order_number} has been confirmed by ADHYA FANCY GENERAL STORE."),
    "processing": ("order_processing", "Order Is Being Prepared", "Your order #{order_number} is now being packed and prepared."),
    "packed": ("order_processing", "Order Packed", "Your order #{order_number} has been packed and is ready for dispatch."),
    "shipped": ("order_shipped", "Order Dispatched", "Great news! Your order #{order_number} has been dispatched."),
    "out_for_delivery": ("order_out_for_delivery", "Out for Delivery", "Your order #{order_number} is out for delivery and arriving soon."),
    "delivered": ("order_delivered", "Order Delivered Successfully", "Your order #{order_number} has been delivered. Thank you for shopping with ADHYA FANCY GENERAL STORE!"),
    "cancelled": ("order_cancelled", "Order Cancelled", "Your order #{order_number} has been cancelled."),
    "refund_initiated": ("refund_initiated", "Refund Initiated", "A refund request for order #{order_number} has been initiated and is under review."),
    "refunded": ("refund_completed", "Refund Completed", "Your refund for order #{order_number} has been processed successfully."),
}


def trigger_order_status_notification(
    db: Session,
    order: Order,
    event_key: str,
    note: Optional[str] = None,
    notify_admin: bool = False,
) -> None:
    """Notify customer (and optionally Admin) for any of the 11 order lifecycle events with idempotency."""
    spec = STATUS_EVENT_MAP.get(event_key.lower())
    if not spec:
        return
    notif_type, title_prefix, msg_tpl = spec
    customer = db.get(User, order.user_id) if order.user_id else None
    cfg = get_notification_config(db)
    meta = _build_order_metadata(order, customer)
    if note:
        meta["note"] = note

    title = f"{title_prefix} — #{order.order_number}"
    msg = msg_tpl.format(order_number=order.order_number, total=f"{float(order.total_amount):.2f}")
    if note:
        msg = f"{msg} ({note})"

    cust_email = (customer.email if customer else None) or order.guest_email

    # Customer in-app
    if order.user_id:
        _create_idempotent_notification(
            db,
            idempotency_key=f"order:{order.id}:{notif_type}:customer:in_app",
            user_id=order.user_id,
            recipient_type="customer",
            recipient_address=cust_email,
            order=order,
            notification_type=notif_type,
            title=title,
            message=msg,
            channel="in_app",
            metadata=meta,
            delivery_status="delivered",
        )

    # Customer email
    if cfg.get("customer_email_enabled", True) and cust_email:
        ce = _create_idempotent_notification(
            db,
            idempotency_key=f"order:{order.id}:{notif_type}:customer:email",
            user_id=order.user_id,
            recipient_type="customer",
            recipient_address=cust_email,
            order=order,
            notification_type=notif_type,
            title=f"{title} — ADHYA FANCY GENERAL STORE",
            message=msg,
            channel="email",
            metadata=meta,
            delivery_status="pending",
        )
        if ce:
            html = _render_order_email_html(order, heading=title, intro=msg, is_admin=False)
            dispatch_email_notification(db, ce, html)

    # Admin alert (cancellations, payment updates, refund requests)
    admin_n = None
    if notify_admin or notif_type in ("order_cancelled", "payment_failed", "payment_success", "refund_initiated"):
        admin_n = _create_idempotent_notification(
            db,
            idempotency_key=f"order:{order.id}:{notif_type}:admin:in_app",
            user_id=None,
            recipient_type="admin",
            recipient_address=None,
            order=order,
            notification_type=notif_type,
            title=f"[Admin] {title}",
            message=f"{meta['customer_name']} · {msg}",
            channel="in_app",
            metadata=meta,
            delivery_status="delivered",
        )

    db.commit()
    if admin_n:
        admin_notification_hub.publish({"event": "new_notification", "data": serialize_notification(admin_n)})
