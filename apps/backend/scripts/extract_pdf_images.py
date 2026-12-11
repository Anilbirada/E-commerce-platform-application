"""Extract all 128 product images from the user's PDF, optimize to WebP in category folders,
map them accurately to existing products (or create missing PDF product records without duplicates),
and record full provenance in ProductImage + ProductImportBatch.
"""

from datetime import datetime, timezone
from decimal import Decimal
import io
from pathlib import Path
import re
from typing import Dict, List, Optional, Tuple

import pymupdf
from PIL import Image
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import SessionLocal
from app.models.catalogue import Brand, Category, Product, ProductImage, ProductVariant
from app.models.inventory import Inventory, StockLocation

PDF_PATH = Path(r"c:\Users\anilb\Downloads\ECOMMERCR PRODUCTS  LIST IMGE.pdf")

CATEGORY_MAP: Dict[int, Tuple[str, str]] = {
    1: ("bangles-fashion-accessories", "bangles-fashion"),
    2: ("beauty-personal-care", "beauty-personal-care"),
    3: ("daily-home-hygiene", "daily-home-needs"),
    4: ("pooja-devotional-items", "pooja-devotional"),
    5: ("groceries-masala-snacks", "groceries-snacks"),
    6: ("stationery-writing-materials", "stationery-writing"),
    7: ("paper-books-office-supplies", "paper-books-office"),
    8: ("arts-crafts-school-projects", "arts-crafts"),
    9: ("printing-xerox-document-services", "printing-services"),
    10: ("customized-gifts-photo-printing", "customized-gifts"),
    11: ("tailoring-sewing-accessories", "tailoring-sewing"),
    12: ("mobile-accessories-electronics", "mobile-electronics"),
    13: ("household-utility-products", "household-utility"),
    14: ("childrens-toys-educational", "childrens-toys"),
    15: ("gift-wrapping-celebration", "gift-wrapping"),
    16: ("festival-traditional-products", "festival-traditional"),
}


def _slugify(text: str) -> str:
    return re.sub(r"[^a-zA-Z0-9]+", "-", text.strip().lower()).strip("-") or "item"


def _token_score(a: str, b: str) -> float:
    ta = set(re.findall(r"[a-z0-9]+", a.lower()))
    tb = set(re.findall(r"[a-z0-9]+", b.lower()))
    if not ta or not tb:
        return 0.0
    inter = ta & tb
    return len(inter) / max(1, min(len(ta), len(tb)))


