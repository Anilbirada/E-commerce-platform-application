from decimal import Decimal
import re
from typing import Any, Dict, List, Optional
from urllib.parse import unquote
from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import case, func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.cache import cache_get, cache_invalidate_prefix, cache_set
from app.core.database import get_db
from app.core.deps import get_current_user, get_current_user_optional, record_audit_log, require_permissions
from app.core.security import sanitize_plain_text
from app.models.auth import User
from app.models.catalogue import Brand, Category, Product, ProductImage, ProductPriceHistory, ProductQuestion, ProductReview, ProductVariant
from app.models.inventory import Inventory, StockLocation, StockMovement

router = APIRouter(tags=["Catalogue"])


def _slugify(text: str) -> str:
    s = re.sub(r"[^a-zA-Z0-9]+", "-", text.strip().lower()).strip("-")
    return s or "item"


# ---------- Categories ----------

class CategoryCreate(BaseModel):
    name: str
    slug: Optional[str] = None
    parent_id: Optional[int] = None
    description: Optional[str] = None
    image_url: Optional[str] = None
    icon_name: Optional[str] = None
    display_order: int = 0
    is_featured: bool = False
    seo_title: Optional[str] = None
    seo_description: Optional[str] = None


@router.get("/categories")
def list_categories(
    include_inactive: bool = False,
    db: Session = Depends(get_db),
):
    cache_key = f"categories:tree:{include_inactive}"
    cached = cache_get(cache_key)
    if cached is not None:
        return cached

    stmt = select(Category).order_by(Category.display_order, Category.name)
    if not include_inactive:
        stmt = stmt.where(Category.is_active == True)
    cats = db.execute(stmt).scalars().all()
    prod_counts = dict(
        db.execute(
            select(Product.category_id, func.count(Product.id))
            .where(Product.status == "active", Product.publication_status == "published")
            .group_by(Product.category_id)
        ).all()
    )

    by_id: Dict[int, Dict[str, Any]] = {}
    roots: List[Dict[str, Any]] = []
    for c in cats:
        by_id[c.id] = {
            "id": c.id,
            "parent_id": c.parent_id,
            "name": c.name,
            "slug": c.slug,
            "description": c.description,
            "image_url": c.image_url,
            "icon_name": c.icon_name,
            "display_order": c.display_order,
            "is_active": c.is_active,
            "is_featured": c.is_featured,
            "seo_title": c.seo_title,
            "seo_description": c.seo_description,
            "product_count": int(prod_counts.get(c.id, 0)),
            "subcategories": [],
        }
    for c in cats:
        node = by_id[c.id]
        if c.parent_id and c.parent_id in by_id:
            by_id[c.parent_id]["subcategories"].append(node)
            by_id[c.parent_id]["product_count"] += node["product_count"]
        else:
            roots.append(node)
    result = {"categories": roots}
    cache_set(cache_key, result, ttl_seconds=300)
    return result


@router.get("/categories/{slug}")
def get_category(slug: str, db: Session = Depends(get_db)):
    cache_key = f"categories:slug:{slug}"
    cached = cache_get(cache_key)
    if cached is not None:
        return cached
    cat = db.execute(select(Category).where(Category.slug == slug)).scalar_one_or_none()
    if not cat:
        raise HTTPException(status_code=404, detail="Category not found.")
    subcats = db.execute(select(Category).where(Category.parent_id == cat.id, Category.is_active == True)).scalars().all()
    result = {
        "id": cat.id,
        "name": cat.name,
        "slug": cat.slug,
        "description": cat.description,
        "image_url": cat.image_url,
        "seo_title": cat.seo_title,
        "seo_description": cat.seo_description,
        "subcategories": [{"id": s.id, "name": s.name, "slug": s.slug} for s in subcats],
    }
    cache_set(cache_key, result, ttl_seconds=300)
    return result


@router.post("/categories", status_code=status.HTTP_201_CREATED)
def create_category(
    payload: CategoryCreate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("categories:manage")),
):
    slug = payload.slug or _slugify(payload.name)
    if db.execute(select(Category).where(Category.slug == slug)).scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Category slug already exists.")
    cat = Category(
        name=payload.name.strip(),
        slug=slug,
        parent_id=payload.parent_id,
        description=payload.description,
        image_url=payload.image_url,
        icon_name=payload.icon_name,
        display_order=payload.display_order,
        is_featured=payload.is_featured,
        seo_title=payload.seo_title,
        seo_description=payload.seo_description,
    )
    db.add(cat)
    db.flush()
    record_audit_log(db, admin.id, "category.create", "category", str(cat.id), {"name": cat.name}, request)
    db.commit()
    cache_invalidate_prefix("categories:")
    return {"id": cat.id, "slug": cat.slug}


class CategoryUpdate(BaseModel):
    name: Optional[str] = None
    parent_id: Optional[int] = None
    description: Optional[str] = None
    image_url: Optional[str] = None
    icon_name: Optional[str] = None
    display_order: Optional[int] = None
    is_active: Optional[bool] = None
    is_featured: Optional[bool] = None
    seo_title: Optional[str] = None
    seo_description: Optional[str] = None


