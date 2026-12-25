import csv
from datetime import datetime, timezone
from decimal import Decimal
import io
import re
import secrets
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile, status
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.cache import cache_invalidate_prefix
from app.core.database import get_db
from app.core.deps import record_audit_log, require_permissions
from app.core.storage import ALLOWED_IMAGE_EXTENSIONS, save_uploaded_file
from app.models.auth import User
from app.models.catalogue import (
    Brand,
    Category,
    Product,
    ProductImage,
    ProductImportBatch,
    ProductPriceHistory,
    ProductVariant,
)
from app.models.inventory import Inventory, StockLocation

router = APIRouter(prefix="/catalogue-manager", tags=["Real Product Catalogue Manager"])


def _slugify(text: str) -> str:
    return re.sub(r"[^a-zA-Z0-9]+", "-", text.strip().lower()).strip("-") or "item"


class ImportImageIn(BaseModel):
    image_url: str
    source_website: Optional[str] = None
    source_page: Optional[str] = None
    usage_permission_status: str = "reference_only_awaiting_permission"
    image_type: str = "primary"


class ImportProductRow(BaseModel):
    product_name: str
    brand_name: Optional[str] = None
    manufacturer: Optional[str] = None
    category_slug: str
    subcategory_slug: Optional[str] = None
    subcategory_name: Optional[str] = None
    product_type: str = "physical"
    model_number: Optional[str] = None
    sku: str
    barcode: Optional[str] = None
    colour: Optional[str] = None
    size: Optional[str] = None
    short_description: Optional[str] = None
    full_description: Optional[str] = None
    specifications: Dict[str, Any] = Field(default_factory=dict)
    mrp: Decimal
    online_reference_price: Optional[Decimal] = None
    shop_selling_price: Optional[Decimal] = None
    wholesale_price: Optional[Decimal] = None
    gst_rate: Decimal = Decimal("18.00")
    unit: str = "piece"
    pack_size: Optional[str] = None
    country_of_origin: Optional[str] = None
    warranty: Optional[str] = None
    source_url: Optional[str] = None
    source_name: Optional[str] = None
    image_rights_status: str = "awaiting_permission"
    verification_status: str = "verified"
    publication_status: str = "published"
    images: List[ImportImageIn] = Field(default_factory=list)


class BulkImportPayload(BaseModel):
    source_format: str = "json"
    items: List[ImportProductRow]


def _validate_import_items(db: Session, items: List[ImportProductRow]) -> dict:
    cats = {c.slug: c for c in db.execute(select(Category)).scalars().all()}
    existing_skus = set(db.execute(select(Product.sku)).scalars().all())
    seen_skus = set()

    valid_rows = []
    duplicates = []
    errors = []

    for idx, row in enumerate(items):
        sku = row.sku.strip()
        if not row.product_name.strip() or not sku:
            errors.append({"row": idx + 1, "sku": sku, "reason": "Missing product_name or sku"})
            continue
        if row.mrp < 0 or (row.online_reference_price is not None and row.online_reference_price < 0):
            errors.append({"row": idx + 1, "sku": sku, "reason": "Negative price not allowed"})
            continue
        target_slug = (row.subcategory_slug or row.category_slug).strip()
        if target_slug not in cats:
            errors.append({"row": idx + 1, "sku": sku, "reason": f"Unknown category/subcategory slug '{target_slug}'"})
            continue
        if sku in existing_skus or sku in seen_skus:
            duplicates.append({"row": idx + 1, "sku": sku, "product_name": row.product_name})
            continue
        seen_skus.add(sku)
        valid_rows.append(row)

    return {
        "total_rows": len(items),
        "valid_count": len(valid_rows),
        "duplicate_count": len(duplicates),
        "error_count": len(errors),
        "duplicates": duplicates,
        "errors": errors,
        "valid_rows": valid_rows,
    }


@router.post("/import/preview")
def preview_bulk_import(
    payload: BulkImportPayload,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("products:manage")),
):
    res = _validate_import_items(db, payload.items)
    return {
        "total_rows": res["total_rows"],
        "valid_count": res["valid_count"],
        "duplicate_count": res["duplicate_count"],
        "error_count": res["error_count"],
        "duplicates": res["duplicates"],
        "errors": res["errors"],
        "sample_valid": [
            {"sku": r.sku, "product_name": r.product_name, "category_slug": r.category_slug, "mrp": float(r.mrp)}
            for r in res["valid_rows"][:10]
        ],
    }


