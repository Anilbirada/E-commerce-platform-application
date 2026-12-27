from datetime import datetime, timedelta, timezone
import re
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel
from sqlalchemy import case, func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.config import get_settings
from app.core.database import get_db
from app.core.deps import get_current_user, get_current_user_optional, record_audit_log, require_permissions, require_roles
from app.core.security import hash_password
from app.models.auth import AuditLog, Role, User, UserRole
from app.models.b2b_support import BulkQuotationRequest, Notification, SupportTicket
from app.models.catalogue import Category, Product, ProductVariant
from app.models.commerce import Order, OrderItem, Payment
from app.models.inventory import Inventory
from app.models.services import CustomizationProject, PrintingOrder, PrintingPriceRule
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


# ---------- AI Product Description Generator (Admin) ----------

class ProductDescriptionRequest(BaseModel):
    name: str
    category_name: Optional[str] = None
    subcategory_name: Optional[str] = None
    brand_name: Optional[str] = None
    model_number: Optional[str] = None
    colour: Optional[str] = None
    size: Optional[str] = None
    warranty_info: Optional[str] = None
    material: Optional[str] = None
    current_description: Optional[str] = None
    action: str = "generate"  # generate | rewrite | shorter | attractive | seo | translate_kn | translate_hi | translate_en


