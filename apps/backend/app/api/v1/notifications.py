"""
Real-Time Order Notification APIs (Customer + Admin + SSE Stream + Retry Queue + Settings).
"""
import asyncio
import json
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.cache import cache_invalidate_prefix
from app.core.config import get_settings
from app.core.database import get_db
from app.core.deps import get_current_user, record_audit_log, require_permissions
from app.core.notifications import (
    admin_notification_hub,
    dispatch_email_notification,
    get_notification_config,
    serialize_notification,
    _render_order_email_html,
)
from app.models.auth import User
from app.models.b2b_support import Notification
from app.models.commerce import Order
from app.models.settings import BusinessSetting

router = APIRouter(tags=["Real-Time Order Notifications"])


# ---------- Customer Notification Endpoints (Strict Ownership Isolation) ----------

@router.get("/notifications/me")
def list_my_notifications(
    unread_only: bool = False,
    limit: int = Query(50, ge=1, le=200),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = (
        select(Notification)
        .where(
            Notification.user_id == user.id,
            Notification.recipient_type == "customer",
            Notification.channel == "in_app",
        )
        .order_by(Notification.id.desc())
        .limit(limit)
    )
    if unread_only:
        stmt = stmt.where(Notification.is_read == False)  # noqa: E712
    rows = db.execute(stmt).scalars().all()
    unread_count = (
        db.execute(
            select(func.count(Notification.id)).where(
                Notification.user_id == user.id,
                Notification.recipient_type == "customer",
                Notification.channel == "in_app",
                Notification.is_read == False,  # noqa: E712
            )
        ).scalar()
        or 0
    )
    return {
        "unread_count": int(unread_count),
        "notifications": [serialize_notification(n) for n in rows],
    }


@router.patch("/notifications/{notification_id}/read")
def mark_my_notification_read(
    notification_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    n = db.get(Notification, notification_id)
    if not n or n.user_id != user.id or n.recipient_type != "customer":
        raise HTTPException(status_code=404, detail="Notification not found.")
    n.is_read = True
    db.commit()
    return {"id": n.id, "is_read": True}


@router.post("/notifications/read-all")
def mark_all_my_notifications_read(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        select(Notification).where(
            Notification.user_id == user.id,
            Notification.recipient_type == "customer",
            Notification.is_read == False,  # noqa: E712
        )
    ).scalars().all()
    for n in rows:
        n.is_read = True
    db.commit()
    return {"marked_read": len(rows)}


# ---------- Admin Notification Dashboard, SSE Stream, Retry & Settings ----------

@router.get("/admin/notifications")
def admin_list_notifications(
    filter_type: str = Query("all"),  # all | unread | read | new_orders | cancellations | payments | refunds | failed
    search: Optional[str] = None,
    after_id: Optional[int] = None,
    limit: int = Query(60, ge=1, le=200),
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("orders:manage")),
):
    stmt = select(Notification).where(Notification.recipient_type == "admin")
    if after_id is not None:
        stmt = stmt.where(Notification.id > after_id, Notification.channel == "in_app")
    else:
        if filter_type == "unread":
            stmt = stmt.where(Notification.channel == "in_app", Notification.is_read == False)  # noqa: E712
        elif filter_type == "read":
            stmt = stmt.where(Notification.channel == "in_app", Notification.is_read == True)  # noqa: E712
        elif filter_type == "new_orders":
            stmt = stmt.where(Notification.channel == "in_app", Notification.notification_type == "order_placed")
        elif filter_type == "cancellations":
            stmt = stmt.where(Notification.channel == "in_app", Notification.notification_type == "order_cancelled")
        elif filter_type == "payments":
            stmt = stmt.where(Notification.channel == "in_app", Notification.notification_type.in_(["payment_success", "payment_failed"]))
        elif filter_type == "refunds":
            stmt = stmt.where(Notification.channel == "in_app", Notification.notification_type.in_(["refund_initiated", "refund_completed"]))
        elif filter_type == "failed":
            stmt = stmt.where(Notification.delivery_status == "failed")

    if search and search.strip():
        q = f"%{search.strip()}%"
        stmt = stmt.where(or_(Notification.order_number.ilike(q), Notification.title.ilike(q), Notification.message.ilike(q)))

    rows = db.execute(stmt.order_by(Notification.id.desc()).limit(limit)).scalars().all()

    unread_count = (
        db.execute(
            select(func.count(Notification.id)).where(
                Notification.recipient_type == "admin",
                Notification.channel == "in_app",
                Notification.is_read == False,  # noqa: E712
            )
        ).scalar()
        or 0
    )
    failed_count = (
        db.execute(
            select(func.count(Notification.id)).where(
                Notification.delivery_status == "failed",
            )
        ).scalar()
        or 0
    )
    return {
        "unread_count": int(unread_count),
        "failed_delivery_count": int(failed_count),
        "notifications": [serialize_notification(n) for n in rows],
    }


@router.get("/admin/notifications/stream")
async def admin_notification_sse_stream(
    request: Request,
    _: User = Depends(require_permissions("orders:manage")),
):
    """Real-time Server-Sent Events (SSE) stream pushing new Admin order notifications immediately."""
    queue = admin_notification_hub.subscribe()

    async def event_gen():
        try:
            yield f"event: connected\ndata: {json.dumps({'status': 'connected'})}\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    evt = await asyncio.wait_for(queue.get(), timeout=20.0)
                    yield f"event: {evt.get('event', 'new_notification')}\ndata: {json.dumps(evt.get('data', {}))}\n\n"
                except asyncio.TimeoutError:
                    yield ": heartbeat\n\n"
        finally:
            admin_notification_hub.unsubscribe(queue)

    return StreamingResponse(
        event_gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "Connection": "keep-alive", "X-Accel-Buffering": "no"},
    )