@router.post("/import/commit", status_code=status.HTTP_201_CREATED)
def commit_bulk_import(
    payload: BulkImportPayload,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    res = _validate_import_items(db, payload.items)
    cats = {c.slug: c for c in db.execute(select(Category)).scalars().all()}
    brands = {b.name.lower(): b for b in db.execute(select(Brand)).scalars().all()}
    primary_loc = db.execute(select(StockLocation).where(StockLocation.is_primary == True)).scalar_one_or_none()
    if not primary_loc:
        primary_loc = StockLocation(name="Main Retail Store", code="MAIN-STORE", is_primary=True)
        db.add(primary_loc)
        db.flush()

    batch = ProductImportBatch(
        batch_code=f"IMP-{secrets.token_hex(4).upper()}",
        source_format=payload.source_format,
        total_rows=res["total_rows"],
        imported_count=0,
        skipped_duplicate_count=res["duplicate_count"],
        failed_count=res["error_count"],
        status="committed",
        created_by_id=admin.id,
        report={"duplicates": res["duplicates"], "errors": res["errors"]},
    )
    db.add(batch)
    db.flush()

    now = datetime.now(timezone.utc)
    imported = 0
    for row in res["valid_rows"]:
        cat = cats[(row.subcategory_slug or row.category_slug).strip()]
        brand_id = None
        if row.brand_name and row.brand_name.strip():
            b_key = row.brand_name.strip().lower()
            brand = brands.get(b_key)
            if not brand:
                b_slug = _slugify(row.brand_name)
                if db.execute(select(Brand).where(Brand.slug == b_slug)).scalar_one_or_none():
                    b_slug = f"{b_slug}-{secrets.token_hex(2)}"
                brand = Brand(name=row.brand_name.strip(), slug=b_slug)
                db.add(brand)
                db.flush()
                brands[b_key] = brand
            brand_id = brand.id

        slug = f"{_slugify(row.product_name)}-{row.sku.lower()}"
        if db.execute(select(Product).where(Product.slug == slug)).scalar_one_or_none():
            slug = f"{slug}-{secrets.token_hex(2)}"

        # Never auto-publish unverified products; keep shop selling price distinct from online reference price
        shop_price = row.shop_selling_price if row.shop_selling_price is not None else (row.online_reference_price or row.mrp)
        pub_status = row.publication_status if row.verification_status == "verified" else "draft"
        prod_status = "active" if pub_status == "published" else "draft"

        prod = Product(
            category_id=cat.id,
            brand_id=brand_id,
            name=row.product_name.strip(),
            slug=slug,
            sku=row.sku.strip(),
            barcode=row.barcode,
            short_description=row.short_description,
            description=row.full_description or row.short_description,
            product_type=row.product_type,
            track_inventory=(row.product_type == "physical"),
            is_customizable=(row.product_type == "customizable"),
            mrp=row.mrp,
            online_reference_price=row.online_reference_price,
            selling_price=shop_price,
            wholesale_price=row.wholesale_price,
            gst_rate=row.gst_rate,
            model_number=row.model_number,
            pack_size=row.pack_size,
            unit_of_measurement=row.unit,
            manufacturer=row.manufacturer,
            country_of_origin=row.country_of_origin,
            warranty_info=row.warranty,
            source_url=row.source_url,
            source_name=row.source_name,
            price_verified_at=now if row.online_reference_price is not None else None,
            image_rights_status=row.image_rights_status,
            verification_status=row.verification_status,
            publication_status=pub_status,
            status=prod_status,
            import_batch_id=batch.id,
            specifications=row.specifications,
        )
        db.add(prod)
        db.flush()

        for img_idx, img in enumerate(row.images):
            db.add(ProductImage(
                product_id=prod.id,
                image_url=img.image_url,
                alt_text=row.product_name.strip(),
                display_order=img_idx,
                is_primary=(img_idx == 0),
                source_website=img.source_website or row.source_name,
                source_page=img.source_page or row.source_url,
                usage_permission_status=img.usage_permission_status,
                image_type=img.image_type,
            ))

        var = ProductVariant(
            product_id=prod.id,
            sku=row.sku.strip(),
            barcode=row.barcode,
            title=row.pack_size or "Standard",
            colour=row.colour,
            size=row.size,
            model_name=row.model_number,
            mrp=row.mrp,
            selling_price=shop_price,
            wholesale_price=row.wholesale_price,
        )
        db.add(var)
        db.flush()

        # Physical shop stock starts at 0 until verified by shop inventory
        db.add(Inventory(
            location_id=primary_loc.id,
            product_id=prod.id,
            variant_id=var.id,
            quantity_on_hand=0,
            quantity_reserved=0,
        ))

        if row.online_reference_price is not None:
            db.add(ProductPriceHistory(
                product_id=prod.id,
                previous_online_reference_price=None,
                new_online_reference_price=row.online_reference_price,
                source_name=row.source_name,
                source_url=row.source_url,
                price_difference=Decimal("0.00"),
                update_status="approved" if row.verification_status == "verified" else "pending_approval",
                verified_at=now,
                approved_by_id=admin.id,
            ))
        imported += 1

    batch.imported_count = imported
    record_audit_log(db, admin.id, "catalogue.bulk_import", "product_import_batch", str(batch.id), {"imported": imported}, request)
    db.commit()
    return {
        "batch_id": batch.id,
        "batch_code": batch.batch_code,
        "imported_count": imported,
        "skipped_duplicate_count": res["duplicate_count"],
        "failed_count": res["error_count"],
    }


@router.post("/import/csv")
async def import_csv_file(
    file: UploadFile = File(...),
    commit: bool = False,
    request: Request = None,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    content = (await file.read()).decode("utf-8-sig")
    reader = csv.DictReader(io.StringIO(content))
    items: List[ImportProductRow] = []
    for row in reader:
        items.append(ImportProductRow(
            product_name=row.get("product_name", ""),
            brand_name=row.get("brand_name") or None,
            manufacturer=row.get("manufacturer") or None,
            category_slug=row.get("category_slug", ""),
            model_number=row.get("model_number") or None,
            sku=row.get("sku", ""),
            short_description=row.get("short_description") or None,
            mrp=Decimal(row.get("mrp") or "0"),
            online_reference_price=Decimal(row["online_reference_price"]) if row.get("online_reference_price") else None,
            shop_selling_price=Decimal(row["shop_selling_price"]) if row.get("shop_selling_price") else None,
            pack_size=row.get("pack_size") or None,
            source_name=row.get("source_name") or None,
            source_url=row.get("source_url") or None,
        ))
    payload = BulkImportPayload(source_format="csv", items=items)
    if commit:
        return commit_bulk_import(payload, request, db, admin)
    return preview_bulk_import(payload, db, admin)


@router.post("/import/{batch_id}/rollback")
def rollback_import_batch(
    batch_id: int,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    batch = db.get(ProductImportBatch, batch_id)
    if not batch:
        raise HTTPException(status_code=404, detail="Import batch not found.")
    if batch.status == "rolled_back":
        raise HTTPException(status_code=400, detail="Batch already rolled back.")

    products = db.execute(select(Product).where(Product.import_batch_id == batch.id)).scalars().all()
    for p in products:
        p.status = "archived"
        p.publication_status = "archived"
    batch.status = "rolled_back"
    record_audit_log(db, admin.id, "catalogue.batch_rollback", "product_import_batch", str(batch.id), {"archived_count": len(products)}, request)
    db.commit()
    return {"batch_id": batch.id, "status": "rolled_back", "archived_products": len(products)}


@router.get("/batches")
def list_import_batches(db: Session = Depends(get_db), _: User = Depends(require_permissions("products:manage"))):
    rows = db.execute(select(ProductImportBatch).order_by(ProductImportBatch.id.desc())).scalars().all()
    return {
        "batches": [
            {
                "id": b.id,
                "batch_code": b.batch_code,
                "source_format": b.source_format,
                "total_rows": b.total_rows,
                "imported_count": b.imported_count,
                "skipped_duplicate_count": b.skipped_duplicate_count,
                "failed_count": b.failed_count,
                "status": b.status,
                "created_at": b.created_at,
            }
            for b in rows
        ]
    }


@router.get("/products")
def manager_list_products(
    verification_status: Optional[str] = None,
    publication_status: Optional[str] = None,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("products:manage")),
):
    stmt = select(Product).options(selectinload(Product.category), selectinload(Product.brand), selectinload(Product.images)).order_by(Product.id.desc())
    if verification_status:
        stmt = stmt.where(Product.verification_status == verification_status)
    if publication_status:
        stmt = stmt.where(Product.publication_status == publication_status)
    prods = db.execute(stmt).scalars().all()
    return {
        "items": [
            {
                "id": p.id,
                "sku": p.sku,
                "name": p.name,
                "brand_name": p.brand.name if p.brand else None,
                "category_name": p.category.name if p.category else None,
                "mrp": float(p.mrp),
                "online_reference_price": float(p.online_reference_price) if p.online_reference_price is not None else None,
                "shop_selling_price": float(p.selling_price),
                "source_name": p.source_name,
                "source_url": p.source_url,
                "price_verified_at": p.price_verified_at,
                "image_rights_status": p.image_rights_status,
                "verification_status": p.verification_status,
                "publication_status": p.publication_status,
                "image_count": len(p.images),
            }
            for p in prods
        ]
    }


class ApproveProductIn(BaseModel):
    shop_selling_price: Optional[Decimal] = None
    publish: bool = True


@router.post("/products/{product_id}/approve")
def approve_product(
    product_id: int,
    payload: ApproveProductIn,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    prod = db.get(Product, product_id)
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found.")
    if payload.shop_selling_price is not None:
        prod.selling_price = payload.shop_selling_price
        for v in prod.variants:
            v.selling_price = payload.shop_selling_price
    prod.verification_status = "verified"
    if payload.publish:
        prod.publication_status = "published"
        prod.status = "active"
    record_audit_log(db, admin.id, "catalogue.product_approve", "product", str(prod.id), payload.model_dump(mode="json"), request)
    db.commit()
    return {"id": prod.id, "verification_status": prod.verification_status, "publication_status": prod.publication_status}


class PriceCheckIn(BaseModel):
    new_online_reference_price: Decimal
    source_name: str
    source_url: Optional[str] = None


@router.post("/products/{product_id}/price-check")
def record_online_price_check(
    product_id: int,
    payload: PriceCheckIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("products:manage")),
):
    prod = db.get(Product, product_id)
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found.")
    prev = prod.online_reference_price
    diff = (payload.new_online_reference_price - prev) if prev is not None else Decimal("0.00")
    ph = ProductPriceHistory(
        product_id=prod.id,
        previous_online_reference_price=prev,
        new_online_reference_price=payload.new_online_reference_price,
        source_name=payload.source_name,
        source_url=payload.source_url,
        price_difference=diff,
        update_status="pending_approval",
    )
    prod.online_reference_price = payload.new_online_reference_price
    prod.price_verified_at = datetime.now(timezone.utc)
    # Note: Shop's approved selling_price is NEVER overwritten automatically!
    db.add(ph)
    db.commit()
    return {"id": ph.id, "price_difference": float(diff), "update_status": ph.update_status}


@router.get("/products/{product_id}/price-history")
def get_price_history(
    product_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("products:manage")),
):
    rows = db.execute(
        select(ProductPriceHistory).where(ProductPriceHistory.product_id == product_id).order_by(ProductPriceHistory.id.desc())
    ).scalars().all()
    return {
        "history": [
            {
                "id": h.id,
                "previous_online_reference_price": float(h.previous_online_reference_price) if h.previous_online_reference_price else None,
                "new_online_reference_price": float(h.new_online_reference_price),
                "source_name": h.source_name,
                "source_url": h.source_url,
                "price_difference": float(h.price_difference),
                "update_status": h.update_status,
                "verified_at": h.verified_at,
            }
            for h in rows
        ]
    }


@router.get("/export")
def export_catalogue_csv(
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("products:manage")),
):
    prods = db.execute(select(Product).options(selectinload(Product.category), selectinload(Product.brand))).scalars().all()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["sku", "product_name", "brand_name", "category_slug", "mrp", "online_reference_price", "shop_selling_price", "verification_status", "publication_status", "source_name", "source_url"])
    for p in prods:
        writer.writerow([
            p.sku,
            p.name,
            p.brand.name if p.brand else "",
            p.category.slug if p.category else "",
            p.mrp,
            p.online_reference_price or "",
            p.selling_price,
            p.verification_status,
            p.publication_status,
            p.source_name or "",
            p.source_url or "",
        ])
    return PlainTextResponse(buf.getvalue(), media_type="text/csv")


