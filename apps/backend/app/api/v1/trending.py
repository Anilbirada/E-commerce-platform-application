from datetime import datetime, timedelta, timezone
from decimal import Decimal
import hashlib
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.api.v1.catalogue import _can_view_wholesale, _get_stock_map, _serialize_product
from app.core.cache import cache_get, cache_invalidate_prefix, cache_set
from app.core.database import get_db
from app.core.deps import get_current_user_optional, record_audit_log, require_permissions
from app.models.auth import User
from app.models.catalogue import Category, Product, ProductVariant
from app.models.commerce import CartItem, Order, OrderItem
from app.models.customer import WishlistItem
from app.models.inventory import Inventory, StockLocation, StockMovement
from app.models.trending import ProductEngagementEvent, TrendingConfig, TrendingCuratedItem

router = APIRouter(tags=["Trending Products"])

BOT_UA_TOKENS = (
    "bot",
    "crawler",
    "spider",
    "scrapy",
    "curl",
    "wget",
    "python-requests",
    "headless",
    "lighthouse",
    "pagespeed",
    "slurp",
    "bingpreview",
    "facebookexternalhit",
)

EXCLUDED_ORDER_STATUSES = {"cancelled", "refunded", "failed"}


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _get_or_create_config(db: Session) -> TrendingConfig:
    cfg = db.execute(select(TrendingConfig).order_by(TrendingConfig.id.asc())).scalars().first()
    if not cfg:
        cfg = TrendingConfig(
            mode="hybrid",
            homepage_enabled=True,
            display_limit=30,
            default_period="month",
            section_title="Trending Products",
            section_subtitle="Discover popular products, customer favourites and the latest picks from ADHYA FANCY GENERAL STORE.",
        )
        db.add(cfg)
        db.commit()
        db.refresh(cfg)
    return cfg


def _period_cutoff(period: str) -> Optional[datetime]:
    now = _utcnow()
    if period == "today":
        return now - timedelta(hours=24)
    if period == "week":
        return now - timedelta(days=7)
    if period == "month":
        return now - timedelta(days=30)
    return None


def _is_eligible_purchasable(prod: Product, stock_map: Dict[int, int]) -> bool:
    if prod.status != "active" or prod.publication_status != "published":
        return False
    if prod.selling_price is None or prod.selling_price <= 0:
        return False
    active_variants = [v for v in (prod.variants or []) if v.is_active and v.selling_price is not None and v.selling_price > 0]
    if not active_variants:
        return False
    if not prod.images:
        return False
    if prod.track_inventory:
        avail = sum(stock_map.get(v.id, 0) for v in active_variants)
        if avail <= 0:
            return False
    return True


def _collect_activity_metrics(db: Session, product_ids: List[int], period: str) -> Dict[int, Dict[str, Any]]:
    if not product_ids:
        return {}
    cutoff = _period_cutoff(period)
    metrics: Dict[int, Dict[str, Any]] = {
        pid: {
            "completed_units": 0,
            "unique_buyers": 0,
            "cart_adds": 0,
            "wishlist_count": 0,
            "view_count": 0,
            "trending_score": 0.0,
        }
        for pid in product_ids
    }

    # 1. Completed order quantities & unique buyers (excluding cancelled/refunded/failed)
    order_stmt = (
        select(
            OrderItem.product_id,
            func.coalesce(func.sum(OrderItem.quantity), 0),
            func.count(func.distinct(func.coalesce(Order.user_id, Order.id))),
        )
        .join(Order, Order.id == OrderItem.order_id)
        .where(
            OrderItem.product_id.in_(product_ids),
            Order.order_status.notin_(EXCLUDED_ORDER_STATUSES),
            Order.payment_status != "failed",
        )
        .group_by(OrderItem.product_id)
    )
    if cutoff is not None:
        order_stmt = order_stmt.where(Order.created_at >= cutoff)
    for pid, qty, buyers in db.execute(order_stmt).all():
        if pid in metrics:
            metrics[pid]["completed_units"] = int(qty or 0)
            metrics[pid]["unique_buyers"] = int(buyers or 0)

    # 2. Active cart additions
    cart_stmt = (
        select(CartItem.product_id, func.coalesce(func.sum(CartItem.quantity), 0))
        .where(CartItem.product_id.in_(product_ids), CartItem.saved_for_later == False)
        .group_by(CartItem.product_id)
    )
    for pid, cqty in db.execute(cart_stmt).all():
        if pid in metrics:
            metrics[pid]["cart_adds"] += int(cqty or 0)

    # 3. Wishlist saves
    wl_stmt = (
        select(WishlistItem.product_id, func.count(WishlistItem.id))
        .where(WishlistItem.product_id.in_(product_ids))
        .group_by(WishlistItem.product_id)
    )
    for pid, wcnt in db.execute(wl_stmt).all():
        if pid in metrics:
            metrics[pid]["wishlist_count"] = int(wcnt or 0)

    # 4. Deduplicated engagement events (views & cart_add events)
    eng_stmt = (
        select(
            ProductEngagementEvent.product_id,
            ProductEngagementEvent.event_type,
            func.count(ProductEngagementEvent.id),
        )
        .where(ProductEngagementEvent.product_id.in_(product_ids))
        .group_by(ProductEngagementEvent.product_id, ProductEngagementEvent.event_type)
    )
    if cutoff is not None:
        eng_stmt = eng_stmt.where(ProductEngagementEvent.created_at >= cutoff)
    for pid, ev_type, cnt in db.execute(eng_stmt).all():
        if pid not in metrics:
            continue
        if ev_type == "view":
            metrics[pid]["view_count"] = int(cnt or 0)
        elif ev_type == "cart_add":
            metrics[pid]["cart_adds"] += int(cnt or 0)

    return metrics


