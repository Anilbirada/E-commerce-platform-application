from datetime import datetime, timedelta, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel
from sqlalchemy import case, func, or_, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.core.deps import get_current_user, get_current_user_optional, record_audit_log, require_permissions, require_roles
from app.core.security import hash_password
from app.models.auth import AuditLog, Role, User, UserRole
from app.models.b2b_support import BulkQuotationRequest, Notification, SupportTicket
from app.models.catalogue import Product
from app.models.commerce import Order, Payment
from app.models.inventory import Inventory
from app.models.services import CustomizationProject, PrintingOrder
from app.models.settings import BusinessSetting

router = APIRouter(tags=["Admin, Analytics, Support & AI"])
settings = get_settings()


# ---------- Admin Dashboard & Analytics (Real DB Queries) ----------

@router.get("/admin/dashboard")
def get_admin_dashboard(
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("dashboard:view")),
):
    now = datetime.now(timezone.utc)
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    week_start = today_start - timedelta(days=7)
    month_start = today_start - timedelta(days=30)

    order_agg = db.execute(
        select(
            func.coalesce(func.sum(case((Order.order_status != "cancelled", Order.total_amount), else_=0)), 0).label("total_rev"),
            func.coalesce(func.sum(case(((Order.created_at >= today_start) & (Order.order_status != "cancelled"), Order.total_amount), else_=0)), 0).label("today_rev"),
            func.coalesce(func.sum(case(((Order.created_at >= week_start) & (Order.order_status != "cancelled"), Order.total_amount), else_=0)), 0).label("weekly_rev"),
            func.coalesce(func.sum(case(((Order.created_at >= month_start) & (Order.order_status != "cancelled"), Order.total_amount), else_=0)), 0).label("monthly_rev"),
            func.coalesce(func.sum(case(((Order.order_type == "b2c") & (Order.order_status != "cancelled"), Order.total_amount), else_=0)), 0).label("retail_rev"),
            func.coalesce(func.sum(case(((Order.order_type == "b2b") & (Order.order_status != "cancelled"), Order.total_amount), else_=0)), 0).label("wholesale_rev"),
            func.count(Order.id).label("total_orders"),
            func.coalesce(func.sum(case((Order.created_at >= today_start, 1), else_=0)), 0).label("todays_orders"),
            func.coalesce(func.sum(case((Order.order_type == "b2c", 1), else_=0)), 0).label("retail_orders"),
            func.coalesce(func.sum(case((Order.order_type == "b2b", 1), else_=0)), 0).label("wholesale_orders"),
            func.coalesce(func.sum(case((Order.order_status.in_(["pending", "confirmed", "processing"]), 1), else_=0)), 0).label("pending_orders"),
            func.coalesce(func.sum(case((Order.order_status == "delivered", 1), else_=0)), 0).label("completed_orders"),
            func.coalesce(func.sum(case((Order.order_status == "cancelled", 1), else_=0)), 0).label("cancelled_orders"),
        )
    ).one()

    total_revenue = order_agg.total_rev
    today_revenue = order_agg.today_rev
    weekly_revenue = order_agg.weekly_rev
    monthly_revenue = order_agg.monthly_rev
    retail_revenue = order_agg.retail_rev
    wholesale_revenue = order_agg.wholesale_rev
    total_orders = order_agg.total_orders or 0
    todays_orders = order_agg.todays_orders or 0
    retail_orders = order_agg.retail_orders or 0
    wholesale_orders = order_agg.wholesale_orders or 0
    pending_orders = order_agg.pending_orders or 0
    completed_orders = order_agg.completed_orders or 0
    cancelled_orders = order_agg.cancelled_orders or 0

    printing_revenue = db.execute(select(func.coalesce(func.sum(PrintingOrder.quoted_amount), 0)).where(PrintingOrder.status != "rejected")).scalar() or 0
    pending_payments = db.execute(select(func.count(Payment.id)).where(Payment.status.in_(["pending_verification", "created"]))).scalar() or 0

    total_customers = db.execute(select(func.count(User.id)).where(User.is_staff == False)).scalar() or 0
    total_products = db.execute(select(func.count(Product.id)).where(Product.status == "active")).scalar() or 0
    low_stock_count = db.execute(select(func.count(Inventory.id)).where((Inventory.quantity_on_hand - Inventory.quantity_reserved) <= Inventory.reorder_level)).scalar() or 0

    printing_jobs = db.execute(select(func.count(PrintingOrder.id))).scalar() or 0
    customization_jobs = db.execute(select(func.count(CustomizationProject.id))).scalar() or 0
    b2b_requests = db.execute(select(func.count(BulkQuotationRequest.id))).scalar() or 0

    recent_orders = db.execute(select(Order).order_by(Order.id.desc()).limit(10)).scalars().all()

    return {
        "revenue": {
            "total": float(total_revenue),
            "today": float(today_revenue),
            "weekly": float(weekly_revenue),
            "monthly": float(monthly_revenue),
            "retail": float(retail_revenue),
            "wholesale": float(wholesale_revenue),
            "printing": float(printing_revenue),
        },
        "orders": {
            "total": total_orders,
            "today": todays_orders,
            "retail": retail_orders,
            "wholesale": wholesale_orders,
            "pending": pending_orders,
            "completed": completed_orders,
            "cancelled": cancelled_orders,
        },
        "payments": {
            "pending_verification": pending_payments,
        },
        "catalogue": {
            "total_products": total_products,
            "low_stock_products": low_stock_count,
        },
        "customers": {
            "total": total_customers,
        },
        "services": {
            "printing_jobs": printing_jobs,
            "customization_jobs": customization_jobs,
            "b2b_requests": b2b_requests,
        },
        "recent_orders": [
            {
                "id": o.id,
                "order_number": o.order_number,
                "total_amount": float(o.total_amount),
                "order_status": o.order_status,
                "payment_status": o.payment_status,
                "created_at": o.created_at,
            }
            for o in recent_orders
        ],
    }