@router.patch("/categories/{category_id}")
def update_category(
    category_id: int,
    payload: CategoryUpdate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("categories:manage")),
):
    cat = db.get(Category, category_id)
    if not cat:
        raise HTTPException(status_code=404, detail="Category not found.")
    updates = payload.model_dump(exclude_unset=True)
    if "parent_id" in updates and updates["parent_id"] == category_id:
        raise HTTPException(status_code=400, detail="Category cannot be its own parent.")
    if "name" in updates and updates["name"] is not None:
        clean = sanitize_plain_text(updates["name"]) or ""
        if len(clean) < 2:
            raise HTTPException(status_code=400, detail="Category name must be at least 2 characters.")
        updates["name"] = clean
    if "description" in updates and updates["description"] is not None:
        updates["description"] = sanitize_plain_text(updates["description"])
    for k, v in updates.items():
        setattr(cat, k, v)
    record_audit_log(db, admin.id, "category.update", "category", str(cat.id), updates, request)
    db.commit()
    cache_invalidate_prefix("categories:")
    cache_invalidate_prefix("products:public:")
    return {"id": cat.id, "name": cat.name, "slug": cat.slug, "parent_id": cat.parent_id, "is_active": cat.is_active}


@router.post("/categories/{category_id}/image")
async def upload_category_image(
    category_id: int,
    request: Request,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("categories:manage")),
):
    from app.core.storage import ALLOWED_IMAGE_EXTENSIONS, save_uploaded_file

    cat = db.get(Category, category_id)
    if not cat:
        raise HTTPException(status_code=404, detail="Category not found.")
    storage_key, _, _ = await save_uploaded_file(
        file, folder="categories", allowed_extensions=ALLOWED_IMAGE_EXTENSIONS, is_private=False
    )
    cat.image_url = f"/media/{storage_key}"
    record_audit_log(db, admin.id, "category.image_upload", "category", str(cat.id), {"url": cat.image_url}, request)
    db.commit()
    cache_invalidate_prefix("categories:")
    return {"id": cat.id, "image_url": cat.image_url}


@router.delete("/categories/{category_id}")
def delete_or_archive_category(
    category_id: int,
    request: Request,
    reassign_to_category_id: Optional[int] = Query(default=None),
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("categories:manage")),
):
    """Safe removal of a category/subcategory: blocks deletion if products exist unless reassigned."""
    cat = db.get(Category, category_id)
    if not cat:
        raise HTTPException(status_code=404, detail="Category not found.")
    child_count = db.execute(select(func.count(Category.id)).where(Category.parent_id == category_id)).scalar() or 0
    if child_count > 0:
        raise HTTPException(
            status_code=409,
            detail=f"Cannot remove category with {child_count} active subcategories. Remove or move subcategories first.",
        )
    prod_count = db.execute(select(func.count(Product.id)).where(Product.category_id == category_id)).scalar() or 0
    if prod_count > 0:
        if reassign_to_category_id is None:
            raise HTTPException(
                status_code=409,
                detail=f"{prod_count} product(s) are assigned to this subcategory. Provide reassign_to_category_id or deactivate instead.",
            )
        if reassign_to_category_id == category_id or not db.get(Category, reassign_to_category_id):
            raise HTTPException(status_code=400, detail="Valid target category required for reassignment.")
        prods = db.execute(select(Product).where(Product.category_id == category_id)).scalars().all()
        for p in prods:
            p.category_id = reassign_to_category_id
        cat.is_active = False
        record_audit_log(
            db, admin.id, "category.archive_and_reassign", "category", str(cat.id),
            {"reassigned_products": prod_count, "target_category_id": reassign_to_category_id}, request,
        )
        db.commit()
        cache_invalidate_prefix("categories:")
        cache_invalidate_prefix("products:public:")
        return {"message": f"Reassigned {prod_count} product(s) and deactivated category.", "archived": True}

    record_audit_log(db, admin.id, "category.delete", "category", str(cat.id), {"name": cat.name}, request)
    db.delete(cat)
    db.commit()
    cache_invalidate_prefix("categories:")
    cache_invalidate_prefix("products:public:")
    return {"message": "Subcategory removed successfully.", "deleted": True}


# ---------- Brands ----------

class BrandCreate(BaseModel):
    name: str
    slug: Optional[str] = None
    logo_url: Optional[str] = None
    description: Optional[str] = None


class BrandUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    logo_url: Optional[str] = None
    is_active: Optional[bool] = None


@router.get("/brands")
def list_brands(include_inactive: bool = False, db: Session = Depends(get_db)):
    cache_key = f"brands:list:{include_inactive}"
    cached = cache_get(cache_key)
    if cached is not None:
        return cached
    stmt = select(Brand).order_by(Brand.name)
    if not include_inactive:
        stmt = stmt.where(Brand.is_active == True)
    brands = db.execute(stmt).scalars().all()
    counts = dict(
        db.execute(
            select(Product.brand_id, func.count(Product.id))
            .where(Product.brand_id.is_not(None))
            .group_by(Product.brand_id)
        ).all()
    )
    result = {
        "brands": [
            {
                "id": b.id,
                "name": b.name,
                "slug": b.slug,
                "logo_url": b.logo_url,
                "description": b.description,
                "is_active": b.is_active,
                "product_count": int(counts.get(b.id, 0)),
            }
            for b in brands
        ]
    }
    cache_set(cache_key, result, ttl_seconds=300)
    return result