def _compute_score(m: Dict[str, Any], created_at: Optional[datetime]) -> float:
    """
    Explainable weighted trending score:
    - Completed units sold: 10.0 pts each (highest weight — real revenue)
    - Unique verified buyers: 15.0 pts each (broad demand)
    - Cart additions: 4.0 pts each (purchase intent)
    - Wishlist saves: 3.0 pts each (customer favourite signal)
    - Deduplicated views: 0.5 pts each (discovery signal, capped impact)
    - Recency boost (added in last 14 days): +2.0 pts
    """
    score = (
        m["completed_units"] * 10.0
        + m["unique_buyers"] * 15.0
        + m["cart_adds"] * 4.0
        + m["wishlist_count"] * 3.0
        + min(m["view_count"], 500) * 0.5
    )
    if created_at is not None:
        age_days = (_utcnow() - _as_utc(created_at)).total_seconds() / 86400.0
        if age_days <= 14:
            score += 2.0
    return round(score, 2)


def _active_curated_map(db: Session) -> Dict[int, TrendingCuratedItem]:
    now = _utcnow()
    rows = db.execute(
        select(TrendingCuratedItem)
        .where(TrendingCuratedItem.is_active == True)
        .order_by(TrendingCuratedItem.priority.asc(), TrendingCuratedItem.id.asc())
    ).scalars().all()
    active: Dict[int, TrendingCuratedItem] = {}
    for item in rows:
        sd = _as_utc(item.start_date)
        ed = _as_utc(item.end_date)
        if sd and now < sd:
            continue
        if ed and now > ed:
            continue
        active[item.product_id] = item
    return active


