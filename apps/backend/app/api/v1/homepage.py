from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session, selectinload

from app.api.v1.catalogue import _can_view_wholesale, _get_stock_map, _serialize_product
from app.api.v1.trending import EXCLUDED_ORDER_STATUSES, _as_utc, _is_eligible_purchasable
from app.core.cache import cache_get, cache_invalidate_prefix, cache_set
from app.core.database import get_db
from app.core.deps import get_current_user, get_current_user_optional, record_audit_log, require_permissions
from app.models.auth import User
from app.models.catalogue import Product, ProductReview, ProductVariant
from app.models.commerce import Cart, CartItem, Order, OrderItem
from app.models.customer import RecentlyViewedProduct, Wishlist, WishlistItem
from app.models.homepage import HomepageBanner, HomepageSectionConfig

router = APIRouter(tags=["Homepage & Discovery"])

DEFAULT_SECTIONS = [
    ("departments", "Shop by Department", "Browse our active store departments & services", 10, True, 8),
    ("trending", "Trending Products", "Discover popular products, customer favourites and the latest picks from ADHYA FANCY GENERAL STORE.", 20, True, 30),
    ("best_sellers", "Best Sellers", "Most purchased store favourites backed by real customer orders", 30, True, 10),
    ("deals", "Deals of the Day", "Verified-price specials & genuine savings from our store", 40, True, 10),
    ("new_arrivals", "New Arrivals", "Freshly added items across jewellery, stationery, beauty & pooja", 50, True, 10),
    ("favourites", "Customer Favourites", "Most wishlisted & top-rated items by ADHYA shoppers", 60, True, 10),
    ("recommended", "Recommended for You", "Personalized picks based on your interests & store popularity", 70, True, 10),
    ("recently_viewed", "Recently Viewed", "Pick up right where you left off", 80, True, 10),
    ("services", "Store Services & B2B", "Online Xerox, Customized Gifts & Wholesale Bulk Ordering", 90, True, 3),
    ("reviews", "Verified Customer Reviews", "Real feedback from ADHYA FANCY GENERAL STORE shoppers", 100, True, 6),
]

DEFAULT_BANNERS = [
    (
        "Bridal & Temple Jewellery",
        "Antique & Gold-Plated Bridal Sets",
        "Authentic MFS designs, Panchaloha harams, and Kemp bangles straight from our store catalogue.",
        "Shop Bridal Collection",
        "/categories/bangles-fashion-accessories-6",
        "/media/product-images/pdf-catalogue/page_053.webp",
        "from-[#153E75] via-[#2563EB] to-[#06B6D4]",
        10,
    ),
    (
        "Sparkling Glass & AD Bangles",
        "Stone-Studded & AD Bangles",
        "Vibrant glass bangle sets, box packs, and American Diamond kadas in sizes 2.4, 2.6, and 2.8.",
        "Explore Bangles",
        "/categories/bangles-fashion-accessories-1",
        "/media/product-images/pdf-catalogue/page_049.webp",
        "from-[#7C3AED] via-[#6D28D9] to-[#EC4899]",
        20,
    ),
    (
        "Pooja & Festival Essentials",
        "Decorated Ammavari Face Masks",
        "Traditional gold & silver Varalakshmi mukhotas and devotional festival kits.",
        "Shop Pooja Items",
        "/categories/pooja-devotional-items-4",
        "/media/product-images/pdf-catalogue/page_194.webp",
        "from-[#D97706] via-[#F59E0B] to-[#EA580C]",
        30,
    ),
    (
        "Printing & Custom Gifts",
        "Document Printing & Photo Gifts",
        "Fast B&W/colour Xerox, lamination, spiral binding, and personalized mugs & frames.",
        "Explore Printing",
        "/printing",
        "/media/product-images/pdf-catalogue/page_080.webp",
        "from-[#0F766E] via-[#059669] to-[#14B8A6]",
        40,
    ),
]


def _ensure_homepage_defaults(db: Session) -> None:
    if db.execute(select(HomepageSectionConfig.id).limit(1)).first() is None:
        for key, title, sub, order, vis, limit in DEFAULT_SECTIONS:
            db.add(
                HomepageSectionConfig(
                    section_key=key,
                    title=title,
                    subtitle=sub,
                    display_order=order,
                    is_visible=vis,
                    item_limit=limit,
                )
            )
    if db.execute(select(HomepageBanner.id).limit(1)).first() is None:
        for tag, title, sub, cta, href, img, grad, order in DEFAULT_BANNERS:
            db.add(
                HomepageBanner(
                    tag=tag,
                    title=title,
                    subtitle=sub,
                    cta_label=cta,
                    cta_href=href,
                    image_url=img,
                    bg_gradient=grad,
                    display_order=order,
                    is_active=True,
                )
            )
    db.commit()