@router.post("/products/{product_id}/images/upload", status_code=status.HTTP_201_CREATED)
async def upload_product_image(
    product_id: int,
    file: UploadFile = File(...),
    is_primary: bool = False,
    alt_text: Optional[str] = None,
    request: Request = None,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    prod = db.get(Product, product_id)
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found.")
    if len(prod.images) >= 5:
        raise HTTPException(status_code=400, detail="Maximum 5 images allowed per product.")
    storage_key, _sha256, _size = await save_uploaded_file(
        file, folder="products", allowed_extensions=ALLOWED_IMAGE_EXTENSIONS, is_private=False
    )
    public_url = f"/media/{storage_key}"
    if is_primary:
        for img in prod.images:
            img.is_primary = False
    img = ProductImage(
        product_id=prod.id,
        image_url=public_url,
        alt_text=alt_text or prod.name,
        display_order=0 if is_primary else len(prod.images),
        is_primary=is_primary or len(prod.images) == 0,
        source_website="Client / Store Upload",
        usage_permission_status="client_uploaded",
        image_type="primary" if is_primary else "gallery",
    )
    prod.image_rights_status = "client_uploaded"
    db.add(img)
    record_audit_log(db, admin.id, "product.image_upload", "product", str(prod.id), {"url": public_url}, request)
    db.commit()
    db.refresh(img)
    cache_invalidate_prefix("products:public:")
    return {"id": img.id, "image_url": img.image_url, "is_primary": img.is_primary}


@router.delete("/images/{image_id}")
def delete_product_image(
    image_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("products:manage")),
):
    img = db.get(ProductImage, image_id)
    if not img:
        raise HTTPException(status_code=404, detail="Image not found.")
    db.delete(img)
    db.commit()
    cache_invalidate_prefix("products:public:")
    return {"message": "Image deleted"}