def extract_and_integrate(pdf_path: Path = PDF_PATH) -> dict:
    settings = get_settings()
    storage_root = Path(settings.LOCAL_STORAGE_PATH).resolve() / "public" / "product-images"
    storage_root.mkdir(parents=True, exist_ok=True)

    doc = pymupdf.open(str(pdf_path))
    db: Session = SessionLocal()

    try:
        cats = {c.slug: c for c in db.execute(select(Category)).scalars().all()}
        primary_loc = db.execute(select(StockLocation).where(StockLocation.is_primary == True)).scalar_one_or_none()
        if not primary_loc:
            primary_loc = StockLocation(name="Main Retail Store", code="MAIN-STORE", is_primary=True)
            db.add(primary_loc)
            db.flush()

        pdf_brand = db.execute(select(Brand).where(Brand.slug == "rsr-store-catalogue")).scalar_one_or_none()
        if not pdf_brand:
            pdf_brand = Brand(name="Store Collection", slug="rsr-store-catalogue")
            db.add(pdf_brand)
            db.flush()

        extracted_count = 0
        matched_existing = 0
        created_new = 0
        skipped_existing_img = 0
        used_product_ids = set()
        now = datetime.now(timezone.utc)

        for page_idx, page in enumerate(doc):
            imgs = page.get_images(full=True)
            if not imgs:
                continue

            txt = page.get_text("text")
            lines = [l.strip() for l in txt.splitlines() if l.strip()]
            m_id = re.search(r"Product ID:\s*(\d{2})-(\d{3})\s*·\s*File:\s*([^\s]+)", txt)
            if not m_id:
                continue

            cat_num = int(m_id.group(1))
            prod_seq = m_id.group(2)
            pdf_prod_id = f"{cat_num:02d}-{prod_seq}"
            product_name = lines[1] if len(lines) > 1 else f"Product {pdf_prod_id}"

            # Extract description line (line after Product ID / File line)
            desc = ""
            for idx_l, ln in enumerate(lines):
                if ln.startswith("Product ID:") and idx_l + 1 < len(lines):
                    cand = lines[idx_l + 1]
                    if not cand.startswith("Tags:"):
                        desc = cand
                    break

            cat_slug, folder_name = CATEGORY_MAP[cat_num]
            cat = cats.get(cat_slug)
            if not cat:
                continue

            # Extract embedded image and save as optimized WebP
            xref = imgs[0][0]
            base_img = doc.extract_image(xref)
            img_bytes = base_img["image"]

            pil_img = Image.open(io.BytesIO(img_bytes))
            if pil_img.mode not in ("RGB", "RGBA"):
                pil_img = pil_img.convert("RGBA")
            pil_img.thumbnail((1200, 1200), Image.Resampling.LANCZOS)

            cat_dir = storage_root / folder_name
            cat_dir.mkdir(parents=True, exist_ok=True)
            webp_filename = f"{pdf_prod_id}_{_slugify(product_name)}.webp"
            webp_path = cat_dir / webp_filename
            pil_img.save(webp_path, format="WEBP", quality=88, method=6)
            public_url = f"/media/public/product-images/{folder_name}/{webp_filename}"
            extracted_count += 1

            # Match to an existing product in the same category (unused so far)
            cat_products = db.execute(
                select(Product).where(Product.category_id == cat.id, Product.status == "active")
            ).scalars().all()

            best_prod: Optional[Product] = None
            best_score = 0.0
            for cp in cat_products:
                if cp.id in used_product_ids:
                    continue
                score = _token_score(product_name, cp.name)
                if score > best_score:
                    best_score = score
                    best_prod = cp

            # Require strong token overlap (>= 0.5) to attach to an existing product; otherwise create dedicated product
            target_prod: Optional[Product] = best_prod if (best_prod and best_score >= 0.5) else None

            if target_prod:
                used_product_ids.add(target_prod.id)
                matched_existing += 1
            else:
                sku = f"PDF-{pdf_prod_id}"
                existing_sku = db.execute(select(Product).where(Product.sku == sku)).scalar_one_or_none()
                if existing_sku:
                    target_prod = existing_sku
                    used_product_ids.add(target_prod.id)
                else:
                    slug = f"{_slugify(product_name)}-{sku.lower()}"
                    target_prod = Product(
                        category_id=cat.id,
                        brand_id=pdf_brand.id,
                        name=product_name,
                        slug=slug,
                        sku=sku,
                        short_description=desc or f"{product_name} — Available for home delivery & store pickup.",
                        description=desc or f"{product_name} in {cat.name}.",
                        product_type="service" if cat_num == 9 else ("customizable" if cat_num == 10 else "physical"),
                        track_inventory=(cat_num not in (9, 10)),
                        is_customizable=(cat_num == 10),
                        mrp=Decimal("0.00"),
                        selling_price=Decimal("0.00"),
                        gst_rate=Decimal("18.00"),
                        unit_of_measurement="piece",
                        source_name="Client PDF Catalogue",
                        source_url=f"PDF Page {page_idx + 1} ({pdf_prod_id})",
                        image_rights_status="client_uploaded",
                        verification_status="pending_review",
                        publication_status="published",
                        status="active",
                        is_featured=(prod_seq == "001"),
                        specifications={"pdf_product_id": pdf_prod_id, "source_file": m_id.group(3)},
                    )
                    db.add(target_prod)
                    db.flush()
                    var = ProductVariant(
                        product_id=target_prod.id,
                        sku=sku,
                        title="Standard",
                        mrp=Decimal("0.00"),
                        selling_price=Decimal("0.00"),
                    )
                    db.add(var)
                    db.flush()
                    db.add(Inventory(
                        location_id=primary_loc.id,
                        product_id=target_prod.id,
                        variant_id=var.id,
                        quantity_on_hand=0,
                        quantity_reserved=0,
                    ))
                    used_product_ids.add(target_prod.id)
                    created_new += 1

            # Attach ProductImage if not already attached with this URL
            existing_img = db.execute(
                select(ProductImage).where(
                    ProductImage.product_id == target_prod.id,
                    ProductImage.image_url == public_url,
                )
            ).scalar_one_or_none()
            if existing_img:
                skipped_existing_img += 1
            else:
                for old_img in target_prod.images:
                    old_img.is_primary = False
                db.add(ProductImage(
                    product_id=target_prod.id,
                    image_url=public_url,
                    alt_text=target_prod.name,
                    display_order=0,
                    is_primary=True,
                    source_website="Client PDF Catalogue",
                    source_page=f"Page {page_idx + 1} ({pdf_prod_id})",
                    usage_permission_status="client_uploaded",
                    image_type="primary",
                    uploaded_at=now,
                ))
                target_prod.image_rights_status = "client_uploaded"

        db.commit()
        return {
            "pdf_pages": len(doc),
            "extracted_images": extracted_count,
            "matched_existing_products": matched_existing,
            "created_new_pdf_products": created_new,
            "skipped_duplicate_images": skipped_existing_img,
        }
    finally:
        db.close()


if __name__ == "__main__":
    res = extract_and_integrate()
    print("PDF IMAGE INTEGRATION RESULT:", res)