@router.get("/homepage/layout")
def get_homepage_layout(
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    include_wholesale = _can_view_wholesale(current_user)
    cache_key = None if include_wholesale else "homepage:layout:public"
    if cache_key:
        cached = cache_get(cache_key)
        if cached is not None:
            return cached

    _ensure_homepage_defaults(db)
    now = datetime.now(timezone.utc)

    banners_raw = db.execute(
        select(HomepageBanner)
        .where(HomepageBanner.is_active == True)
        .order_by(HomepageBanner.display_order.asc(), HomepageBanner.id.asc())
    ).scalars().all()
    banners = []
    for b in banners_raw:
        sd, ed = _as_utc(b.start_date), _as_utc(b.end_date)
        if sd and now < sd:
            continue
        if ed and now > ed:
            continue
        banners.append({
            "id": b.id,
            "tag": b.tag,
            "title": b.title,
            "subtitle": b.subtitle,
            "cta": b.cta_label,
            "href": b.cta_href,
            "image": b.image_url,
            "bg": b.bg_gradient,
            "display_order": b.display_order,
        })

    sections = [
        {
            "section_key": s.section_key,
            "title": s.title,
            "subtitle": s.subtitle,
            "display_order": s.display_order,
            "is_visible": s.is_visible,
            "item_limit": s.item_limit,
        }
        for s in db.execute(
            select(HomepageSectionConfig).order_by(HomepageSectionConfig.display_order.asc(), HomepageSectionConfig.id.asc())
        ).scalars().all()
    ]

    # Published products with stock map
    all_pub = db.execute(
        select(Product)
        .options(
            selectinload(Product.category),
            selectinload(Product.brand),
            selectinload(Product.images),
            selectinload(Product.variants),
        )
        .where(Product.status == "active", Product.publication_status == "published", Product.selling_price > 0)
    ).scalars().all()
    v_ids = [v.id for p in all_pub for v in p.variants]
    stock_map = _get_stock_map(db, v_ids)
    eligible = [p for p in all_pub if _is_eligible_purchasable(p, stock_map)]

    # Completed order counts for Best Sellers
    sold_counts = dict(
        db.execute(
            select(OrderItem.product_id, func.coalesce(func.sum(OrderItem.quantity), 0))
            .join(Order, Order.id == OrderItem.order_id)
            .where(Order.order_status.notin_(EXCLUDED_ORDER_STATUSES), Order.payment_status != "failed")
            .group_by(OrderItem.product_id)
        ).all()
    )
    wishlist_counts = dict(
        db.execute(select(WishlistItem.product_id, func.count(WishlistItem.id)).group_by(WishlistItem.product_id)).all()
    )

    def _ser(prods: List[Product], limit: int = 10) -> List[Dict[str, Any]]:
        return [_serialize_product(p, stock_map, include_wholesale=include_wholesale) for p in prods[:limit]]

    # Best Sellers (real orders first, only eligible purchasable items)
    best_sellers_pool = sorted(
        eligible,
        key=lambda p: (-int(sold_counts.get(p.id, 0)), -float(p.rating_avg or 0), -p.id),
    )
    # Deals of the Day (genuine MRP > selling_price or flagged deal_of_day, eligible first)
    deals_pool = sorted(
        eligible,
        key=lambda p: (
            0 if p.is_deal_of_day else 1,
            -(float((p.mrp - p.selling_price) / p.mrp) if p.mrp and p.mrp > p.selling_price else 0.0),
            -p.id,
        ),
    )
    # New Arrivals (most recently created eligible items)
    new_arrivals_pool = sorted(eligible, key=lambda p: (-(p.created_at.timestamp() if p.created_at else 0), -p.id))
    # Customer Favourites (most wishlisted & highest rated eligible items)
    favourites_pool = sorted(
        eligible,
        key=lambda p: (-int(wishlist_counts.get(p.id, 0)), -float(p.rating_avg or 0), -int(p.rating_count or 0), -p.id),
    )

    # Approved real customer reviews
    rev_rows = db.execute(
        select(ProductReview, Product.name, Product.slug)
        .join(Product, Product.id == ProductReview.product_id)
        .where(ProductReview.is_approved == True)
        .order_by(ProductReview.id.desc())
        .limit(6)
    ).all()
    approved_reviews = [
        {
            "id": r.id,
            "rating": r.rating,
            "title": r.title,
            "comment": r.comment,
            "product_name": pname,
            "product_slug": pslug,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r, pname, pslug in rev_rows
    ]

    result = {
        "banners": banners,
        "sections": sections,
        "catalogue_stats": {
            "total_published": len(all_pub),
            "total_eligible": len(eligible),
        },
        "best_sellers": _ser(best_sellers_pool, 10),
        "deals_of_day": _ser(deals_pool, 10),
        "new_arrivals": _ser(new_arrivals_pool, 10),
        "customer_favourites": _ser(favourites_pool, 10),
        "approved_reviews": approved_reviews,
    }
    if cache_key:
        cache_set(cache_key, result, ttl_seconds=30)
    return result


# ---------- Product Comparison (up to 4 products, verified attributes only) ----------

@router.get("/products/compare")
def compare_products(
    ids: str = Query(..., description="Comma-separated product IDs (max 4)"),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    parsed_ids: List[int] = []
    for raw in ids.split(","):
        raw = raw.strip()
        if raw.isdigit():
            pid = int(raw)
            if pid not in parsed_ids:
                parsed_ids.append(pid)
        if len(parsed_ids) >= 4:
            break
    if not parsed_ids:
        return {"items": [], "spec_keys": []}

    prods = db.execute(
        select(Product)
        .options(
            selectinload(Product.category),
            selectinload(Product.brand),
            selectinload(Product.images),
            selectinload(Product.variants),
        )
        .where(Product.id.in_(parsed_ids), Product.status == "active", Product.publication_status == "published")
    ).scalars().all()
    by_id = {p.id: p for p in prods}
    ordered = [by_id[pid] for pid in parsed_ids if pid in by_id]
    v_ids = [v.id for p in ordered for v in p.variants]
    stock_map = _get_stock_map(db, v_ids)
    include_wholesale = _can_view_wholesale(current_user)

    hidden_keys = {"pdf_product_id", "source_file", "pdf_page", "price_status", "source_name", "source_url"}
    spec_keys: List[str] = []
    items = []
    for p in ordered:
        ser = _serialize_product(p, stock_map, include_wholesale=include_wholesale)
        items.append(ser)
        for k, v in (ser.get("specifications") or {}).items():
            if k not in hidden_keys and v is not None and str(v).strip() != "" and k not in spec_keys:
                spec_keys.append(k)

    return {"items": items, "spec_keys": spec_keys}


# ---------- Recently Viewed & Personalization (Authenticated, Privacy-Scoped) ----------

@router.post("/customers/recently-viewed/{product_id}")
def record_recently_viewed(
    product_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    prod = db.get(Product, product_id)
    if not prod or prod.status != "active" or prod.publication_status != "published":
        return {"recorded": False}
    existing = db.execute(
        select(RecentlyViewedProduct).where(
            RecentlyViewedProduct.user_id == user.id,
            RecentlyViewedProduct.product_id == product_id,
        )
    ).scalar_one_or_none()
    if existing:
        existing.viewed_at = datetime.now(timezone.utc)
    else:
        db.add(RecentlyViewedProduct(user_id=user.id, product_id=product_id))
    db.commit()
    return {"recorded": True}


@router.get("/customers/recently-viewed")
def list_recently_viewed(
    limit: int = Query(default=12, ge=1, le=24),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        select(RecentlyViewedProduct.product_id)
        .where(RecentlyViewedProduct.user_id == user.id)
        .order_by(desc(RecentlyViewedProduct.viewed_at))
        .limit(limit)
    ).scalars().all()
    if not rows:
        return {"items": []}

    prods = db.execute(
        select(Product)
        .options(
            selectinload(Product.category),
            selectinload(Product.brand),
            selectinload(Product.images),
            selectinload(Product.variants),
        )
        .where(Product.id.in_(rows), Product.status == "active", Product.publication_status == "published")
    ).scalars().all()
    by_id = {p.id: p for p in prods}
    ordered = [by_id[pid] for pid in rows if pid in by_id]
    stock_map = _get_stock_map(db, [v.id for p in ordered for v in p.variants])
    return {
        "items": [_serialize_product(p, stock_map, include_wholesale=_can_view_wholesale(user)) for p in ordered]
    }


@router.delete("/customers/recently-viewed")
def clear_recently_viewed(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.execute(select(RecentlyViewedProduct).where(RecentlyViewedProduct.user_id == user.id)).scalars().all()
    for r in rows:
        db.delete(r)
    db.commit()
    return {"cleared": len(rows)}


@router.get("/customers/recommendations")
def get_personalized_recommendations(
    limit: int = Query(default=10, ge=1, le=30),
    user: Optional[User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db),
):
    """Privacy-safe recommendations from user's own categories (or eligible trending fallback for guests)."""
    preferred_cat_ids: set[int] = set()
    if user:
        rv_pids = list(
            db.execute(
                select(RecentlyViewedProduct.product_id)
                .where(RecentlyViewedProduct.user_id == user.id)
                .order_by(desc(RecentlyViewedProduct.viewed_at))
                .limit(10)
            ).scalars().all()
        )
        wl_pids = list(
            db.execute(
                select(WishlistItem.product_id)
                .join(Wishlist, Wishlist.id == WishlistItem.wishlist_id)
                .where(Wishlist.user_id == user.id)
                .limit(10)
            ).scalars().all()
        )
        ord_pids = list(
            db.execute(
                select(OrderItem.product_id)
                .join(Order, Order.id == OrderItem.order_id)
                .where(Order.user_id == user.id)
                .limit(10)
            ).scalars().all()
        )
        seed_pids = list({*rv_pids, *wl_pids, *ord_pids})
        if seed_pids:
            preferred_cat_ids = set(
                db.execute(select(Product.category_id).where(Product.id.in_(seed_pids))).scalars().all()
            )

    all_pub = db.execute(
        select(Product)
        .options(
            selectinload(Product.category),
            selectinload(Product.brand),
            selectinload(Product.images),
            selectinload(Product.variants),
        )
        .where(Product.status == "active", Product.publication_status == "published", Product.selling_price > 0)
    ).scalars().all()
    stock_map = _get_stock_map(db, [v.id for p in all_pub for v in p.variants])
    eligible = [p for p in all_pub if _is_eligible_purchasable(p, stock_map)]

    eligible.sort(
        key=lambda p: (
            0 if (preferred_cat_ids and p.category_id in preferred_cat_ids) else 1,
            -float(p.rating_avg or 0),
            -p.id,
        )
    )
    return {
        "personalized": bool(user and preferred_cat_ids),
        "items": [
            _serialize_product(p, stock_map, include_wholesale=_can_view_wholesale(user))
            for p in eligible[:limit]
        ],
    }


# ---------- One-Click Reorder from Customer's Own Previous Order ----------

@router.post("/orders/{order_id}/reorder")
def reorder_previous_order(
    order_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    order = db.execute(
        select(Order).options(selectinload(Order.items)).where(Order.id == order_id, Order.user_id == user.id)
    ).scalar_one_or_none()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")

    cart = db.execute(select(Cart).where(Cart.user_id == user.id)).scalar_one_or_none()
    if not cart:
        cart = Cart(user_id=user.id)
        db.add(cart)
        db.flush()

    added = 0
    skipped: List[str] = []
    for oi in order.items:
        prod = db.execute(
            select(Product).options(selectinload(Product.variants)).where(Product.id == oi.product_id)
        ).scalar_one_or_none()
        if not prod or prod.status != "active" or prod.publication_status != "published" or (prod.selling_price or 0) <= 0:
            skipped.append(oi.product_name)
            continue
        var = db.get(ProductVariant, oi.variant_id) if oi.variant_id else (prod.variants[0] if prod.variants else None)
        if not var or not var.is_active or (var.selling_price or 0) <= 0:
            skipped.append(oi.product_name)
            continue
        stock_map = _get_stock_map(db, [var.id])
        if prod.track_inventory and stock_map.get(var.id, 0) < oi.quantity:
            skipped.append(f"{oi.product_name} (insufficient stock)")
            continue
        existing = db.execute(
            select(CartItem).where(CartItem.cart_id == cart.id, CartItem.variant_id == var.id, CartItem.saved_for_later == False)
        ).scalar_one_or_none()
        if existing:
            existing.quantity += oi.quantity
            existing.added_unit_price = var.selling_price
        else:
            db.add(
                CartItem(
                    cart_id=cart.id,
                    product_id=prod.id,
                    variant_id=var.id,
                    quantity=oi.quantity,
                    added_unit_price=var.selling_price,
                )
            )
        added += 1

    db.commit()
    return {"added_items": added, "skipped_items": skipped}


# ---------- Admin Homepage Management (Banners & Sections CMS) ----------

class BannerCreate(BaseModel):
    tag: str = Field(min_length=2, max_length=80)
    title: str = Field(min_length=2, max_length=180)
    subtitle: str = Field(min_length=2, max_length=360)
    cta_label: str = Field(default="Shop Now", max_length=80)
    cta_href: str = Field(default="/products", max_length=300)
    image_url: str = Field(min_length=2, max_length=500)
    bg_gradient: str = Field(default="from-[#153E75] via-[#2563EB] to-[#06B6D4]", max_length=160)
    display_order: int = Field(default=10, ge=1, le=999)
    start_date: Optional[datetime] = None
    end_date: Optional[datetime] = None
    is_active: bool = True


class SectionUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=160)
    subtitle: Optional[str] = Field(default=None, max_length=320)
    display_order: Optional[int] = Field(default=None, ge=1, le=999)
    is_visible: Optional[bool] = None
    item_limit: Optional[int] = Field(default=None, ge=1, le=60)


@router.get("/admin/homepage/cms")
def admin_get_homepage_cms(
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    _ensure_homepage_defaults(db)
    banners = db.execute(select(HomepageBanner).order_by(HomepageBanner.display_order.asc(), HomepageBanner.id.asc())).scalars().all()
    sections = db.execute(select(HomepageSectionConfig).order_by(HomepageSectionConfig.display_order.asc(), HomepageSectionConfig.id.asc())).scalars().all()
    return {
        "banners": [
            {
                "id": b.id,
                "tag": b.tag,
                "title": b.title,
                "subtitle": b.subtitle,
                "cta_label": b.cta_label,
                "cta_href": b.cta_href,
                "image_url": b.image_url,
                "bg_gradient": b.bg_gradient,
                "display_order": b.display_order,
                "start_date": b.start_date.isoformat() if b.start_date else None,
                "end_date": b.end_date.isoformat() if b.end_date else None,
                "is_active": b.is_active,
            }
            for b in banners
        ],
        "sections": [
            {
                "id": s.id,
                "section_key": s.section_key,
                "title": s.title,
                "subtitle": s.subtitle,
                "display_order": s.display_order,
                "is_visible": s.is_visible,
                "item_limit": s.item_limit,
            }
            for s in sections
        ],
    }


@router.post("/admin/homepage/banners", status_code=status.HTTP_201_CREATED)
def admin_create_banner(
    payload: BannerCreate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    b = HomepageBanner(**payload.model_dump(), updated_by_id=admin.id)
    db.add(b)
    db.commit()
    db.refresh(b)
    cache_invalidate_prefix("homepage:")
    record_audit_log(db, admin.id, "homepage.banner.create", "homepage_banner", str(b.id), payload.model_dump(mode="json"), request)
    return {"id": b.id, "title": b.title}


@router.patch("/admin/homepage/banners/{banner_id}")
def admin_update_banner(
    banner_id: int,
    payload: BannerCreate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    b = db.get(HomepageBanner, banner_id)
    if not b:
        raise HTTPException(status_code=404, detail="Banner not found.")
    for k, v in payload.model_dump().items():
        setattr(b, k, v)
    b.updated_by_id = admin.id
    db.commit()
    cache_invalidate_prefix("homepage:")
    record_audit_log(db, admin.id, "homepage.banner.update", "homepage_banner", str(b.id), payload.model_dump(mode="json"), request)
    return {"id": b.id, "updated": True}


@router.delete("/admin/homepage/banners/{banner_id}")
def admin_delete_banner(
    banner_id: int,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    b = db.get(HomepageBanner, banner_id)
    if not b:
        raise HTTPException(status_code=404, detail="Banner not found.")
    db.delete(b)
    db.commit()
    cache_invalidate_prefix("homepage:")
    record_audit_log(db, admin.id, "homepage.banner.delete", "homepage_banner", str(banner_id), {}, request)
    return {"deleted": True}


@router.patch("/admin/homepage/sections/{section_key}")
def admin_update_section(
    section_key: str,
    payload: SectionUpdate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    _ensure_homepage_defaults(db)
    sec = db.execute(select(HomepageSectionConfig).where(HomepageSectionConfig.section_key == section_key)).scalar_one_or_none()
    if not sec:
        raise HTTPException(status_code=404, detail="Section not found.")
    for k, v in payload.model_dump(exclude_none=True).items():
        setattr(sec, k, v)
    sec.updated_by_id = admin.id
    db.commit()
    cache_invalidate_prefix("homepage:")
    record_audit_log(db, admin.id, "homepage.section.update", "homepage_section", section_key, payload.model_dump(exclude_none=True), request)
    return {"section_key": sec.section_key, "is_visible": sec.is_visible, "display_order": sec.display_order}