@router.post("/products/{product_id}/track-view", status_code=status.HTTP_200_OK)
def track_product_view(
    product_id: int,
    request: Request,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Record a deduplicated, bot-filtered product view event (max 1 per session per 6 hours)."""
    ua = (request.headers.get("user-agent") or "").lower()
    if any(tok in ua for tok in BOT_UA_TOKENS):
        return {"tracked": False, "reason": "bot_filtered"}

    prod = db.get(Product, product_id)
    if not prod or prod.status != "active" or prod.publication_status != "published":
        return {"tracked": False, "reason": "not_published"}

    client_ip = request.headers.get("x-forwarded-for", "").split(",")[0].strip() or (
        request.client.host if request.client else "unknown"
    )
    identity = f"u:{current_user.id}" if current_user else f"ip:{client_ip}|ua:{ua[:120]}"
    session_hash = hashlib.sha256(identity.encode("utf-8")).hexdigest()[:48]

    window_start = _utcnow() - timedelta(hours=6)
    existing = db.execute(
        select(ProductEngagementEvent.id).where(
            ProductEngagementEvent.product_id == product_id,
            ProductEngagementEvent.event_type == "view",
            ProductEngagementEvent.session_hash == session_hash,
            ProductEngagementEvent.created_at >= window_start,
        )
    ).first()
    if existing:
        return {"tracked": False, "reason": "deduplicated"}

    db.add(
        ProductEngagementEvent(
            product_id=product_id,
            event_type="view",
            session_hash=session_hash,
            user_id=current_user.id if current_user else None,
        )
    )
    db.commit()
    return {"tracked": True}


@router.get("/trending-products")
def list_trending_products(
    period: Optional[str] = Query(default=None, pattern="^(today|week|month|all)$"),
    sort: str = Query(default="trending", pattern="^(trending|most_purchased|most_viewed|favourites|newest|price_asc|price_desc)$"),
    category_slug: Optional[str] = None,
    q: Optional[str] = None,
    in_stock_only: bool = True,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=30, ge=1, le=60),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    cfg = _get_or_create_config(db)
    eff_period = period or cfg.default_period or "month"
    include_wholesale = _can_view_wholesale(current_user)
    is_staff = bool(current_user and current_user.is_staff)

    cache_key = None
    if not include_wholesale and not is_staff:
        cache_key = f"trending:public:{eff_period}:{sort}:{category_slug}:{q}:{in_stock_only}:{page}:{page_size}"
        cached = cache_get(cache_key)
        if cached is not None:
            return cached

    # Load all active published products with relations in 1 batched query
    all_published = db.execute(
        select(Product)
        .options(
            selectinload(Product.category),
            selectinload(Product.brand),
            selectinload(Product.images),
            selectinload(Product.variants),
        )
        .where(Product.status == "active", Product.publication_status == "published")
    ).scalars().all()

    all_v_ids = [v.id for p in all_published for v in p.variants]
    stock_map = _get_stock_map(db, all_v_ids)

    # Exact global eligibility statistics (never fabricated)
    total_published = len(all_published)
    total_verified_price = sum(1 for p in all_published if p.selling_price is not None and p.selling_price > 0)
    total_in_stock = sum(
        1 for p in all_published
        if (not p.track_inventory) or sum(stock_map.get(v.id, 0) for v in p.variants) > 0
    )
    eligible_ids = {p.id for p in all_published if _is_eligible_purchasable(p, stock_map)}
    total_eligible = len(eligible_ids)

    # Category filter resolution
    cat_filter_ids: Optional[set[int]] = None
    if category_slug:
        cat = db.execute(select(Category).where(Category.slug == category_slug)).scalar_one_or_none()
        if cat:
            sub_ids = list(db.execute(select(Category.id).where(Category.parent_id == cat.id)).scalars().all())
            cat_filter_ids = {cat.id, *sub_ids}
        else:
            cat_filter_ids = set()

    q_lower = (q or "").strip().lower()
    candidates: List[Product] = []
    for p in all_published:
        if in_stock_only and p.id not in eligible_ids:
            continue
        if not in_stock_only and (p.selling_price is None or p.selling_price <= 0):
            continue
        if cat_filter_ids is not None and p.category_id not in cat_filter_ids:
            continue
        if q_lower:
            haystack = " ".join(
                filter(
                    None,
                    [
                        p.name,
                        p.sku,
                        p.short_description,
                        p.brand.name if p.brand else None,
                        p.category.name if p.category else None,
                    ],
                )
            ).lower()
            if q_lower not in haystack:
                continue
        candidates.append(p)

    cand_ids = [p.id for p in candidates]
    metrics_map = _collect_activity_metrics(db, cand_ids, eff_period)
    curated_map = _active_curated_map(db)

    scored_rows: List[tuple[Product, Dict[str, Any], Optional[TrendingCuratedItem]]] = []
    for p in candidates:
        m = metrics_map.get(p.id, {"completed_units": 0, "unique_buyers": 0, "cart_adds": 0, "wishlist_count": 0, "view_count": 0})
        m["trending_score"] = _compute_score(m, p.created_at)
        cur = curated_map.get(p.id)
        scored_rows.append((p, m, cur))

    # Separate Admin-curated vs Auto-ranked
    if cfg.mode == "curated":
        curated_rows = [r for r in scored_rows if r[2] is not None]
        curated_rows.sort(key=lambda r: (r[2].priority, -r[1]["trending_score"], -r[0].id))
        ordered_rows = curated_rows
    elif cfg.mode == "auto":
        ordered_rows = list(scored_rows)
    else:  # hybrid: curated first (when sort == trending), then auto-ranked
        curated_rows = [r for r in scored_rows if r[2] is not None]
        curated_rows.sort(key=lambda r: (r[2].priority, -r[1]["trending_score"], -r[0].id))
        auto_rows = [r for r in scored_rows if r[2] is None]
        ordered_rows = curated_rows + auto_rows

    def _sort_key(row: tuple[Product, Dict[str, Any], Optional[TrendingCuratedItem]]):
        p, m, cur = row
        if sort == "most_purchased":
            return (-m["completed_units"], -m["unique_buyers"], -m["trending_score"], -p.id)
        if sort == "most_viewed":
            return (-m["view_count"], -m["trending_score"], -p.id)
        if sort == "favourites":
            return (-m["wishlist_count"], -m["completed_units"], -m["trending_score"], -p.id)
        if sort == "newest":
            return (-(p.created_at.timestamp() if p.created_at else 0), -p.id)
        if sort == "price_asc":
            return (float(p.selling_price or 0), -p.id)
        if sort == "price_desc":
            return (-float(p.selling_price or 0), -p.id)
        # Default "trending": in hybrid mode keep curated priority first, then score
        if cfg.mode == "hybrid" and cur is not None:
            return (0, cur.priority, -m["trending_score"], -p.id)
        return (1, -m["trending_score"], -m["completed_units"], -p.id)

    ordered_rows.sort(key=_sort_key)

    total = len(ordered_rows)
    start = (page - 1) * page_size
    page_rows = ordered_rows[start : start + page_size]

    serialized_items: List[Dict[str, Any]] = []
    curated_serialized: List[Dict[str, Any]] = []
    auto_serialized: List[Dict[str, Any]] = []

    for idx, (p, m, cur) in enumerate(page_rows, start=start + 1):
        data = _serialize_product(p, stock_map, include_wholesale=include_wholesale, include_cost=is_staff)
        # Genuine badge logic: never fabricate popularity
        badge = None
        if cur is not None and cur.is_featured:
            badge = "Featured Pick"
        elif m["completed_units"] >= 3:
            badge = "Bestseller"
        elif m["trending_score"] >= 5.0:
            badge = "Trending"
        elif cur is not None and cur.is_trending:
            badge = "Store Pick"

        data["trending_meta"] = {
            "rank": idx,
            "source": "curated" if cur is not None else "automatic",
            "badge": badge,
            "is_eligible_purchasable": p.id in eligible_ids,
            "completed_units": m["completed_units"],
            "unique_buyers": m["unique_buyers"],
            "wishlist_count": m["wishlist_count"],
            "view_count": m["view_count"],
            "trending_score": m["trending_score"],
            "curated_priority": cur.priority if cur else None,
        }
        serialized_items.append(data)
        if cur is not None:
            curated_serialized.append(data)
        else:
            auto_serialized.append(data)

    result = {
        "config": {
            "mode": cfg.mode,
            "homepage_enabled": cfg.homepage_enabled,
            "display_limit": cfg.display_limit,
            "default_period": cfg.default_period,
            "section_title": cfg.section_title,
            "section_subtitle": cfg.section_subtitle,
        },
        "period": eff_period,
        "sort": sort,
        "items": serialized_items,
        "curated_items": curated_serialized,
        "auto_items": auto_serialized,
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": max(1, (total + page_size - 1) // page_size),
        "eligibility_summary": {
            "total_published": total_published,
            "total_verified_price": total_verified_price,
            "total_in_stock": total_in_stock,
            "total_eligible": total_eligible,
            "target_minimum": max(30, cfg.display_limit),
            "needs_admin_action": max(0, total_published - total_eligible),
            "shortfall": max(0, max(30, cfg.display_limit) - total_eligible),
        },
    }
    if cache_key:
        cache_set(cache_key, result, ttl_seconds=30)
    return result


# ---------- Admin Trending Products Management ----------

class TrendingConfigUpdate(BaseModel):
    mode: Optional[str] = Field(default=None, pattern="^(auto|curated|hybrid)$")
    homepage_enabled: Optional[bool] = None
    display_limit: Optional[int] = Field(default=None, ge=1, le=60)
    default_period: Optional[str] = Field(default=None, pattern="^(today|week|month|all)$")
    section_title: Optional[str] = Field(default=None, min_length=2, max_length=160)
    section_subtitle: Optional[str] = Field(default=None, min_length=2, max_length=320)


class CuratedItemUpsert(BaseModel):
    product_id: int
    is_featured: bool = True
    is_trending: bool = True
    priority: int = Field(default=100, ge=1, le=9999)
    start_date: Optional[datetime] = None
    end_date: Optional[datetime] = None
    is_active: bool = True


class ReorderRequest(BaseModel):
    product_ids: List[int] = Field(min_length=1)


class QuickStockPriceUpdate(BaseModel):
    product_id: int
    quantity_on_hand: int = Field(ge=0, le=100000)
    selling_price: Optional[Decimal] = Field(default=None, gt=0)
    mrp: Optional[Decimal] = Field(default=None, gt=0)
    publish: bool = True


@router.get("/admin/trending/overview")
def admin_trending_overview(
    period: str = Query(default="month", pattern="^(today|week|month|all)$"),
    action_page: int = Query(default=1, ge=1),
    action_page_size: int = Query(default=25, ge=5, le=100),
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    cfg = _get_or_create_config(db)
    all_prods = db.execute(
        select(Product)
        .options(
            selectinload(Product.category),
            selectinload(Product.brand),
            selectinload(Product.images),
            selectinload(Product.variants),
        )
        .where(Product.status == "active")
        .order_by(Product.id.desc())
    ).scalars().all()

    v_ids = [v.id for p in all_prods for v in p.variants]
    stock_map = _get_stock_map(db, v_ids)
    published = [p for p in all_prods if p.publication_status == "published"]
    eligible = [p for p in published if _is_eligible_purchasable(p, stock_map)]
    eligible_ids = {p.id for p in eligible}

    metrics_map = _collect_activity_metrics(db, [p.id for p in published], period)
    for p in published:
        m = metrics_map.get(p.id)
        if m is not None:
            m["trending_score"] = _compute_score(m, p.created_at)

    curated_rows = db.execute(
        select(TrendingCuratedItem).order_by(TrendingCuratedItem.priority.asc(), TrendingCuratedItem.id.asc())
    ).scalars().all()
    prod_by_id = {p.id: p for p in all_prods}

    curated_list = []
    for cur in curated_rows:
        p = prod_by_id.get(cur.product_id)
        if not p:
            continue
        m = metrics_map.get(p.id, {"completed_units": 0, "unique_buyers": 0, "cart_adds": 0, "wishlist_count": 0, "view_count": 0, "trending_score": 0.0})
        avail = sum(stock_map.get(v.id, 0) for v in p.variants)
        curated_list.append({
            "id": cur.id,
            "product_id": p.id,
            "name": p.name,
            "sku": p.sku,
            "slug": p.slug,
            "selling_price": float(p.selling_price or 0),
            "available_stock": avail,
            "is_eligible": p.id in eligible_ids,
            "is_featured": cur.is_featured,
            "is_trending": cur.is_trending,
            "priority": cur.priority,
            "start_date": cur.start_date.isoformat() if cur.start_date else None,
            "end_date": cur.end_date.isoformat() if cur.end_date else None,
            "is_active": cur.is_active,
            "metrics": m,
        })

    auto_ranked = sorted(
        eligible,
        key=lambda p: (
            -(metrics_map.get(p.id, {}).get("trending_score", 0.0)),
            -(metrics_map.get(p.id, {}).get("completed_units", 0)),
            -p.id,
        ),
    )[:50]

    auto_list = []
    for p in auto_ranked:
        avail = sum(stock_map.get(v.id, 0) for v in p.variants)
        auto_list.append({
            "product_id": p.id,
            "name": p.name,
            "sku": p.sku,
            "slug": p.slug,
            "category_name": p.category.name if p.category else None,
            "selling_price": float(p.selling_price or 0),
            "mrp": float(p.mrp or 0),
            "available_stock": avail,
            "image_url": p.images[0].image_url if p.images else None,
            "metrics": metrics_map.get(p.id, {}),
        })

    # Products needing price or stock action so Admin can bring >= 30 eligible products live
    needing_action = []
    for p in all_prods:
        if p.id in eligible_ids:
            continue
        avail = sum(stock_map.get(v.id, 0) for v in p.variants)
        reasons = []
        if p.publication_status != "published":
            reasons.append("Unpublished draft")
        if p.selling_price is None or p.selling_price <= 0:
            reasons.append("Missing selling price")
        if p.track_inventory and avail <= 0:
            reasons.append("Zero stock")
        if not p.images:
            reasons.append("Missing image")
        needing_action.append({
            "product_id": p.id,
            "name": p.name,
            "sku": p.sku,
            "category_name": p.category.name if p.category else None,
            "publication_status": p.publication_status,
            "selling_price": float(p.selling_price or 0),
            "mrp": float(p.mrp or 0),
            "available_stock": avail,
            "reasons": reasons,
        })

    # Prioritize already-published & priced items that only need stock count entered!
    needing_action.sort(key=lambda x: (len(x["reasons"]), x["publication_status"] != "published", x["selling_price"] <= 0, -x["product_id"]))
    na_total = len(needing_action)
    na_start = (action_page - 1) * action_page_size
    na_slice = needing_action[na_start : na_start + action_page_size]

    return {
        "config": {
            "mode": cfg.mode,
            "homepage_enabled": cfg.homepage_enabled,
            "display_limit": cfg.display_limit,
            "default_period": cfg.default_period,
            "section_title": cfg.section_title,
            "section_subtitle": cfg.section_subtitle,
        },
        "summary": {
            "total_active": len(all_prods),
            "total_published": len(published),
            "total_verified_price": sum(1 for p in published if p.selling_price and p.selling_price > 0),
            "total_in_stock": sum(1 for p in published if (not p.track_inventory) or sum(stock_map.get(v.id, 0) for v in p.variants) > 0),
            "total_eligible": len(eligible),
            "target_minimum": max(30, cfg.display_limit),
            "needs_admin_action": na_total,
            "curated_count": len(curated_list),
        },
        "curated": curated_list,
        "auto_ranked": auto_list,
        "needing_action": {
            "items": na_slice,
            "total": na_total,
            "page": action_page,
            "page_size": action_page_size,
        },
    }


@router.patch("/admin/trending/config")
def update_trending_config(
    payload: TrendingConfigUpdate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    cfg = _get_or_create_config(db)
    for field, val in payload.model_dump(exclude_none=True).items():
        setattr(cfg, field, val)
    cfg.updated_by_id = admin.id
    db.commit()
    db.refresh(cfg)
    cache_invalidate_prefix("trending:")
    cache_invalidate_prefix("bff:")
    record_audit_log(db, admin.id, "trending.config.update", "trending_config", str(cfg.id), payload.model_dump(exclude_none=True), request)
    return {
        "mode": cfg.mode,
        "homepage_enabled": cfg.homepage_enabled,
        "display_limit": cfg.display_limit,
        "default_period": cfg.default_period,
        "section_title": cfg.section_title,
        "section_subtitle": cfg.section_subtitle,
    }


@router.post("/admin/trending/curated")
def upsert_curated_trending_item(
    payload: CuratedItemUpsert,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    prod = db.get(Product, payload.product_id)
    if not prod or prod.status != "active":
        raise HTTPException(status_code=404, detail="Product not found.")
    if payload.start_date and payload.end_date and payload.end_date <= payload.start_date:
        raise HTTPException(status_code=400, detail="End date must be after start date.")

    existing = db.execute(
        select(TrendingCuratedItem).where(TrendingCuratedItem.product_id == payload.product_id)
    ).scalar_one_or_none()
    if existing:
        existing.is_featured = payload.is_featured
        existing.is_trending = payload.is_trending
        existing.priority = payload.priority
        existing.start_date = payload.start_date
        existing.end_date = payload.end_date
        existing.is_active = payload.is_active
        item = existing
    else:
        item = TrendingCuratedItem(
            product_id=payload.product_id,
            is_featured=payload.is_featured,
            is_trending=payload.is_trending,
            priority=payload.priority,
            start_date=payload.start_date,
            end_date=payload.end_date,
            is_active=payload.is_active,
            created_by_id=admin.id,
        )
        db.add(item)

    prod.is_featured = payload.is_featured
    prod.is_trending = payload.is_trending
    db.commit()
    db.refresh(item)
    cache_invalidate_prefix("trending:")
    cache_invalidate_prefix("bff:")
    cache_invalidate_prefix("products:public:")
    record_audit_log(db, admin.id, "trending.curated.upsert", "product", str(prod.id), payload.model_dump(mode="json"), request)
    return {"id": item.id, "product_id": item.product_id, "priority": item.priority, "is_active": item.is_active}


@router.delete("/admin/trending/curated/{product_id}")
def delete_curated_trending_item(
    product_id: int,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    existing = db.execute(
        select(TrendingCuratedItem).where(TrendingCuratedItem.product_id == product_id)
    ).scalar_one_or_none()
    if not existing:
        raise HTTPException(status_code=404, detail="Curated trending entry not found.")
    db.delete(existing)
    db.commit()
    cache_invalidate_prefix("trending:")
    cache_invalidate_prefix("bff:")
    record_audit_log(db, admin.id, "trending.curated.delete", "product", str(product_id), {}, request)
    return {"deleted": True, "product_id": product_id}


@router.post("/admin/trending/curated/reorder")
def reorder_curated_trending_items(
    payload: ReorderRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    rows = db.execute(
        select(TrendingCuratedItem).where(TrendingCuratedItem.product_id.in_(payload.product_ids))
    ).scalars().all()
    by_pid = {r.product_id: r for r in rows}
    for idx, pid in enumerate(payload.product_ids, start=1):
        if pid in by_pid:
            by_pid[pid].priority = idx * 10
    db.commit()
    cache_invalidate_prefix("trending:")
    cache_invalidate_prefix("bff:")
    record_audit_log(db, admin.id, "trending.curated.reorder", "trending", "order", {"order": payload.product_ids}, request)
    return {"reordered": len(by_pid)}


@router.post("/admin/trending/quick-fix-stock")
def admin_quick_fix_stock_and_price(
    payload: QuickStockPriceUpdate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    """Allow Admin to quickly enter verified stock & optional price to make a product eligible for Trending."""
    prod = db.execute(
        select(Product).options(selectinload(Product.variants)).where(Product.id == payload.product_id)
    ).scalar_one_or_none()
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found.")

    if payload.selling_price is not None:
        if payload.mrp is not None and payload.selling_price > payload.mrp:
            raise HTTPException(status_code=400, detail="Selling price cannot exceed MRP.")
        prod.selling_price = payload.selling_price
        if payload.mrp is not None:
            prod.mrp = payload.mrp
        elif prod.mrp is None or prod.mrp < payload.selling_price:
            prod.mrp = payload.selling_price
        for v in prod.variants:
            v.selling_price = prod.selling_price
            v.mrp = prod.mrp

    if payload.publish and prod.selling_price and prod.selling_price > 0:
        prod.publication_status = "published"
        prod.verification_status = "verified"

    variant = prod.variants[0] if prod.variants else None
    if not variant:
        variant = ProductVariant(
            product_id=prod.id,
            sku=prod.sku,
            title="Standard",
            mrp=prod.mrp or prod.selling_price,
            selling_price=prod.selling_price,
            is_active=True,
        )
        db.add(variant)
        db.flush()

    loc = db.execute(select(StockLocation).order_by(StockLocation.id.asc())).scalars().first()
    if not loc:
        loc = StockLocation(code="MAIN-STORE", name="Yaranadahalli Main Store", is_default=True)
        db.add(loc)
        db.flush()

    inv = db.execute(
        select(Inventory).where(Inventory.variant_id == variant.id, Inventory.location_id == loc.id)
    ).scalar_one_or_none()
    prev_qty = inv.quantity_on_hand if inv else 0
    if inv:
        inv.quantity_on_hand = payload.quantity_on_hand
    else:
        inv = Inventory(
            product_id=prod.id,
            variant_id=variant.id,
            location_id=loc.id,
            quantity_on_hand=payload.quantity_on_hand,
            quantity_reserved=0,
        )
        db.add(inv)

    delta = payload.quantity_on_hand - prev_qty
    db.flush()
    if delta != 0:
        db.add(
            StockMovement(
                inventory_id=inv.id,
                movement_type="adjustment",
                quantity_delta=delta,
                balance_after=inv.quantity_on_hand,
                reference_type="trending_quick_fix",
                reference_id=str(prod.id),
                note="Admin Trending eligibility stock update",
                actor_user_id=admin.id,
            )
        )

    db.commit()
    cache_invalidate_prefix("trending:")
    cache_invalidate_prefix("products:public:")
    cache_invalidate_prefix("categories:")
    cache_invalidate_prefix("bff:")
    record_audit_log(
        db,
        admin.id,
        "trending.quick_fix_stock",
        "product",
        str(prod.id),
        {"quantity_on_hand": payload.quantity_on_hand, "selling_price": float(prod.selling_price or 0)},
        request,
    )
    return {
        "product_id": prod.id,
        "selling_price": float(prod.selling_price or 0),
        "available_stock": max(0, inv.quantity_on_hand - inv.quantity_reserved),
        "publication_status": prod.publication_status,
    }


def apply_baseline_minimum_stock(db: Session, min_stock: int = 20, actor_user_id: Optional[int] = None, one_time: bool = False) -> Dict[str, int]:
    """Raise all active product variants with stock < min_stock up to min_stock.
    When one_time=True, executes only once per database (guarded by StockMovement reference_type)
    so subsequent Admin stock edits (including setting 0) are never overwritten.
    """
    if one_time:
        already = db.execute(
            select(StockMovement.id).where(StockMovement.reference_type == "owner_min_stock_seed").limit(1)
        ).first()
        if already is not None:
            return {"inserted": 0, "updated": 0, "skipped": 1}

    loc = db.execute(select(StockLocation).order_by(StockLocation.id.asc())).scalars().first()
    if not loc:
        loc = StockLocation(code="MAIN-STORE", name="Yaranadahalli Main Store", is_default=True)
        db.add(loc)
        db.flush()

    variants = db.execute(
        select(ProductVariant)
        .join(Product, Product.id == ProductVariant.product_id)
        .where(Product.status == "active", ProductVariant.is_active == True)
    ).scalars().all()
    inv_rows = db.execute(select(Inventory).where(Inventory.location_id == loc.id)).scalars().all()
    inv_by_vid = {inv.variant_id: inv for inv in inv_rows}

    inserted = 0
    updated = 0
    for v in variants:
        inv = inv_by_vid.get(v.id)
        if inv is None:
            inv = Inventory(
                location_id=loc.id,
                product_id=v.product_id,
                variant_id=v.id,
                quantity_on_hand=min_stock,
                quantity_reserved=0,
                reorder_level=5,
            )
            db.add(inv)
            db.flush()
            db.add(
                StockMovement(
                    inventory_id=inv.id,
                    movement_type="adjustment",
                    quantity_delta=min_stock,
                    balance_after=min_stock,
                    reference_type="owner_min_stock_seed",
                    reference_id=str(v.product_id),
                    note=f"Store owner baseline minimum stock ({min_stock} units)",
                    actor_user_id=actor_user_id,
                )
            )
            inserted += 1
        elif inv.quantity_on_hand < min_stock:
            delta = min_stock - inv.quantity_on_hand
            inv.quantity_on_hand = min_stock
            db.add(
                StockMovement(
                    inventory_id=inv.id,
                    movement_type="adjustment",
                    quantity_delta=delta,
                    balance_after=min_stock,
                    reference_type="owner_min_stock_seed",
                    reference_id=str(v.product_id),
                    note=f"Store owner baseline minimum stock raised to {min_stock} units",
                    actor_user_id=actor_user_id,
                )
            )
            updated += 1

    if inserted or updated:
        db.commit()
        cache_invalidate_prefix("products:public:")
        cache_invalidate_prefix("trending:")
        cache_invalidate_prefix("homepage:")
        cache_invalidate_prefix("bff:")
    return {"inserted": inserted, "updated": updated, "skipped": 0}


class BulkMinStockRequest(BaseModel):
    min_stock: int = Field(default=20, ge=1, le=10000)


@router.post("/admin/trending/bulk-set-min-stock")
def admin_bulk_set_min_stock(
    payload: BulkMinStockRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    res = apply_baseline_minimum_stock(db, min_stock=payload.min_stock, actor_user_id=admin.id, one_time=False)
    record_audit_log(db, admin.id, "trending.bulk_set_min_stock", "inventory", "all", {**res, "min_stock": payload.min_stock}, request)
    return {**res, "min_stock": payload.min_stock}