@router.post("/brands", status_code=status.HTTP_201_CREATED)
def create_brand(
    payload: BrandCreate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    clean_name = sanitize_plain_text(payload.name) or ""
    if len(clean_name) < 2:
        raise HTTPException(status_code=400, detail="Brand name must be at least 2 characters.")
    slug = payload.slug or _slugify(clean_name)
    if db.execute(select(Brand).where(or_(Brand.slug == slug, func.lower(Brand.name) == clean_name.lower()))).scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Brand already exists.")
    brand = Brand(
        name=clean_name,
        slug=slug,
        logo_url=payload.logo_url,
        description=sanitize_plain_text(payload.description),
    )
    db.add(brand)
    db.flush()
    record_audit_log(db, admin.id, "brand.create", "brand", str(brand.id), {"name": brand.name}, request)
    db.commit()
    db.refresh(brand)
    cache_invalidate_prefix("brands:")
    return {"id": brand.id, "name": brand.name, "slug": brand.slug, "is_active": brand.is_active}


@router.patch("/brands/{brand_id}")
def update_brand(
    brand_id: int,
    payload: BrandUpdate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    brand = db.get(Brand, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found.")
    updates = payload.model_dump(exclude_unset=True)
    if "name" in updates and updates["name"] is not None:
        clean_name = sanitize_plain_text(updates["name"]) or ""
        if len(clean_name) < 2:
            raise HTTPException(status_code=400, detail="Brand name must be at least 2 characters.")
        dup = db.execute(
            select(Brand).where(func.lower(Brand.name) == clean_name.lower(), Brand.id != brand_id)
        ).scalar_one_or_none()
        if dup:
            raise HTTPException(status_code=409, detail="Another brand with this name already exists.")
        brand.name = clean_name
        brand.slug = _slugify(clean_name)
        updates["name"] = clean_name
    if "description" in updates:
        brand.description = sanitize_plain_text(updates["description"])
    if "logo_url" in updates:
        brand.logo_url = updates["logo_url"]
    if "is_active" in updates and updates["is_active"] is not None:
        brand.is_active = updates["is_active"]
    record_audit_log(db, admin.id, "brand.update", "brand", str(brand.id), updates, request)
    db.commit()
    cache_invalidate_prefix("brands:")
    cache_invalidate_prefix("products:public:")
    return {
        "id": brand.id,
        "name": brand.name,
        "slug": brand.slug,
        "description": brand.description,
        "logo_url": brand.logo_url,
        "is_active": brand.is_active,
    }


@router.post("/brands/{brand_id}/logo")
async def upload_brand_logo(
    brand_id: int,
    request: Request,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    from app.core.storage import ALLOWED_IMAGE_EXTENSIONS, save_uploaded_file

    brand = db.get(Brand, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found.")
    storage_key, _, _ = await save_uploaded_file(
        file, folder="brands", allowed_extensions=ALLOWED_IMAGE_EXTENSIONS, is_private=False
    )
    brand.logo_url = f"/media/{storage_key}"
    record_audit_log(db, admin.id, "brand.logo_upload", "brand", str(brand.id), {"logo_url": brand.logo_url}, request)
    db.commit()
    cache_invalidate_prefix("brands:")
    cache_invalidate_prefix("products:public:")
    return {"id": brand.id, "logo_url": brand.logo_url}


@router.get("/brands/{brand_id}/products")
def list_brand_products(
    brand_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("products:manage")),
):
    brand = db.get(Brand, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found.")
    prods = db.execute(select(Product).where(Product.brand_id == brand_id).order_by(Product.id.desc()).limit(100)).scalars().all()
    return {
        "brand": {"id": brand.id, "name": brand.name, "slug": brand.slug},
        "products": [
            {"id": p.id, "name": p.name, "sku": p.sku, "selling_price": float(p.selling_price), "status": p.status}
            for p in prods
        ],
    }


# ---------- Products ----------

class VariantIn(BaseModel):
    sku: str
    title: str = "Default"
    colour: Optional[str] = None
    size: Optional[str] = None
    model_name: Optional[str] = None
    capacity: Optional[str] = None
    weight: Optional[str] = None
    pack_quantity: int = 1
    mrp: Decimal
    selling_price: Decimal
    wholesale_price: Optional[Decimal] = None
    initial_stock: int = 0


class ProductCreate(BaseModel):
    category_id: int
    brand_id: Optional[int] = None
    name: str
    slug: Optional[str] = None
    sku: str
    barcode: Optional[str] = None
    short_description: Optional[str] = None
    description: Optional[str] = None
    product_type: str = "physical"
    track_inventory: bool = True
    is_customizable: bool = False
    cost_price: Decimal = Decimal("0.00")
    mrp: Decimal
    selling_price: Decimal
    wholesale_price: Optional[Decimal] = None
    low_stock_threshold: int = 5
    publication_status: str = "published"
    gst_rate: Decimal = Decimal("18.00")
    hsn_code: Optional[str] = None
    unit_of_measurement: str = "piece"
    min_order_qty: int = 1
    wholesale_min_qty: int = 10
    warranty_info: Optional[str] = None
    is_featured: bool = False
    is_trending: bool = False
    is_deal_of_day: bool = False
    specifications: Dict[str, Any] = Field(default_factory=dict)
    image_urls: List[str] = Field(default_factory=list)
    variants: List[VariantIn] = Field(default_factory=list)


class ProductUpdate(BaseModel):
    name: Optional[str] = None
    category_id: Optional[int] = None
    brand_id: Optional[int] = None
    short_description: Optional[str] = None
    description: Optional[str] = None
    cost_price: Optional[Decimal] = None
    mrp: Optional[Decimal] = None
    selling_price: Optional[Decimal] = None
    wholesale_price: Optional[Decimal] = None
    wholesale_min_qty: Optional[int] = None
    gst_rate: Optional[Decimal] = None
    sku: Optional[str] = None
    barcode: Optional[str] = None
    model_number: Optional[str] = None
    colour: Optional[str] = None
    size: Optional[str] = None
    warranty_info: Optional[str] = None
    specifications: Optional[Dict[str, Any]] = None
    status: Optional[str] = None
    publication_status: Optional[str] = None
    is_featured: Optional[bool] = None
    is_trending: Optional[bool] = None
    is_deal_of_day: Optional[bool] = None
    price_change_reason: Optional[str] = None
    stock_quantity: Optional[int] = None
    low_stock_threshold: Optional[int] = None
    stock_change_reason: Optional[str] = None


def _can_view_wholesale(user: Optional[User]) -> bool:
    if not user:
        return False
    if getattr(user, "is_staff", False):
        return True
    if getattr(user, "customer_type", "individual") in {"wholesale", "b2b", "business"}:
        return True
    role_names = {r.name.lower() for r in getattr(user, "roles", [])}
    return bool(role_names & {"super_admin", "admin", "catalogue_manager", "wholesale_manager"})


def _get_reorder_map(db: Session, variant_ids: List[int]) -> Dict[int, int]:
    if not variant_ids:
        return {}
    rows = db.execute(
        select(Inventory.variant_id, func.min(Inventory.reorder_level))
        .where(Inventory.variant_id.in_(variant_ids))
        .group_by(Inventory.variant_id)
    ).all()
    return {vid: int(lvl) for vid, lvl in rows if lvl is not None}


def _serialize_product(
    p: Product,
    stock_map: Dict[int, int],
    include_wholesale: bool = False,
    include_cost: bool = False,
    reorder_map: Optional[Dict[int, int]] = None,
) -> dict:
    total_stock = sum(stock_map.get(v.id, 0) for v in p.variants) if p.track_inventory else 9999
    low_stock_thr = 5
    if reorder_map and p.variants:
        for v in p.variants:
            if v.id in reorder_map:
                low_stock_thr = reorder_map[v.id]
                break
    discount_pct = 0
    if p.mrp and p.mrp > 0 and p.selling_price > 0 and p.selling_price < p.mrp:
        discount_pct = int(round(((p.mrp - p.selling_price) / p.mrp) * 100))
    return {
        "id": p.id,
        "name": p.name,
        "slug": p.slug,
        "sku": p.sku,
        "category_id": p.category_id,
        "category_name": p.category.name if p.category else None,
        "category_slug": p.category.slug if p.category else None,
        "brand_id": p.brand_id,
        "brand_name": p.brand.name if p.brand else None,
        "short_description": p.short_description,
        "description": p.description,
        "product_type": p.product_type,
        "track_inventory": p.track_inventory,
        "is_customizable": p.is_customizable,
        "mrp": float(p.mrp),
        "online_reference_price": float(p.online_reference_price) if p.online_reference_price is not None else None,
        "selling_price": float(p.selling_price),
        "wholesale_price": float(p.wholesale_price) if (include_wholesale and p.wholesale_price is not None) else None,
        "cost_price": float(p.cost_price) if (include_cost and p.cost_price is not None and p.cost_price > 0) else None,
        "low_stock_threshold": low_stock_thr,
        "discount_percentage": discount_pct,
        "gst_rate": float(p.gst_rate),
        "model_number": p.model_number,
        "pack_size": p.pack_size,
        "country_of_origin": p.country_of_origin,
        "source_name": p.source_name,
        "source_url": p.source_url,
        "price_verified_at": p.price_verified_at,
        "image_rights_status": p.image_rights_status,
        "verification_status": p.verification_status,
        "publication_status": p.publication_status,
        "unit_of_measurement": p.unit_of_measurement,
        "min_order_qty": p.min_order_qty,
        "wholesale_min_qty": p.wholesale_min_qty,
        "warranty_info": p.warranty_info,
        "status": p.status,
        "is_featured": p.is_featured,
        "is_trending": p.is_trending,
        "is_deal_of_day": p.is_deal_of_day,
        "rating_avg": float(p.rating_avg),
        "rating_count": p.rating_count,
        "in_stock": total_stock > 0 or not p.track_inventory,
        "available_stock": total_stock,
        "specifications": p.specifications,
        "images": [
            {"id": img.id, "url": img.image_url, "alt_text": img.alt_text, "is_primary": img.is_primary}
            for img in p.images
        ],
        "variants": [
            {
                "id": v.id,
                "sku": v.sku,
                "title": v.title,
                "colour": v.colour,
                "size": v.size,
                "model_name": v.model_name,
                "capacity": v.capacity,
                "weight": v.weight,
                "pack_quantity": v.pack_quantity,
                "mrp": float(v.mrp),
                "selling_price": float(v.selling_price),
                "wholesale_price": float(v.wholesale_price) if (include_wholesale and v.wholesale_price is not None) else None,
                "available_stock": stock_map.get(v.id, 0) if p.track_inventory else 9999,
            }
            for v in p.variants
            if v.is_active
        ],
    }


def _get_stock_map(db: Session, variant_ids: List[int]) -> Dict[int, int]:
    if not variant_ids:
        return {}
    rows = db.execute(
        select(Inventory.variant_id, func.sum(Inventory.quantity_on_hand - Inventory.quantity_reserved))
        .where(Inventory.variant_id.in_(variant_ids))
        .group_by(Inventory.variant_id)
    ).all()
    return {vid: max(0, int(avail or 0)) for vid, avail in rows}


@router.get("/products")
def list_products(
    q: Optional[str] = None,
    category_slug: Optional[str] = None,
    category_id: Optional[int] = None,
    brand_id: Optional[int] = None,
    size: Optional[str] = None,
    colour: Optional[str] = None,
    in_stock: Optional[bool] = None,
    min_price: Optional[Decimal] = None,
    max_price: Optional[Decimal] = None,
    featured: Optional[bool] = None,
    trending: Optional[bool] = None,
    deals: Optional[bool] = None,
    include_drafts: bool = False,
    sort: str = "relevance",
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    include_wholesale = _can_view_wholesale(current_user)
    is_staff = bool(current_user and current_user.is_staff)
    show_drafts = bool(include_drafts and is_staff)
    cache_key = None
    if not include_wholesale and not is_staff:
        cache_key = (
            f"products:public:{q}:{category_slug}:{category_id}:{brand_id}:{size}:{colour}:"
            f"{in_stock}:{min_price}:{max_price}:{featured}:{trending}:{deals}:{sort}:{page}:{page_size}"
        )
        cached = cache_get(cache_key)
        if cached is not None:
            return cached

    filter_stmt = select(Product.id).where(Product.status == "active")
    if not show_drafts:
        filter_stmt = filter_stmt.where(Product.publication_status == "published")

    if q:
        term = f"%{q.strip()}%"
        brand_ids = list(db.execute(select(Brand.id).where(Brand.name.ilike(term))).scalars().all())
        cat_ids = list(db.execute(select(Category.id).where(Category.name.ilike(term))).scalars().all())
        conds = [
            Product.name.ilike(term),
            Product.sku.ilike(term),
            Product.short_description.ilike(term),
            Product.pack_size.ilike(term),
            Product.model_number.ilike(term),
        ]
        if brand_ids:
            conds.append(Product.brand_id.in_(brand_ids))
        if cat_ids:
            conds.append(Product.category_id.in_(cat_ids))
        filter_stmt = filter_stmt.where(or_(*conds))

    if category_slug:
        cat = db.execute(select(Category).where(Category.slug == category_slug)).scalar_one_or_none()
        if cat:
            sub_ids = list(db.execute(select(Category.id).where(Category.parent_id == cat.id)).scalars().all())
            filter_stmt = filter_stmt.where(Product.category_id.in_([cat.id] + sub_ids))
        else:
            return {"items": [], "total": 0, "page": page, "page_size": page_size}
    elif category_id:
        sub_ids = list(db.execute(select(Category.id).where(Category.parent_id == category_id)).scalars().all())
        filter_stmt = filter_stmt.where(Product.category_id.in_([category_id] + sub_ids))

    if brand_id:
        filter_stmt = filter_stmt.where(Product.brand_id == brand_id)
    if size:
        s_term = f"%{size.strip()}%"
        v_pids = list(db.execute(select(ProductVariant.product_id).where(ProductVariant.size.ilike(s_term))).scalars().all())
        filter_stmt = filter_stmt.where(Product.id.in_(v_pids) if v_pids else Product.id == -1)
    if colour:
        c_term = f"%{colour.strip()}%"
        v_pids = list(db.execute(select(ProductVariant.product_id).where(ProductVariant.colour.ilike(c_term))).scalars().all())
        filter_stmt = filter_stmt.where(Product.id.in_(v_pids) if v_pids else Product.id == -1)
    if min_price is not None:
        filter_stmt = filter_stmt.where(Product.selling_price >= min_price)
    if max_price is not None:
        filter_stmt = filter_stmt.where(Product.selling_price <= max_price)
    if featured is not None:
        filter_stmt = filter_stmt.where(Product.is_featured == featured)
    if trending is not None:
        filter_stmt = filter_stmt.where(Product.is_trending == trending)
    if deals is not None:
        filter_stmt = filter_stmt.where(Product.is_deal_of_day == deals)
    if in_stock is True:
        in_stock_pids = (
            select(Inventory.product_id)
            .group_by(Inventory.product_id)
            .having(func.sum(Inventory.quantity_on_hand - Inventory.quantity_reserved) > 0)
        )
        filter_stmt = filter_stmt.where(or_(Product.track_inventory == False, Product.id.in_(in_stock_pids)))

    total = db.execute(select(func.count()).select_from(filter_stmt.subquery())).scalar() or 0
    if total == 0:
        result = {"items": [], "total": 0, "page": page, "page_size": page_size}
        if cache_key:
            cache_set(cache_key, result, ttl_seconds=60)
        return result

    stmt = (
        select(Product)
        .options(selectinload(Product.category), selectinload(Product.brand), selectinload(Product.images), selectinload(Product.variants))
        .where(Product.id.in_(filter_stmt))
    )
    if sort == "price_asc":
        stmt = stmt.order_by(case((Product.selling_price <= 0, 1), else_=0), Product.selling_price.asc())
    elif sort == "price_desc":
        stmt = stmt.order_by(Product.selling_price.desc())
    elif sort == "newest":
        stmt = stmt.order_by(Product.created_at.desc())
    elif sort == "rating":
        stmt = stmt.order_by(Product.rating_avg.desc())
    elif sort == "popular":
        stmt = stmt.order_by(Product.is_trending.desc(), Product.is_featured.desc(), Product.rating_count.desc(), Product.id.desc())
    elif sort == "discount":
        stmt = stmt.order_by(
            case(
                (Product.mrp > Product.selling_price, (Product.mrp - Product.selling_price) / func.nullif(Product.mrp, 0)),
                else_=0,
            ).desc(),
            Product.id.desc(),
        )
    else:
        stmt = stmt.order_by(Product.id.desc())

    start = (page - 1) * page_size
    items = db.execute(stmt.offset(start).limit(page_size)).scalars().all()

    v_ids = [v.id for p in items for v in p.variants]
    stock_map = _get_stock_map(db, v_ids)
    is_staff = bool(current_user and current_user.is_staff)
    reorder_map = _get_reorder_map(db, v_ids) if is_staff else None
    result = {
        "items": [
            _serialize_product(p, stock_map, include_wholesale=include_wholesale, include_cost=is_staff, reorder_map=reorder_map)
            for p in items
        ],
        "total": int(total),
        "page": page,
        "page_size": page_size,
    }
    if cache_key:
        cache_set(cache_key, result, ttl_seconds=60)
    return result


@router.get("/products/{slug_or_id}")
def get_product_detail(
    slug_or_id: str,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    decoded_slug = unquote(slug_or_id).strip()
    stmt = select(Product).options(
        selectinload(Product.category),
        selectinload(Product.brand),
        selectinload(Product.images),
        selectinload(Product.variants),
    )
    if decoded_slug.isdigit():
        stmt = stmt.where(Product.id == int(decoded_slug))
    else:
        stmt = stmt.where(or_(Product.slug == slug_or_id, Product.slug == decoded_slug))
    product = db.execute(stmt).scalar_one_or_none()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found.")
    if (product.status != "active" or product.publication_status in {"draft", "unpublished", "archived"}) and not (current_user and current_user.is_staff):
        raise HTTPException(status_code=404, detail="Product not found.")

    stock_map = _get_stock_map(db, [v.id for v in product.variants])
    reviews = db.execute(
        select(ProductReview).where(ProductReview.product_id == product.id, ProductReview.is_approved == True).order_by(ProductReview.id.desc())
    ).scalars().all()
    questions = db.execute(
        select(ProductQuestion).where(ProductQuestion.product_id == product.id).order_by(ProductQuestion.id.desc())
    ).scalars().all()

    is_staff = bool(current_user and current_user.is_staff)
    reorder_map = _get_reorder_map(db, [v.id for v in product.variants]) if is_staff else None
    data = _serialize_product(
        product,
        stock_map,
        include_wholesale=_can_view_wholesale(current_user),
        include_cost=is_staff,
        reorder_map=reorder_map,
    )
    data["reviews"] = [
        {"id": r.id, "rating": r.rating, "title": r.title, "comment": r.comment, "created_at": r.created_at}
        for r in reviews
    ]
    data["questions"] = [
        {"id": q.id, "question": q.question, "answer": q.answer, "created_at": q.created_at}
        for q in questions
    ]
    return data


@router.post("/products", status_code=status.HTTP_201_CREATED)
def create_product(
    payload: ProductCreate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    if not db.get(Category, payload.category_id):
        raise HTTPException(status_code=404, detail="Category not found.")
    if payload.mrp < 0 or payload.selling_price < 0 or (payload.wholesale_price is not None and payload.wholesale_price < 0):
        raise HTTPException(status_code=400, detail="Prices cannot be negative.")
    if payload.selling_price <= 0:
        raise HTTPException(status_code=400, detail="Selling price must be greater than ₹0 for published products.")
    if payload.mrp > 0 and payload.selling_price > payload.mrp:
        raise HTTPException(status_code=400, detail="Selling price cannot exceed MRP.")
    clean_name = sanitize_plain_text(payload.name) or ""
    if len(clean_name) < 2:
        raise HTTPException(status_code=400, detail="Product name must contain valid text.")
    slug = _slugify(payload.slug) if payload.slug else _slugify(f"{clean_name}-{payload.sku}")
    if db.execute(select(Product).where(or_(Product.sku == payload.sku, Product.slug == slug))).scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Product with this SKU or slug already exists.")

    product = Product(
        category_id=payload.category_id,
        brand_id=payload.brand_id,
        name=clean_name,
        slug=slug,
        sku=payload.sku.strip(),
        barcode=payload.barcode,
        short_description=sanitize_plain_text(payload.short_description),
        description=sanitize_plain_text(payload.description),
        product_type=payload.product_type,
        track_inventory=payload.track_inventory,
        is_customizable=payload.is_customizable,
        cost_price=payload.cost_price,
        mrp=payload.mrp,
        selling_price=payload.selling_price,
        wholesale_price=payload.wholesale_price,
        gst_rate=payload.gst_rate,
        hsn_code=payload.hsn_code,
        unit_of_measurement=payload.unit_of_measurement,
        min_order_qty=payload.min_order_qty,
        wholesale_min_qty=payload.wholesale_min_qty,
        warranty_info=payload.warranty_info,
        is_featured=payload.is_featured,
        is_trending=payload.is_trending,
        is_deal_of_day=payload.is_deal_of_day,
        verification_status="verified",
        publication_status=payload.publication_status or "published",
        status="active",
        specifications=payload.specifications,
    )
    db.add(product)
    db.flush()

    for idx, url in enumerate(payload.image_urls):
        db.add(ProductImage(product_id=product.id, image_url=url, display_order=idx, is_primary=(idx == 0)))

    primary_loc = db.execute(select(StockLocation).where(StockLocation.is_primary == True)).scalar_one_or_none()
    if not primary_loc:
        primary_loc = StockLocation(name="Main Store", code="MAIN-STORE", is_primary=True)
        db.add(primary_loc)
        db.flush()

    variants_in = payload.variants or [
        VariantIn(sku=payload.sku, title="Standard", mrp=payload.mrp, selling_price=payload.selling_price, wholesale_price=payload.wholesale_price, initial_stock=0)
    ]
    for v_in in variants_in:
        var = ProductVariant(
            product_id=product.id,
            sku=v_in.sku,
            title=v_in.title,
            colour=v_in.colour,
            size=v_in.size,
            model_name=v_in.model_name,
            capacity=v_in.capacity,
            weight=v_in.weight,
            pack_quantity=v_in.pack_quantity,
            mrp=v_in.mrp,
            selling_price=v_in.selling_price,
            wholesale_price=v_in.wholesale_price,
        )
        db.add(var)
        db.flush()
        inv = Inventory(
            location_id=primary_loc.id,
            product_id=product.id,
            variant_id=var.id,
            quantity_on_hand=max(0, v_in.initial_stock),
            quantity_reserved=0,
            reorder_level=max(0, payload.low_stock_threshold),
        )
        db.add(inv)
        db.flush()
        if v_in.initial_stock > 0:
            db.add(StockMovement(
                inventory_id=inv.id,
                movement_type="purchase_in",
                quantity_delta=v_in.initial_stock,
                balance_after=v_in.initial_stock,
                reference_type="product_create",
                reference_id=str(product.id),
                note="Initial stock",
                actor_user_id=admin.id,
            ))

    record_audit_log(db, admin.id, "product.create", "product", str(product.id), {"sku": product.sku}, request)
    db.commit()
    cache_invalidate_prefix("products:public:")
    cache_invalidate_prefix("categories:")
    return {"id": product.id, "slug": product.slug, "sku": product.sku}


@router.patch("/products/{product_id}")
def update_product(
    product_id: int,
    payload: ProductUpdate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    product = db.execute(
        select(Product).options(selectinload(Product.variants)).where(Product.id == product_id)
    ).scalar_one_or_none()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found.")
    updates = payload.model_dump(exclude_unset=True)
    reason = updates.pop("price_change_reason", None)
    stock_qty = updates.pop("stock_quantity", None)
    low_stock_thr = updates.pop("low_stock_threshold", None)
    stock_reason = updates.pop("stock_change_reason", None)
    colour_val = updates.pop("colour", None)
    size_val = updates.pop("size", None)

    if "sku" in updates and updates["sku"] is not None:
        new_sku = updates["sku"].strip()
        if not new_sku:
            raise HTTPException(status_code=400, detail="SKU cannot be empty.")
        dup_sku = db.execute(select(Product).where(Product.sku == new_sku, Product.id != product_id)).scalar_one_or_none()
        if dup_sku:
            raise HTTPException(status_code=409, detail=f"SKU '{new_sku}' is already in use by another product.")
        old_sku = product.sku
        updates["sku"] = new_sku
        if len(product.variants) == 1 and product.variants[0].sku == old_sku:
            product.variants[0].sku = new_sku

    new_mrp = updates.get("mrp", product.mrp)
    new_selling = updates.get("selling_price", product.selling_price)
    new_wholesale = updates.get("wholesale_price", product.wholesale_price)
    new_cost = updates.get("cost_price", product.cost_price)

    if new_mrp is not None and new_mrp < 0:
        raise HTTPException(status_code=400, detail="MRP cannot be negative.")
    if new_selling is not None and new_selling < 0:
        raise HTTPException(status_code=400, detail="Selling price cannot be negative.")
    if new_wholesale is not None and new_wholesale < 0:
        raise HTTPException(status_code=400, detail="Wholesale price cannot be negative.")
    if new_cost is not None and new_cost < 0:
        raise HTTPException(status_code=400, detail="Cost price cannot be negative.")
    if new_mrp is not None and new_mrp > 0 and new_selling is not None and new_selling > new_mrp:
        raise HTTPException(status_code=400, detail="Selling price cannot exceed MRP.")

    old_selling = product.selling_price
    for text_key in ("name", "short_description", "description"):
        if text_key in updates and updates[text_key] is not None:
            updates[text_key] = sanitize_plain_text(updates[text_key])
    for k, v in updates.items():
        setattr(product, k, v)

    # Update variant colour/size/model_name if supplied
    if product.variants and (colour_val is not None or size_val is not None or "model_number" in updates):
        pv = product.variants[0]
        if colour_val is not None:
            pv.colour = colour_val or None
        if size_val is not None:
            pv.size = size_val or None
        if "model_number" in updates:
            pv.model_name = updates["model_number"]
        specs = dict(product.specifications or {})
        if colour_val is not None:
            specs["colour"] = colour_val
        if size_val is not None:
            specs["size"] = size_val
        if "model_number" in updates:
            specs["model_number"] = updates["model_number"]
        product.specifications = specs

    # Atomic stock & low-stock threshold update directly from Product Edit form
    if stock_qty is not None or low_stock_thr is not None:
        if stock_qty is not None and stock_qty < 0:
            raise HTTPException(status_code=400, detail="Stock quantity cannot be negative.")
        if low_stock_thr is not None and low_stock_thr < 0:
            raise HTTPException(status_code=400, detail="Low-stock threshold cannot be negative.")
        if not product.variants:
            pv = ProductVariant(
                product_id=product.id,
                sku=product.sku,
                title="Standard",
                mrp=product.mrp,
                selling_price=product.selling_price,
                wholesale_price=product.wholesale_price,
            )
            db.add(pv)
            db.flush()
            product.variants.append(pv)
        pv = product.variants[0]
        inv = db.execute(
            select(Inventory).where(Inventory.variant_id == pv.id).with_for_update()
        ).scalar_one_or_none()
        if not inv:
            primary_loc = db.execute(select(StockLocation).where(StockLocation.is_primary == True)).scalar_one_or_none()
            if not primary_loc:
                primary_loc = StockLocation(name="Main Store", code="MAIN-STORE", is_primary=True)
                db.add(primary_loc)
                db.flush()
            inv = Inventory(
                location_id=primary_loc.id,
                product_id=product.id,
                variant_id=pv.id,
                quantity_on_hand=0,
                quantity_reserved=0,
                reorder_level=5,
            )
            db.add(inv)
            db.flush()
        if stock_qty is not None:
            if stock_qty < inv.quantity_reserved:
                raise HTTPException(
                    status_code=400,
                    detail=f"Stock ({stock_qty}) cannot be less than reserved stock ({inv.quantity_reserved}).",
                )
            delta = stock_qty - inv.quantity_on_hand
            inv.quantity_on_hand = stock_qty
            if delta != 0:
                db.add(StockMovement(
                    inventory_id=inv.id,
                    movement_type="purchase_in" if delta > 0 else "adjustment",
                    quantity_delta=delta,
                    balance_after=stock_qty,
                    reference_type="product_edit",
                    reference_id=str(product.id),
                    note=stock_reason or "Product Edit Stock Update",
                    actor_user_id=admin.id,
                ))
        if low_stock_thr is not None:
            inv.reorder_level = low_stock_thr

    # Keep variant prices synchronized with product-level price updates so PDP, Cart, Checkout & Invoices stay live
    if any(k in updates for k in ("selling_price", "mrp", "wholesale_price")):
        for var in product.variants:
            if "selling_price" in updates and updates["selling_price"] is not None:
                var.selling_price = updates["selling_price"]
            if "mrp" in updates and updates["mrp"] is not None:
                var.mrp = updates["mrp"]
            if "wholesale_price" in updates:
                var.wholesale_price = updates["wholesale_price"]

    if "selling_price" in updates and updates["selling_price"] is not None and updates["selling_price"] != old_selling:
        db.add(ProductPriceHistory(
            product_id=product.id,
            previous_online_reference_price=old_selling,
            new_online_reference_price=updates["selling_price"],
            source_name=reason or "Admin Live Price Update",
            price_difference=updates["selling_price"] - old_selling,
            update_status="approved",
            approved_by_id=admin.id,
        ))

    record_audit_log(
        db,
        admin.id,
        "product.update",
        "product",
        str(product.id),
        {k: (float(v) if isinstance(v, Decimal) else v) for k, v in updates.items()},
        request,
    )
    db.commit()
    cache_invalidate_prefix("products:public:")
    cache_invalidate_prefix("categories:")
    return {
        "message": "Product updated",
        "id": product.id,
        "mrp": float(product.mrp),
        "selling_price": float(product.selling_price),
        "status": product.status,
    }


class ReviewCreate(BaseModel):
    rating: int = Field(ge=1, le=5)
    title: Optional[str] = None
    comment: Optional[str] = None


@router.post("/products/{product_id}/reviews", status_code=status.HTTP_201_CREATED)
def add_review(
    product_id: int,
    payload: ReviewCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    product = db.get(Product, product_id)
    if not product:
        raise HTTPException(status_code=404, detail="Product not found.")
    rev = ProductReview(
        product_id=product_id,
        user_id=user.id,
        rating=payload.rating,
        title=payload.title,
        comment=payload.comment,
    )
    db.add(rev)
    db.flush()
    avg_rating, cnt = db.execute(
        select(func.avg(ProductReview.rating), func.count(ProductReview.id)).where(ProductReview.product_id == product_id)
    ).one()
    product.rating_avg = Decimal(str(round(float(avg_rating or 0), 2)))
    product.rating_count = int(cnt or 0)
    db.commit()
    return {"id": rev.id, "message": "Review submitted"}


@router.get("/bff/storefront")
def bff_storefront(
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    from app.api.v1.settings import get_public_settings

    include_wholesale = _can_view_wholesale(current_user)
    if not include_wholesale:
        cached = cache_get("bff:storefront:public")
        if cached is not None:
            return cached

    pub_settings = get_public_settings(db=db)
    cats = list_categories(include_inactive=False, db=db)
    featured = list_products(featured=True, page=1, page_size=8, db=db, current_user=current_user)
    deals = list_products(deals=True, page=1, page_size=8, db=db, current_user=current_user)
    trending = list_products(trending=True, page=1, page_size=8, db=db, current_user=current_user)
    result = {
        "settings": pub_settings,
        "categories": cats.get("categories", []),
        "featured": featured.get("items", []),
        "deals": deals.get("items", []),
        "trending": trending.get("items", []),
    }
    if not include_wholesale:
        cache_set("bff:storefront:public", result, ttl_seconds=60)
    return result