class ImageReorderPayload(BaseModel):
    image_ids: List[int]


@router.patch("/products/{product_id}/images/reorder")
def reorder_product_images(
    product_id: int,
    payload: ImageReorderPayload,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("products:manage")),
):
    """Reorder product gallery images (MF-02). First image becomes primary."""
    prod = db.get(Product, product_id)
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found.")
    by_id = {img.id: img for img in prod.images}
    ordered = [by_id[iid] for iid in payload.image_ids if iid in by_id]
    remaining = [img for img in prod.images if img.id not in set(payload.image_ids)]
    final_list = ordered + remaining
    for idx, img in enumerate(final_list):
        img.display_order = idx
        img.is_primary = (idx == 0)
        img.image_type = "primary" if idx == 0 else "gallery"
    db.commit()
    cache_invalidate_prefix("products:public:")
    return {"product_id": product_id, "order": [img.id for img in final_list]}


@router.patch("/products/{product_id}/images/{image_id}/primary")
def set_primary_product_image(
    product_id: int,
    image_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("products:manage")),
):
    prod = db.get(Product, product_id)
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found.")
    target = next((i for i in prod.images if i.id == image_id), None)
    if not target:
        raise HTTPException(status_code=404, detail="Image not found for this product.")
    for img in prod.images:
        img.is_primary = (img.id == image_id)
        img.image_type = "primary" if img.id == image_id else "gallery"
    db.commit()
    cache_invalidate_prefix("products:public:")
    return {"id": target.id, "is_primary": True}