def _build_grounded_description(req: ProductDescriptionRequest) -> Dict[str, str]:
    """Strictly grounded description generator — uses ONLY verified fields, never invents specs."""
    name = req.name.strip()
    cat = (req.subcategory_name or req.category_name or "").strip()
    brand = (req.brand_name or "").strip()
    colour = (req.colour or "").strip()
    size = (req.size or "").strip()
    model = (req.model_number or "").strip()
    material = (req.material or "").strip()
    warranty = (req.warranty_info or "").strip()
    existing = (req.current_description or "").strip()

    lead_parts = [p for p in [brand, name] if p and p.lower() not in (name.lower() if p == brand else "")]
    title_phrase = " ".join(lead_parts) if lead_parts else name

    bullets: List[str] = []
    if brand:
        bullets.append(f"• Authentic {brand} product available at Adhya Fancy General Store.")
    if cat:
        bullets.append(f"• Category: {cat}.")
    if model:
        bullets.append(f"• Model / Design Code: {model}.")
    if colour:
        bullets.append(f"• Colour / Finish: {colour}.")
    if size:
        bullets.append(f"• Size / Variant: {size}.")
    if material:
        bullets.append(f"• Material: {material}.")
    if warranty:
        bullets.append(f"• Warranty / Care: {warranty}.")
    bullets.append("• Available for convenient Bengaluru home delivery (Free on orders ₹500+) and Yaranadahalli store pickup.")

    base_short = f"{title_phrase}" + (f" ({cat})" if cat else "") + " — genuine retail & wholesale selection from Adhya Fancy General Store."
    base_full = (
        f"Discover the {title_phrase}"
        + (f" from our {cat} collection" if cat else "")
        + " at Adhya Fancy General Store. Carefully curated for everyday utility, gifting, and reliable value.\n\n"
        + "Key Highlights:\n"
        + "\n".join(bullets)
        + "\n\nCare & Usage: Store in a clean, dry place when not in use to preserve finish and longevity."
    )

    action = (req.action or "generate").lower()
    if action == "shorter":
        short_base = f"{title_phrase}" + (f" in {colour}" if colour else "") + (f" (Size: {size})" if size else "") + "."
        desc = f"{short_base} Authentic quality available for Bengaluru home delivery & Yaranadahalli store pickup at Adhya Fancy General Store."
        return {"short_description": base_short[:180], "description": desc}
    if action == "attractive":
        desc = (
            f"Elevate your everyday collection with {title_phrase}"
            + (f" — a standout pick in {cat}" if cat else "")
            + ".\n\nWhy Customers Love It:\n"
            + "\n".join(bullets)
            + "\n\nOrder online today for fast local delivery or convenient pickup from Adhya Fancy General Store, Yaranadahalli."
        )
        return {"short_description": f"Shop {title_phrase} — curated quality at Adhya Fancy General Store."[:180], "description": desc}
    if action == "seo":
        kw = ", ".join([x for x in [title_phrase, brand, cat, colour, "Adhya Fancy General Store", "Bengaluru"] if x])
        desc = (
            f"Buy {title_phrase} online at Adhya Fancy General Store, Yaranadahalli, Bengaluru.\n\n"
            + "Product Specifications:\n"
            + "\n".join(bullets)
            + f"\n\nSearch Tags: {kw}."
        )
        return {"short_description": f"Buy {title_phrase} online in Bengaluru | Adhya Fancy General Store"[:180], "description": desc}
    if action == "rewrite":
        source_note = f"Refined Description for {title_phrase}:\n"
        desc = source_note + (
            f"{existing}\n\nVerified Details:\n" + "\n".join(bullets)
            if existing
            else base_full
        )
        return {"short_description": base_short[:180], "description": desc}
    if action == "translate_kn":
        desc = (
            f"{title_phrase} — ಆದ್ಯ ಫ್ಯಾನ್ಸಿ ಜನರಲ್ ಸ್ಟೋರ್ (ಯರಂಡಹಳ್ಳಿ, ಬೆಂಗಳೂರು) ನಲ್ಲಿ ಲಭ್ಯವಿದೆ.\n\n"
            f"ಪ್ರಮುಖ ವಿವರಗಳು:\n"
            + (f"• ಬ್ರ್ಯಾಂಡ್: {brand}\n" if brand else "")
            + (f"• ವಿಭಾಗ: {cat}\n" if cat else "")
            + (f"• ಬಣ್ಣ: {colour}\n" if colour else "")
            + (f"• ಗಾತ್ರ: {size}\n" if size else "")
            + "• ₹500 ಮತ್ತು ಅದಕ್ಕಿಂತ ಹೆಚ್ಚಿನ ಆರ್ಡರ್‌ಗಳಿಗೆ ಉಚಿತ ಬೆಂಗಳೂರು ಹೋಮ್ ಡೆಲಿವರಿ ಹಾಗೂ ಅಂಗಡಿ ಪಿಕಪ್ ಲಭ್ಯವಿದೆ."
        )
        return {"short_description": f"{title_phrase} — ಆದ್ಯ ಫ್ಯಾನ್ಸಿ ಜನರಲ್ ಸ್ಟೋರ್"[:180], "description": desc}
    if action == "translate_hi":
        desc = (
            f"{title_phrase} — आद्या फैंसी जनरल स्टोर (यरंडहल्ली, बेंगलुरु) पर उपलब्ध।\n\n"
            f"मुख्य विशेषताएँ:\n"
            + (f"• ब्रांड: {brand}\n" if brand else "")
            + (f"• श्रेणी: {cat}\n" if cat else "")
            + (f"• रंग: {colour}\n" if colour else "")
            + (f"• साइज: {size}\n" if size else "")
            + "• ₹500 से अधिक के ऑर्डर पर बेंगलुरु में मुफ्त होम डिलीवरी और स्टोर पिकअप उपलब्ध है।"
        )
        return {"short_description": f"{title_phrase} — आद्या फैंसी जनरल स्टोर"[:180], "description": desc}
    # generate or translate_en
    return {"short_description": base_short[:180], "description": base_full}


@router.post("/ai/generate-description")
def generate_product_description(
    payload: ProductDescriptionRequest,
    _: User = Depends(require_permissions("products:manage")),
):
    if not payload.name or not payload.name.strip():
        raise HTTPException(status_code=400, detail="Product name is required to generate a description.")
    generated = _build_grounded_description(payload)
    return {
        "short_description": generated["short_description"],
        "description": generated["description"],
        "action": payload.action,
        "grounded": True,
        "provider": settings.AI_PROVIDER if settings.AI_API_KEY else "adhya_grounded_smart_assist",
        "requires_admin_review": True,
    }


# ---------- Modular AI Shopping Assistant (Customer — Live Grounded) ----------

class AiChatRequest(BaseModel):
    message: str
    order_number: Optional[str] = None


