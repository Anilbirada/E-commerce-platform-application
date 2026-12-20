"""Convert all 324 extracted PDF page images to optimized WebP and import all 324
products from docs/catalogue/PRODUCT_CATALOGUE.json into PostgreSQL with full
re-import protection and batch tracking.
"""

from datetime import datetime, timezone
from decimal import Decimal
import json
from pathlib import Path
import re
import secrets
import sys
from typing import Dict

from PIL import Image
from sqlalchemy import select
from sqlalchemy.orm import Session

BACKEND_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_ROOT.parents[1]
sys.path.insert(0, str(BACKEND_ROOT))

from app.core.config import get_settings
from app.core.database import Base, SessionLocal, engine
from app.main import _ensure_catalogue_columns
import app.models  # noqa: F401
from app.models.catalogue import (
    Brand,
    Category,
    Product,
    ProductImage,
    ProductImportBatch,
    ProductVariant,
)
from app.models.inventory import Inventory, StockLocation

RAW_IMG_DIR = Path(
    r"C:\Users\anilb\.gemini\antigravity\brain\0a99a9cf-9e59-4836-a28b-acb6b4824bfc\scratch\pdf_raw_images"
)
CATALOGUE_JSON = REPO_ROOT / "docs" / "catalogue" / "PRODUCT_CATALOGUE.json"


def _slugify(text: str) -> str:
    return re.sub(r"[^a-zA-Z0-9]+", "-", text.strip().lower()).strip("-") or "item"


def convert_images_to_webp() -> Dict[int, str]:
    settings = get_settings()
    web_img_dir = REPO_ROOT / "apps" / "web" / "public" / "media" / "product-images" / "pdf-catalogue"
    storage_img_dir = Path(settings.LOCAL_STORAGE_PATH).resolve() / "public" / "product-images" / "pdf-catalogue"
    web_img_dir.mkdir(parents=True, exist_ok=True)
    storage_img_dir.mkdir(parents=True, exist_ok=True)

    url_map: Dict[int, str] = {}
    raw_files = sorted(RAW_IMG_DIR.glob("page_*.*")) if RAW_IMG_DIR.exists() else []
    if raw_files:
        for raw_path in raw_files:
            pno = int(raw_path.stem.split("_")[1])
            webp_name = f"page_{pno:03d}.webp"
            web_out = web_img_dir / webp_name
            stor_out = storage_img_dir / webp_name
            if not web_out.exists() or not stor_out.exists():
                with Image.open(raw_path) as im:
                    im = im.convert("RGB")
                    im.thumbnail((1000, 1000), Image.Resampling.LANCZOS)
                    im.save(web_out, "WEBP", quality=82, method=4)
                    im.save(stor_out, "WEBP", quality=82, method=4)
            url_map[pno] = f"/media/product-images/pdf-catalogue/{webp_name}"
    else:
        for web_out in sorted(web_img_dir.glob("page_*.webp")):
            pno = int(web_out.stem.split("_")[1])
            url_map[pno] = f"/media/product-images/pdf-catalogue/{web_out.name}"
    return url_map