@router.get("/image-dashboard")
def get_image_management_dashboard(
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("products:manage")),
):
    from sqlalchemy import func
    cats = db.execute(select(Category).where(Category.parent_id == None).order_by(Category.display_order)).scalars().all()
    prods = db.execute(select(Product).options(selectinload(Product.images))).scalars().all()
    all_images = db.execute(select(ProductImage)).scalars().all()

    total_products = len(prods)
    products_with_images = sum(1 for p in prods if len(p.images) > 0)
    products_missing_images = total_products - products_with_images
    pending_approval = sum(1 for img in all_images if img.usage_permission_status != "client_uploaded")

    # Duplicate image URL detection
    url_counts: Dict[str, int] = {}
    for img in all_images:
        url_counts[img.image_url] = url_counts.get(img.image_url, 0) + 1
    duplicate_images = sum(1 for c in url_counts.values() if c > 1)

    cat_stats = []
    for c in cats:
        sub_ids = list(db.execute(select(Category.id).where(Category.parent_id == c.id)).scalars().all())
        c_prods = [p for p in prods if p.category_id in ([c.id] + sub_ids)]
        c_with_img = sum(1 for p in c_prods if len(p.images) > 0)
        cat_stats.append({
            "category_id": c.id,
            "name": c.name,
            "slug": c.slug,
            "total_products": len(c_prods),
            "with_images": c_with_img,
            "missing_images": len(c_prods) - c_with_img,
        })

    return {
        "summary": {
            "total_categories": len(cats),
            "total_products": total_products,
            "total_images_imported": len(all_images),
            "successfully_mapped_products": products_with_images,
            "products_with_missing_images": products_missing_images,
            "duplicate_images": duplicate_images,
            "images_pending_approval": pending_approval,
        },
        "categories": cat_stats,
        "missing_image_products": [
            {"id": p.id, "sku": p.sku, "name": p.name, "category_id": p.category_id}
            for p in prods if len(p.images) == 0
        ][:50],
    }