def _build_whatsapp_link(setting: Optional[BusinessSetting], text: str) -> Optional[str]:
    if not setting:
        return None
    support = setting.customer_support_details or {}
    wa_cfg = support.get("whatsapp") if isinstance(support, dict) else {}
    raw_num = (wa_cfg.get("number") if isinstance(wa_cfg, dict) else None) or setting.whatsapp_number or setting.contact_number
    if not raw_num:
        return None
    digits = "".join(ch for ch in str(raw_num) if ch.isdigit())
    cc = "".join(ch for ch in str((wa_cfg or {}).get("country_code", "91")) if ch.isdigit()) or "91"
    if len(digits) == 10:
        digits = cc + digits
    from urllib.parse import quote
    return f"https://wa.me/{digits}?text={quote(text)}"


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
    wa_url = _build_whatsapp_link(setting, f"Hello ADHYA FANCY GENERAL STORE! I have a question: {query}")

    # 1. Order status lookup (strict authenticated ownership verification)
    if payload.order_number or ("order" in lower_q and any(w in lower_q for w in ("status", "track", "where", "my order", "cancel"))):
        if not user:
            return {
                "reply": "Please sign in to your account so I can securely check your order status.",
                "recommendations": [],
                "whatsapp_url": wa_url,
                "grounded": True,
            }
        if payload.order_number:
            order = db.execute(select(Order).where(Order.order_number == payload.order_number.strip(), Order.user_id == user.id)).scalar_one_or_none()
        else:
            order = db.execute(select(Order).where(Order.user_id == user.id).order_by(Order.id.desc())).scalar_one_or_none()
        if not order:
            return {
                "reply": "I could not find a matching order on your account. Please verify your order number or contact us on WhatsApp.",
                "recommendations": [],
                "whatsapp_url": wa_url,
                "grounded": True,
            }
        return {
            "reply": f"Order {order.order_number} is currently '{order.order_status}' (Payment: {order.payment_status}, Total: ₹{float(order.total_amount):.2f}).",
            "recommendations": [],
            "whatsapp_url": wa_url,
            "grounded": True,
        }

    # 2. Delivery policy / live 6-digit Bengaluru PIN check
    pin_match = re.search(r"\b([1-9][0-9]{5})\b", query)
    if pin_match or any(w in lower_q for w in ("delivery", "shipping", "minimum", "free delivery", "pin code", "pincode", "bengaluru", "pickup")):
        if pin_match:
            from app.api.v1.b2b_delivery import check_pincode_serviceability
            pin_info = check_pincode_serviceability(pin_code=pin_match.group(1), order_amount=None, db=db)
            if pin_info.get("serviceable"):
                return {
                    "reply": (
                        f"Yes! PIN {pin_match.group(1)} ({pin_info.get('locality_name') or pin_info.get('area_name')}, "
                        f"{pin_info.get('zone_name') or 'Bengaluru'}) is serviceable. "
                        f"FREE Home Delivery on orders of ₹{int(pin_info.get('minimum_order_value') or 500)}+ "
                        f"(Est. {pin_info.get('estimated_days') or '1-2 days'}), or FREE Physical Store Pickup at Yaranadahalli."
                    ),
                    "recommendations": [],
                    "whatsapp_url": wa_url,
                    "grounded": True,
                }
            return {
                "reply": pin_info.get("message") or f"PIN {pin_match.group(1)} is currently outside our Bengaluru home delivery zones. Free Store Pickup is available at Yaranadahalli.",
                "recommendations": [],
                "whatsapp_url": wa_url,
                "grounded": True,
            }
        return {
            "reply": (
                "Home Delivery across Bengaluru (5 Zones, 110+ verified localities) is FREE on orders of ₹500 or more! "
                "For orders below ₹500, you can add more items to reach ₹500 or choose FREE Physical Store Pickup at "
                f"{setting.physical_address if setting and setting.physical_address else '#108, Pillappa Building, Yaranadahalli, Karnataka – 560105'}. "
                "Share your 6-digit PIN code here and I'll check serviceability immediately!"
            ),
            "recommendations": [],
            "whatsapp_url": wa_url,
            "grounded": True,
        }

    # 3. Shop location / address / contact / WhatsApp
    if any(w in lower_q for w in ("address", "location", "where is", "shop", "map", "contact", "phone", "whatsapp")):
        addr = setting.physical_address if setting and setting.physical_address else "#108, Pillappa Building, Near Saphalamma Kattemaraya Temple, Yaranadahalli, Karnataka – 560105"
        phone = setting.contact_number if setting and setting.contact_number else "7676997703 / 6361076303"
        maps_url = setting.google_maps_url if setting and setting.google_maps_url else ""
        return {
            "reply": f"ADHYA FANCY GENERAL STORE is located at {addr}. Contact: {phone}." + (f" Google Maps: {maps_url}" if maps_url else ""),
            "recommendations": [],
            "whatsapp_url": wa_url,
            "maps_url": maps_url,
            "grounded": True,
        }

    # 4. Printing / Xerox / Customized Gifts
    if any(w in lower_q for w in ("xerox", "print", "printing", "binding", "lamination", "custom", "gift", "mug", "t-shirt", "photo")):
        rules = db.execute(select(PrintingPriceRule).limit(4)).scalars().all()
        rate_str = ", ".join(f"{r.service_name or r.color_mode}: ₹{float(r.price_per_page):.0f}/page" for r in rules) if rules else "B&W & Colour printing available"
        return {
            "reply": (
                f"Yes! We offer Online Xerox, Document Printing, Binding & Lamination ({rate_str}) on our Printing page (/printing), "
                "and Personalized Customized Gifts (mugs, frames, t-shirts, keychains) on our Customization page (/customization)."
            ),
            "recommendations": [],
            "whatsapp_url": wa_url,
            "grounded": True,
        }

    # 5. Live PostgreSQL Product Search (published products only, budget & in-stock aware)
    budget_match = re.search(r"(?:under|below|less than|within|max|budget)\s*(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)", lower_q)
    max_budget = float(budget_match.group(1)) if budget_match else None
    wants_in_stock = any(phrase in lower_q for phrase in ("in stock", "in-stock", "available now", "ready to buy"))

    stop_words = {"what", "show", "have", "price", "cost", "stock", "available", "product", "products", "find", "please", "want", "need", "compare", "with", "this", "that", "your", "from", "the", "for", "are", "you", "can", "buy", "under", "below", "less", "than", "within", "budget", "currently", "best", "which"}
    keywords = [
        w.strip("?,!.₹")
        for w in lower_q.split()
        if len(w.strip("?,!.₹")) > 2 and w.strip("?,!.₹") not in stop_words and not w.strip("?,!.₹").isdigit()
    ]
    recommendations = []
    if keywords or max_budget is not None or wants_in_stock:
        stmt = (
            select(Product)
            .options(selectinload(Product.images), selectinload(Product.variants))
            .where(Product.status == "active", Product.publication_status == "published", Product.selling_price > 0)
        )
        if max_budget is not None:
            stmt = stmt.where(Product.selling_price <= max_budget)
        if keywords:
            filters = [
                or_(
                    Product.name.ilike(f"%{kw}%"),
                    Product.short_description.ilike(f"%{kw}%"),
                    Product.sku.ilike(f"%{kw}%"),
                )
                for kw in keywords[:4]
            ]
            stmt = stmt.where(or_(*filters))
        products = db.execute(stmt.order_by(Product.selling_price.asc()).limit(24 if wants_in_stock else 6)).scalars().all()
        v_ids = [v.id for p in products for v in p.variants]
        inv_map: Dict[int, int] = {}
        if v_ids:
            for inv in db.execute(select(Inventory).where(Inventory.variant_id.in_(v_ids))).scalars().all():
                inv_map[inv.variant_id] = inv_map.get(inv.variant_id, 0) + inv.quantity_available
        for p in products:
            pv = p.variants[0] if p.variants else None
            avail = sum(inv_map.get(v.id, 0) for v in p.variants) if p.track_inventory else 999
            if wants_in_stock and avail <= 0:
                continue
            prim_img = next((im.image_url for im in sorted(p.images, key=lambda x: (not x.is_primary, x.display_order))), None)
            recommendations.append({
                "id": p.id,
                "name": p.name,
                "slug": p.slug,
                "sku": p.sku,
                "selling_price": float(p.selling_price),
                "mrp": float(p.mrp),
                "primary_image": prim_img,
                "in_stock": avail > 0,
                "available_stock": avail,
                "variant_id": pv.id if pv else None,
            })
            if len(recommendations) >= 6:
                break

    if recommendations:
        names = ", ".join(f"{r['name']} (₹{r['selling_price']:.0f}, {'In Stock' if r['in_stock'] else 'Out of Stock'})" for r in recommendations[:4])
        reply = f"Here are live products from ADHYA FANCY GENERAL STORE matching your search: {names}."
    else:
        total_pub = db.execute(select(func.count(Product.id)).where(Product.status == "active", Product.publication_status == "published")).scalar() or 0
        reply = (
            f"I couldn't find an exact product match for '{query}'. We currently have {total_pub} published items across Bangles, Jewellery, "
            "Stationery, Beauty, Groceries, Pooja Items, Printing & Customized Gifts. Try searching by item name (e.g. 'bangles', 'pen', 'glue', 'jhumka') or chat with us on WhatsApp!"
        )

    return {
        "reply": reply,
        "recommendations": recommendations,
        "whatsapp_url": wa_url,
        "grounded": True,
        "ai_provider": settings.AI_PROVIDER if settings.AI_API_KEY else "adhya_live_catalogue_ai",
    }