# ---------- Staff & Role Management ----------

class StaffCreate(BaseModel):
    full_name: str
    email: str
    mobile: Optional[str] = None
    password: str
    role_names: List[str]


@router.get("/admin/roles")
def list_roles(db: Session = Depends(get_db), _: User = Depends(require_roles("super_admin", "store_owner"))):
    roles = db.execute(select(Role).order_by(Role.id)).scalars().all()
    return {"roles": [{"id": r.id, "name": r.name, "description": r.description} for r in roles]}


@router.post("/admin/staff", status_code=status.HTTP_201_CREATED)
def create_staff_user(
    payload: StaffCreate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("super_admin", "store_owner")),
):
    if db.execute(select(User).where(User.email == payload.email.lower())).scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Email already in use.")
    user = User(
        full_name=payload.full_name.strip(),
        email=payload.email.lower(),
        mobile=payload.mobile,
        password_hash=hash_password(payload.password),
        is_active=True,
        is_staff=True,
    )
    db.add(user)
    db.flush()
    for rname in payload.role_names:
        role = db.execute(select(Role).where(Role.name == rname)).scalar_one_or_none()
        if role:
            db.add(UserRole(user_id=user.id, role_id=role.id))
    record_audit_log(db, admin.id, "staff.create", "user", str(user.id), {"roles": payload.role_names}, request)
    db.commit()
    return {"id": user.id, "email": user.email, "roles": payload.role_names}


class CustomerClassificationUpdate(BaseModel):
    customer_type: str  # individual | wholesale | business
    is_active: Optional[bool] = None


@router.get("/admin/customers")
def admin_list_customers(
    customer_type: Optional[str] = None,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("customers:view")),
):
    stmt = select(User).where(User.is_staff == False).order_by(User.id.desc())
    if customer_type:
        stmt = stmt.where(User.customer_type == customer_type)
    users = db.execute(stmt).scalars().all()
    results = []
    for u in users:
        order_count = db.execute(select(func.count(Order.id)).where(Order.user_id == u.id)).scalar() or 0
        total_spent = db.execute(
            select(func.coalesce(func.sum(Order.total_amount), 0)).where(Order.user_id == u.id, Order.order_status != "cancelled")
        ).scalar() or 0
        results.append({
            "id": u.id,
            "full_name": u.full_name,
            "email": u.email,
            "mobile": u.mobile,
            "customer_type": u.customer_type,
            "is_active": u.is_active,
            "order_count": order_count,
            "total_spent": float(total_spent),
            "created_at": u.created_at,
        })
    return {"customers": results}


@router.patch("/admin/customers/{user_id}/classification")
def admin_update_customer_classification(
    user_id: int,
    payload: CustomerClassificationUpdate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("customers:manage")),
):
    if payload.customer_type not in ("individual", "wholesale", "business"):
        raise HTTPException(status_code=400, detail="customer_type must be individual, wholesale, or business.")
    cust = db.get(User, user_id)
    if not cust or cust.is_staff:
        raise HTTPException(status_code=404, detail="Customer not found.")
    cust.customer_type = payload.customer_type
    if payload.is_active is not None:
        cust.is_active = payload.is_active
    record_audit_log(db, admin.id, "customer.classify", "user", str(cust.id), payload.model_dump(), request)
    db.commit()
    return {"id": cust.id, "customer_type": cust.customer_type, "is_active": cust.is_active}