@router.post("/import/xlsx")
async def import_xlsx_file(
    file: UploadFile = File(...),
    commit: bool = False,
    request: Request = None,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    import openpyxl
    content = await file.read()
    wb = openpyxl.load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    ws = wb.active
    rows_iter = ws.iter_rows(values_only=True)
    headers = [str(h or "").strip() for h in next(rows_iter, [])]
    items: List[ImportProductRow] = []
    for raw in rows_iter:
        row = dict(zip(headers, raw))
        sku = str(row.get("sku") or "").strip()
        name = str(row.get("product_name") or "").strip()
        if not sku and not name:
            continue
        raw_price = row.get("retail_price") or row.get("shop_selling_price")
        raw_mrp = row.get("mrp")
        items.append(ImportProductRow(
            product_name=name,
            brand_name=str(row.get("brand") or row.get("brand_name") or "").strip() or None,
            category_slug=str(row.get("category_slug") or "").strip(),
            subcategory_slug=str(row.get("subcategory_slug") or "").strip() or None,
            model_number=str(row.get("model_number") or "").strip() or None,
            sku=sku,
            colour=str(row.get("colour") or "").strip() or None,
            size=str(row.get("size") or "").strip() or None,
            short_description=str(row.get("description") or row.get("short_description") or "").strip() or None,
            mrp=Decimal(str(raw_mrp)) if raw_mrp not in (None, "", "None") else Decimal("0.00"),
            shop_selling_price=Decimal(str(raw_price)) if raw_price not in (None, "", "None") else Decimal("0.00"),
            pack_size=str(row.get("quantity") or row.get("pack_size") or "").strip() or None,
        ))
    payload = BulkImportPayload(source_format="xlsx", items=items)
    if commit:
        return commit_bulk_import(payload, request, db, admin)
    return preview_bulk_import(payload, db, admin)


@router.get("/summary")
def get_catalogue_summary(
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("products:manage")),
):
    prods = db.execute(select(Product).options(selectinload(Product.images))).scalars().all()
    batches = db.execute(select(ProductImportBatch)).scalars().all()
    total_products = len(prods)
    published_products = sum(1 for p in prods if p.publication_status == "published" and p.status == "active")
    draft_products = sum(1 for p in prods if p.publication_status == "draft" or p.status == "draft")
    without_images = sum(1 for p in prods if len(p.images) == 0)
    without_confirmed_prices = sum(1 for p in prods if p.verification_status != "verified" or (p.selling_price or 0) <= 0)
    return {
        "total_products": total_products,
        "published_products": published_products,
        "draft_products": draft_products,
        "without_images": without_images,
        "without_confirmed_prices": without_confirmed_prices,
        "duplicate_skips_total": sum(b.skipped_duplicate_count for b in batches),
        "failed_imports_total": sum(b.failed_count for b in batches),
        "import_batches": len(batches),
    }