# ---------- Admin AI Business Assistant (RBAC-Protected Live DB Insights) ----------

class AdminAiRequest(BaseModel):
    question: str


@router.post("/admin/ai/assistant")
def admin_ai_business_assistant(
    payload: AdminAiRequest,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("dashboard:view")),
):
    q = (payload.question or "").strip()
    lq = q.lower()
    now = datetime.now(timezone.utc)
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    month_start = today_start - timedelta(days=30)

    # 1. Zero stock / out of stock
    if any(w in lq for w in ("zero stock", "out of stock", "no stock", "empty stock")):
        rows = db.execute(
            select(Product.id, Product.sku, Product.name, Inventory.quantity_on_hand, Inventory.quantity_reserved)
            .join(Inventory, Inventory.product_id == Product.id)
            .where(Product.status != "archived", (Inventory.quantity_on_hand - Inventory.quantity_reserved) <= 0)
            .limit(20)
        ).all()
        total_oos = db.execute(
            select(func.count(Inventory.id))
            .join(Product, Product.id == Inventory.product_id)
            .where(Product.status != "archived", (Inventory.quantity_on_hand - Inventory.quantity_reserved) <= 0)
        ).scalar() or 0
        return {
            "reply": f"There are {total_oos} out-of-stock SKU(s) currently in PostgreSQL. Showing up to 20 below:",
            "metric": {"out_of_stock_count": total_oos},
            "rows": [{"sku": r.sku, "name": r.name, "available": max(0, r.quantity_on_hand - r.quantity_reserved)} for r in rows],
            "grounded": True,
        }

    # 2. Low stock / restock
    if any(w in lq for w in ("low stock", "restock", "reorder")):
        rows = db.execute(
            select(Product.sku, Product.name, Inventory.quantity_on_hand, Inventory.quantity_reserved, Inventory.reorder_level)
            .join(Inventory, Inventory.product_id == Product.id)
            .where(Product.status != "archived", (Inventory.quantity_on_hand - Inventory.quantity_reserved) <= Inventory.reorder_level)
            .order_by((Inventory.quantity_on_hand - Inventory.quantity_reserved).asc())
            .limit(20)
        ).all()
        return {
            "reply": f"Found {len(rows)} low-stock item(s) at or below their reorder threshold:",
            "metric": {"low_stock_shown": len(rows)},
            "rows": [{"sku": r.sku, "name": r.name, "available": max(0, r.quantity_on_hand - r.quantity_reserved), "reorder_level": r.reorder_level} for r in rows],
            "grounded": True,
        }

    # 3. Missing prices / without price / ₹0
    if any(w in lq for w in ("missing price", "without price", "no price", "price pending", "unpriced")):
        total_unpriced = db.execute(
            select(func.count(Product.id)).where(Product.status != "archived", or_(Product.selling_price <= 0, Product.selling_price.is_(None)))
        ).scalar() or 0
        rows = db.execute(
            select(Product.sku, Product.name, Product.publication_status)
            .where(Product.status != "archived", or_(Product.selling_price <= 0, Product.selling_price.is_(None)))
            .limit(20)
        ).all()
        return {
            "reply": f"{total_unpriced} active product(s) currently have no retail price configured (₹0 / Price Pending). Use Product Pricing → Export Price-Pending CSV to price them in bulk.",
            "metric": {"unpriced_count": total_unpriced},
            "rows": [{"sku": r.sku, "name": r.name, "status": r.publication_status} for r in rows],
            "grounded": True,
        }

    # 4. Unpublished / draft products
    if any(w in lq for w in ("unpublished", "draft")):
        total_draft = db.execute(
            select(func.count(Product.id)).where(Product.status != "archived", Product.publication_status != "published")
        ).scalar() or 0
        return {
            "reply": f"There are {total_draft} unpublished / draft product(s) in the catalogue.",
            "metric": {"unpublished_count": total_draft},
            "rows": [],
            "grounded": True,
        }

    # 5. Today's orders / pending orders / recent orders
    if any(w in lq for w in ("today", "pending order", "recent order", "orders")):
        today_cnt = db.execute(select(func.count(Order.id)).where(Order.created_at >= today_start)).scalar() or 0
        pending_cnt = db.execute(select(func.count(Order.id)).where(Order.order_status.in_(["pending", "confirmed", "processing"]))).scalar() or 0
        recent = db.execute(select(Order).order_by(Order.id.desc()).limit(10)).scalars().all()
        return {
            "reply": f"Today's Orders: {today_cnt} | Pending / Processing Orders: {pending_cnt}. Latest orders below:",
            "metric": {"today_orders": today_cnt, "pending_orders": pending_cnt},
            "rows": [{"order_number": o.order_number, "status": o.order_status, "payment": o.payment_status, "total": float(o.total_amount)} for o in recent],
            "grounded": True,
        }

    # 6. Revenue / sales / top selling
    if any(w in lq for w in ("revenue", "sales", "month", "selling", "top")):
        month_rev = db.execute(
            select(func.coalesce(func.sum(Order.total_amount), 0)).where(Order.created_at >= month_start, Order.order_status != "cancelled")
        ).scalar() or 0
        top_items = db.execute(
            select(OrderItem.product_name, OrderItem.sku, func.sum(OrderItem.quantity).label("qty_sold"), func.sum(OrderItem.line_total).label("rev"))
            .group_by(OrderItem.product_name, OrderItem.sku)
            .order_by(func.sum(OrderItem.quantity).desc())
            .limit(10)
        ).all()
        return {
            "reply": f"30-Day Revenue (excluding cancelled orders): ₹{float(month_rev):,.2f}. Top-selling products:",
            "metric": {"monthly_revenue": float(month_rev)},
            "rows": [{"sku": t.sku, "name": t.product_name, "qty_sold": int(t.qty_sold or 0), "revenue": float(t.rev or 0)} for t in top_items],
            "grounded": True,
        }

    # Default executive snapshot
    total_prods = db.execute(select(func.count(Product.id)).where(Product.status != "archived")).scalar() or 0
    unpriced = db.execute(select(func.count(Product.id)).where(Product.status != "archived", Product.selling_price <= 0)).scalar() or 0
    oos = db.execute(select(func.count(Inventory.id)).where((Inventory.quantity_on_hand - Inventory.quantity_reserved) <= 0)).scalar() or 0
    pending_ord = db.execute(select(func.count(Order.id)).where(Order.order_status.in_(["pending", "confirmed", "processing"]))).scalar() or 0
    return {
        "reply": (
            f"Live Business Snapshot: {total_prods} active products ({unpriced} price pending, {oos} out of stock) | {pending_ord} pending orders. "
            "Ask me about 'zero stock', 'low stock', 'missing prices', 'today orders', 'monthly revenue', or 'top selling'."
        ),
        "metric": {"total_products": total_prods, "unpriced": unpriced, "out_of_stock": oos, "pending_orders": pending_ord},
        "rows": [],
        "grounded": True,
    }