@router.patch("/admin/notifications/{notification_id}/read")
def admin_mark_notification_read(
    notification_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("orders:manage")),
):
    n = db.get(Notification, notification_id)
    if not n or n.recipient_type != "admin":
        raise HTTPException(status_code=404, detail="Notification not found.")
    n.is_read = True
    db.commit()
    return {"id": n.id, "is_read": True}


@router.post("/admin/notifications/read-all")
def admin_mark_all_read(
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("orders:manage")),
):
    rows = db.execute(
        select(Notification).where(
            Notification.recipient_type == "admin",
            Notification.channel == "in_app",
            Notification.is_read == False,  # noqa: E712
        )
    ).scalars().all()
    for n in rows:
        n.is_read = True
    db.commit()
    return {"marked_read": len(rows)}


@router.post("/admin/notifications/{notification_id}/retry")
def admin_retry_failed_notification(
    notification_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("orders:manage")),
):
    """Retry a failed email notification without creating duplicate records."""
    n = db.get(Notification, notification_id)
    if not n:
        raise HTTPException(status_code=404, detail="Notification not found.")
    if n.channel != "email":
        raise HTTPException(status_code=400, detail="Only email notifications support SMTP retry.")
    if n.delivery_status == "sent":
        return {"id": n.id, "delivery_status": "sent", "retry_count": n.retry_count}

    order = (
        db.execute(select(Order).options(selectinload(Order.items)).where(Order.id == n.order_id)).scalar_one_or_none()
        if n.order_id
        else None
    )
    html = (
        _render_order_email_html(order, heading=n.title, intro=n.message, is_admin=(n.recipient_type == "admin"))
        if order
        else f"<p>{n.message}</p>"
    )
    dispatch_email_notification(db, n, html)
    db.commit()
    return serialize_notification(n)


@router.get("/admin/notifications/settings")
def get_admin_notification_settings(
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("orders:manage")),
):
    cfg = get_notification_config(db)
    env_cfg = get_settings()
    return {
        "settings": cfg,
        "provider_status": {
            "smtp_configured": bool(env_cfg.SMTP_HOST and env_cfg.SMTP_USER and env_cfg.SMTP_PASSWORD),
            "whatsapp_api_configured": bool(env_cfg.WHATSAPP_API_URL and env_cfg.WHATSAPP_API_TOKEN),
            "sms_api_configured": bool(env_cfg.SMS_API_URL and env_cfg.SMS_API_KEY),
        },
    }


class NotificationSettingsUpdate(BaseModel):
    admin_emails: Optional[List[str]] = None
    customer_email_enabled: Optional[bool] = None
    admin_email_enabled: Optional[bool] = None
    admin_popup_enabled: Optional[bool] = None
    customer_popup_enabled: Optional[bool] = None
    whatsapp_enabled: Optional[bool] = None
    sms_enabled: Optional[bool] = None
    browser_notifications_enabled: Optional[bool] = None
    sound_enabled: Optional[bool] = None
    templates: Optional[Dict[str, str]] = None


@router.patch("/admin/notifications/settings")
def update_admin_notification_settings(
    payload: NotificationSettingsUpdate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("orders:manage")),
):
    biz = db.execute(select(BusinessSetting)).scalar_one_or_none()
    if not biz:
        biz = BusinessSetting()
        db.add(biz)
        db.flush()
    support = dict(biz.customer_support_details or {})
    cur = get_notification_config(db)
    updates = payload.model_dump(exclude_unset=True)
    cur.update(updates)
    support["notifications"] = cur
    biz.customer_support_details = support
    record_audit_log(db, admin.id, "notifications.settings_update", "business_settings", str(biz.id), updates, request)
    db.commit()
    cache_invalidate_prefix("settings:")
    return {"message": "Notification settings updated", "settings": cur}


@router.post("/admin/notifications/test-connection")
def test_notification_providers(
    _: User = Depends(require_permissions("orders:manage")),
):
    """Validate configured SMTP / WhatsApp / SMS provider readiness without exposing secrets."""
    env_cfg = get_settings()
    return {
        "smtp": {
            "configured": bool(env_cfg.SMTP_HOST and env_cfg.SMTP_USER and env_cfg.SMTP_PASSWORD),
            "host": env_cfg.SMTP_HOST or None,
            "port": env_cfg.SMTP_PORT,
            "missing_env_vars": [k for k in ("SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD") if not getattr(env_cfg, k, "")],
        },
        "whatsapp_api": {
            "configured": bool(env_cfg.WHATSAPP_API_URL and env_cfg.WHATSAPP_API_TOKEN),
            "missing_env_vars": [k for k in ("WHATSAPP_API_URL", "WHATSAPP_API_TOKEN") if not getattr(env_cfg, k, "")],
        },
        "sms_api": {
            "configured": bool(env_cfg.SMS_API_URL and env_cfg.SMS_API_KEY),
            "missing_env_vars": [k for k in ("SMS_API_URL", "SMS_API_KEY") if not getattr(env_cfg, k, "")],
        },
    }