@router.get("/admin/audit-logs")
def get_audit_logs(
    limit: int = 50,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("super_admin", "store_owner", "accountant")),
):
    logs = db.execute(select(AuditLog).order_by(AuditLog.id.desc()).limit(limit)).scalars().all()
    return {
        "logs": [
            {
                "id": l.id,
                "actor_user_id": l.actor_user_id,
                "action": l.action,
                "resource_type": l.resource_type,
                "resource_id": l.resource_id,
                "details": l.details,
                "created_at": l.created_at,
            }
            for l in logs
        ]
    }


# ---------- Support Tickets & Notifications ----------

class TicketCreate(BaseModel):
    order_id: Optional[int] = None
    subject: str
    description: str
    priority: str = "normal"


@router.post("/support/tickets", status_code=status.HTTP_201_CREATED)
def create_ticket(payload: TicketCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    import secrets
    t = SupportTicket(
        ticket_number=f"TKT-{secrets.token_hex(4).upper()}",
        user_id=user.id,
        **payload.model_dump(),
    )
    db.add(t)
    db.flush()
    t.ticket_number = f"TKT-{t.id:06d}"
    db.commit()
    return {"id": t.id, "ticket_number": t.ticket_number, "status": t.status}


@router.get("/support/tickets")
def list_my_tickets(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.execute(select(SupportTicket).where(SupportTicket.user_id == user.id).order_by(SupportTicket.id.desc())).scalars().all()
    return {"tickets": [{"id": t.id, "ticket_number": t.ticket_number, "subject": t.subject, "status": t.status} for t in rows]}


@router.get("/notifications")
def list_notifications(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.execute(select(Notification).where(Notification.user_id == user.id).order_by(Notification.id.desc())).scalars().all()
    return {"notifications": [{"id": n.id, "title": n.title, "message": n.message, "is_read": n.is_read, "created_at": n.created_at} for n in rows]}


# ---------- Modular AI Shopping Assistant ----------

class AiChatRequest(BaseModel):
    message: str
    order_number: Optional[str] = None


@router.post("/ai/assistant")
def ai_shopping_assistant(
    payload: AiChatRequest,
    user: Optional[User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db),
):
    setting = db.execute(select(BusinessSetting)).scalar_one_or_none()
    if not settings.AI_ASSISTANT_ENABLED or (setting and not setting.ai_assistant_enabled):
        raise HTTPException(status_code=503, detail="AI Shopping Assistant is currently disabled.")

    query = payload.message.strip()
    lower_q = query.lower()

    # Order status lookup (authenticated ownership verified)
    if payload.order_number or "order" in lower_q and ("status" in lower_q or "track" in lower_q):
        if not user:
            return {
                "reply": "Please sign in to your account so I can securely check your order status.",
                "recommendations": [],
                "grounded": True,
            }
        if payload.order_number:
            order = db.execute(select(Order).where(Order.order_number == payload.order_number.strip(), Order.user_id == user.id)).scalar_one_or_none()
        else:
            order = db.execute(select(Order).where(Order.user_id == user.id).order_by(Order.id.desc())).scalar_one_or_none()
        if not order:
            return {"reply": "I could not find a matching order on your account.", "recommendations": [], "grounded": True}
        return {
            "reply": f"Order {order.order_number} is currently '{order.order_status}' (Payment: {order.payment_status}, Total: ₹{float(order.total_amount):.2f}).",
            "recommendations": [],
            "grounded": True,
        }

    # Retrieval-grounded product search (never invents prices or stock)
    keywords = [w for w in lower_q.split() if len(w) > 2]
    recommendations = []
    if keywords:
        filters = [or_(Product.name.ilike(f"%{kw}%"), Product.short_description.ilike(f"%{kw}%")) for kw in keywords[:4]]
        products = db.execute(select(Product).where(Product.status == "active", or_(*filters)).limit(5)).scalars().all()
        recommendations = [
            {
                "id": p.id,
                "name": p.name,
                "slug": p.slug,
                "selling_price": float(p.selling_price),
            }
            for p in products
        ]

    if recommendations:
        names = ", ".join(f"{r['name']} (₹{r['selling_price']:.2f})" for r in recommendations)
        reply = f"Here are verified products from our catalogue matching your request: {names}."
    else:
        reply = "I can help you find products across our 16 categories, check printing/customization services, or track your orders. Try asking for stationery, bangles, printing, or personalized gifts!"

    return {
        "reply": reply,
        "recommendations": recommendations,
        "grounded": True,
        "ai_provider": settings.AI_PROVIDER if settings.AI_API_KEY else "catalogue_retrieval_fallback",
    }