def import_catalogue(db: Session, url_map: Dict[int, str]) -> dict:
    items = json.loads(CATALOGUE_JSON.read_text(encoding="utf-8"))
    cats = {c.slug: c for c in db.execute(select(Category)).scalars().all()}
    brands = {b.name.lower(): b for b in db.execute(select(Brand)).scalars().all()}
    existing_skus = set(db.execute(select(Product.sku)).scalars().all())
    existing_slugs = set(db.execute(select(Product.slug)).scalars().all())

    primary_loc = db.execute(select(StockLocation).where(StockLocation.is_primary == True)).scalar_one_or_none()
    if not primary_loc:
        primary_loc = StockLocation(name="Main Retail Store", code="MAIN-STORE", is_primary=True)
        db.add(primary_loc)
        db.flush()

    batch = ProductImportBatch(
        batch_code=f"PDF-E-COMMERCE-{secrets.token_hex(3).upper()}",
        source_format="pdf",
        total_rows=len(items),
        imported_count=0,
        skipped_duplicate_count=0,
        failed_count=0,
        status="committed",
        report={"source_file": "e commerce.pdf", "total_pages": 324},
    )
    db.add(batch)
    db.flush()

    featured_pages = {1, 41, 49, 50, 53, 57, 67, 80, 100, 151, 194, 217}
    trending_pages = {2, 54, 56, 60, 71, 105, 185, 190, 201, 249, 281, 324}

    # Pre-create any missing brands in one batch
    for row in items:
        brand_name = (row.get("brand") or "").strip()
        if brand_name and brand_name.lower() not in brands:
            b_slug = _slugify(brand_name)
            brand = Brand(name=brand_name, slug=b_slug)
            db.add(brand)
            brands[brand_name.lower()] = brand
    db.flush()

    imported = 0
    skipped = 0
    failed = 0
    errors = []
    pending_vars = []

    for row in items:
        sku = row["sku"].strip()
        if sku in existing_skus:
            skipped += 1
            continue

        cat_slug = row.get("subcategory_slug") or row.get("category_slug")
        cat = cats.get(cat_slug)
        if not cat:
            failed += 1
            errors.append({"sku": sku, "reason": f"Category slug '{cat_slug}' not found"})
            continue

        brand_name = (row.get("brand") or "").strip()
        brand_id = brands[brand_name.lower()].id if brand_name else None

        pno = row["page_number"]
        slug = f"{_slugify(row['product_name'])}-{sku.lower()}"
        if slug in existing_slugs:
            slug = f"{slug}-{secrets.token_hex(2)}"
        existing_slugs.add(slug)

        raw_price = row.get("retail_price")
        selling_price = Decimal(str(raw_price)) if raw_price is not None else Decimal("0.00")

        specs = dict(row.get("specifications") or {})
        specs.update({
            "pdf_page": pno,
            "colour": row.get("colour") or "",
            "size": row.get("size") or "",
            "price_status": "Pending client confirmation" if raw_price is None else "Handwritten pouch price (confirm type)",
        })

        prod = Product(
            category_id=cat.id,
            brand_id=brand_id,
            name=row["product_name"],
            slug=slug,
            sku=sku,
            short_description=f"{row['category']} — {row['subcategory']}" + (f" | {row['colour']}" if row.get("colour") else ""),
            description=row["description"],
            product_type="physical",
            track_inventory=True,
            is_customizable=False,
            mrp=Decimal("0.00"),
            selling_price=selling_price,
            wholesale_price=None,
            gst_rate=Decimal("3.00") if "Bangles" in row["category"] else Decimal("12.00"),
            model_number=row.get("model_number") or None,
            pack_size=row.get("quantity") or None,
            unit_of_measurement="piece",
            source_name="e commerce.pdf",
            source_url=f"pdf://e-commerce.pdf#page={pno}",
            image_rights_status="client_provided",
            verification_status="pending_review",
            publication_status="published",
            status="active",
            import_batch_id=batch.id,
            is_featured=(pno in featured_pages),
            is_trending=(pno in trending_pages),
            specifications=specs,
        )

        img_url = url_map.get(pno) or row["product_image"]
        prod.images.append(ProductImage(
            image_url=img_url,
            alt_text=row["product_name"],
            display_order=0,
            is_primary=True,
            source_website="Client PDF Catalogue",
            source_page=f"e commerce.pdf - Page {pno}",
            usage_permission_status="client_uploaded",
            image_type="primary",
        ))

        var = ProductVariant(
            sku=sku,
            title=row.get("quantity") or "Standard",
            colour=row.get("colour") or None,
            size=row.get("size") or None,
            model_name=row.get("model_number") or None,
            mrp=Decimal("0.00"),
            selling_price=selling_price,
            wholesale_price=None,
        )
        prod.variants.append(var)
        db.add(prod)
        pending_vars.append((prod, var))

        existing_skus.add(sku)
        imported += 1

        if len(pending_vars) >= 80:
            db.flush()
            for p_obj, v_obj in pending_vars:
                db.add(Inventory(
                    location_id=primary_loc.id,
                    product_id=p_obj.id,
                    variant_id=v_obj.id,
                    quantity_on_hand=0,
                    quantity_reserved=0,
                ))
            pending_vars.clear()

    if pending_vars:
        db.flush()
        for p_obj, v_obj in pending_vars:
            db.add(Inventory(
                location_id=primary_loc.id,
                product_id=p_obj.id,
                variant_id=v_obj.id,
                quantity_on_hand=0,
                quantity_reserved=0,
            ))

    batch.imported_count = imported
    batch.skipped_duplicate_count = skipped
    batch.failed_count = failed
    batch.report = {
        "source_file": "e commerce.pdf",
        "total_pages": 324,
        "imported": imported,
        "skipped_duplicates": skipped,
        "failed": failed,
        "errors": errors,
    }
    db.commit()
    return {
        "batch_code": batch.batch_code,
        "imported": imported,
        "skipped_duplicates": skipped,
        "failed": failed,
    }


def main():
    Base.metadata.create_all(bind=engine)
    _ensure_catalogue_columns()
    print("Converting 324 PDF images to optimized WebP...")
    url_map = convert_images_to_webp()
    print(f"WebP images ready: {len(url_map)}")
    db = SessionLocal()
    try:
        res = import_catalogue(db, url_map)
        print("IMPORT RESULT:", res)
    finally:
        db.close()


if __name__ == "__main__":
    main()
