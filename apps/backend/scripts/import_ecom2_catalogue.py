"""
Extract all 304 pages from customer-provided PDF 'e com2.pdf', convert matched product
photos to optimized WebP (Vercel CDN static path), run RapidOCR for real product names,
brands, model codes, and printed prices (never inventing missing prices/brands/stock),
save docs/catalogue/ECOM2_CATALOGUE.json + .csv, and import idempotently into PostgreSQL.
"""
from datetime import datetime, timezone
from decimal import Decimal
import csv
import hashlib
import io
import json
from pathlib import Path
import re
import secrets
import sys
from typing import Dict, List, Optional, Tuple

import pymupdf
from PIL import Image
from rapidocr_onnxruntime import RapidOCR
from sqlalchemy import select
from sqlalchemy.orm import Session

BACKEND_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_ROOT.parents[1]
sys.path.insert(0, str(BACKEND_ROOT))

from dotenv import load_dotenv
load_dotenv(REPO_ROOT / ".env")

from app.core.database import SessionLocal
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

PDF_PATH = Path(r"c:\Users\anilb\Downloads\e com2.pdf")
WEB_IMG_DIR = REPO_ROOT / "apps" / "web" / "public" / "media" / "product-images" / "ecom2-catalogue"
OUT_JSON = REPO_ROOT / "docs" / "catalogue" / "ECOM2_CATALOGUE.json"
OUT_CSV = REPO_ROOT / "docs" / "catalogue" / "ECOM2_CATALOGUE.csv"

KNOWN_BRANDS = [
    ("DOMS", "DOMS"),
    ("MFS", "MFS"),
    ("RICH JEWELLERY", "Rich Jewellery"),
    ("CLASSMATE", "Classmate"),
    ("APSARA", "Apsara"),
    ("NATARAJ", "Nataraj"),
    ("CAMLIN", "Camlin"),
    ("FEVICOL", "Fevicol"),
    ("FEVIKWIK", "Fevikwik"),
    ("FEVISTICK", "Fevistick"),
    ("CELLO", "Cello"),
    ("FLAIR", "Flair"),
    ("HAUSER", "Hauser"),
    ("PENTONIC", "Pentonic"),
    ("LINC", "Linc"),
    ("REYNOLDS", "Reynolds"),
    ("FABER-CASTELL", "Faber-Castell"),
    ("FABER CASTELL", "Faber-Castell"),
    ("KANGARO", "Kangaro"),
    ("LUXOR", "Luxor"),
    ("PILOT", "Pilot"),
    ("UNI-BALL", "Uni-Ball"),
    ("PARKER", "Parker"),
    ("PIDILITE", "Pidilite"),
    ("LAKME", "Lakme"),
    ("PONDS", "Ponds"),
    ("HIMALAYA", "Himalaya"),
    ("DOVE", "Dove"),
    ("NIVEA", "Nivea"),
    ("GARNIER", "Garnier"),
    ("MAYBELLINE", "Maybelline"),
    ("LOTUS", "Lotus"),
    ("BIOTIQUE", "Biotique"),
    ("NAVNEET", "Navneet"),
    ("SUNDARAM", "Sundaram"),
    ("ODDYSSEY", "Odyssey"),
    ("ODDY", "Oddy"),
    ("RJ", "RJ Jewellery"),
]

NOISE_LINES = {
    "fashion jewellery", "new arrival", "best seller", "swipe", "add to cart",
    "buy now", "share", "save", "made in india", "original", "premium quality",
}


def _slugify(text: str) -> str:
    return re.sub(r"[^a-zA-Z0-9]+", "-", text.strip().lower()).strip("-") or "item"


def _detect_brand(ocr_lines: List[str]) -> Optional[str]:
    joined = " ".join(ocr_lines).upper()
    for needle, canonical in KNOWN_BRANDS:
        if re.search(rf"\b{re.escape(needle)}\b", joined):
            return canonical
    return None


def _detect_price(ocr_lines: List[str]) -> Optional[float]:
    joined = " ".join(ocr_lines)
    # Match explicit printed prices like "Price: ₹180 Only", "Rs. 250", "MRP 45", "₹ 120"
    m = re.search(r"(?:price\s*[:\-]?\s*|mrp\s*[:\-]?\s*|rs\.?\s*|₹\s*)(\d{1,5}(?:\.\d{1,2})?)", joined, re.IGNORECASE)
    if m:
        val = float(m.group(1))
        if 1.0 <= val <= 50000.0:
            return val
    return None


def _detect_model_code(ocr_lines: List[str]) -> Optional[str]:
    joined = " ".join(ocr_lines)
    m = re.search(r"\b(MFS[\s\-]?\d{3,6})\b", joined, re.IGNORECASE)
    if m:
        return re.sub(r"\s+", " ", m.group(1).upper())
    return None


def _classify_category(text_upper: str, brand: Optional[str]) -> str:
    # Stationery / School / Arts / Office
    if any(k in text_upper for k in ("GLUE", "FEVICOL", "CRAYON", "OIL PASTEL", "WATER COLOUR", "PAINT", "BRUSH", "CLAY", "SCISSOR", "CRAFT", "SKETCH", "COLOUR PENCIL", "COLOR PENCIL", "DRAWING")):
        return "arts-crafts-school-project-materials"
    if any(k in text_upper for k in ("NOTEBOOK", "REGISTER", "DIARY", "PAPER", "A4", "CHART", "FILE", "FOLDER", "BINDER", "CLIP", "STAPLER", "PUNCH", "TAPE", "ENVELOPE", "PAD", "BOOK")):
        return "paper-books-office-supplies"
    if any(k in text_upper for k in ("PEN", "PENCIL", "ERASER", "SHARPENER", "SCALE", "RULER", "GEOMETRY", "COMPASS", "MARKER", "HIGHLIGHTER", "CORRECTION", "DOMS", "APSARA", "NATARAJ", "HAUSER", "FLAIR", "CELLO", "PENTONIC", "REYNOLDS", "CAMLIN", "LUXOR", "STATIONERY", "KIT")):
        return "stationery-writing-materials"
    # Beauty & Cosmetics
    if any(k in text_upper for k in ("CREAM", "LOTION", "LIPSTICK", "KAJAL", "EYELINER", "NAIL", "FOUNDATION", "POWDER", "FACE WASH", "SHAMPOO", "SERUM", "PERFUME", "DEO", "COSMETIC", "BEAUTY", "LAKME", "PONDS", "HIMALAYA", "NIVEA", "BINDI", "MEHENDI")):
        return "beauty-personal-care"
    # Pooja & Devotional
    if any(k in text_upper for k in ("POOJA", "DIYA", "LAMP", "AMMAVARI", "LAKSHMI", "GANESH", "IDOL", "INCENSE", "AGARBATTI", "CAMPHOR", "KUMKUM", "HALDI", "DEVOTIONAL", "KALASH")):
        return "pooja-devotional-items"
    # Toys & Gifts
    if any(k in text_upper for k in ("TOY", "DOLL", "PUZZLE", "CAR", "GAME", "TEDDY", "BALL", "GIFT")):
        return "childrens-toys-educational-products"
    # Mobile & Electronics
    if any(k in text_upper for k in ("CHARGER", "CABLE", "EARPHONE", "HEADPHONE", "SPEAKER", "POWER BANK", "MOBILE", "USB", "BATTERY", "LED", "TORCH")):
        return "mobile-accessories-electronics"
    # Fashion Jewellery Subcategories
    if any(k in text_upper for k in ("EARRING", "JHUMKA", "JUMKA", "STUD", "TOPS", "CHANDABALI", "DROP")):
        return "bangles-fashion-accessories-4"
    if any(k in text_upper for k in ("BANGLE", "KADA", "CHUDA", "BRACELET")):
        return "bangles-fashion-accessories-1"
    if any(k in text_upper for k in ("BRIDAL", "HARAM", "CHOKER", "SET", "COMBO")):
        return "bangles-fashion-accessories-6"
    if any(k in text_upper for k in ("NECKLACE", "CHAIN", "MALA", "PENDANT", "MANGALSUTRA", "LOCKET", "JEWELLERY", "MFS", "RICH JEWELLERY")):
        return "bangles-fashion-accessories-3"
    if brand in ("DOMS", "Classmate", "Apsara", "Nataraj", "Camlin", "Cello", "Flair", "Hauser", "Pentonic", "Linc", "Reynolds", "Faber-Castell", "Kangaro", "Luxor"):
        return "stationery-writing-materials"
    if brand in ("MFS", "Rich Jewellery", "RJ Jewellery"):
        return "bangles-fashion-accessories"
    return "bangles-fashion-accessories"


def _build_product_name(page_no: int, ocr_lines: List[str], brand: Optional[str], model_code: Optional[str], cat_slug: str) -> Tuple[str, bool]:
    """Build clean product name strictly from real OCR text when present; flag needs_review if no readable text."""
    cleaned = []
    for raw in ocr_lines:
        s = re.sub(r"\s+", " ", raw).strip()
        if len(s) < 3:
            continue
        low = s.lower()
        if low in NOISE_LINES:
            continue
        if re.fullmatch(r"[\d\W]+", s):
            continue
        if re.match(r"^(?:price|mrp|rs\.?|₹)\s*[:\-]?\s*\d+", low):
            continue
        if low.startswith("rich jewellery"):
            continue
        cleaned.append(s)

    if cleaned:
        # Prefer lines containing product words or longest meaningful title lines
        title = " ".join(cleaned[:3])
        title = re.sub(r"\s+", " ", title).strip(" -|.,")
        if model_code and model_code.lower() not in title.lower():
            title = f"{model_code} {title}"
        if brand and brand.lower() not in title.lower() and len(title) < 60:
            title = f"{brand} {title}"
        return title[:160], False

    # Fallback when photo has no printed text (pure product photograph)
    cat_label = {
        "bangles-fashion-accessories-4": "Fashion Earrings & Jhumkas",
        "bangles-fashion-accessories-1": "Designer Bangles",
        "bangles-fashion-accessories-3": "Fashion Necklace & Chain",
        "bangles-fashion-accessories-6": "Bridal Jewellery Set",
        "stationery-writing-materials": "Stationery Item",
        "arts-crafts-school-project-materials": "Arts & Crafts Item",
        "paper-books-office-supplies": "Paper & Office Supply",
        "beauty-personal-care": "Beauty & Personal Care Item",
        "pooja-devotional-items": "Pooja & Devotional Item",
    }.get(cat_slug, "Adhya Store Catalogue Item")
    prefix = f"{brand} " if brand else ""
    return f"{prefix}{cat_label} — Design #{page_no:03d}", True


def extract_and_import(db_only: bool = False) -> dict:
    assert PDF_PATH.exists(), f"PDF not found: {PDF_PATH}"
    WEB_IMG_DIR.mkdir(parents=True, exist_ok=True)
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)

    if db_only and OUT_JSON.exists():
        cached = json.loads(OUT_JSON.read_text(encoding="utf-8"))
        total_pages = cached["total_pages"]
        duplicates = cached["duplicates"]
        extracted = cached["products"]
        print(f"Loaded {len(extracted)} extracted products from {OUT_JSON.name} (--db-only mode).")
    else:
        ocr = RapidOCR()
        doc = pymupdf.open(str(PDF_PATH))
        total_pages = len(doc)

        seen_hashes: Dict[str, int] = {}
        extracted: List[dict] = []
        duplicates: List[dict] = []

        print(f"Processing {total_pages} pages from {PDF_PATH.name}...")
        for i in range(total_pages):
            pno = i + 1
            imgs = doc[i].get_images(full=True)
            if not imgs:
                continue
            xref = imgs[0][0]
            base = doc.extract_image(xref)
            raw_bytes = base["image"]
            sha = hashlib.sha256(raw_bytes).hexdigest()

            if sha in seen_hashes:
                duplicates.append({"page": pno, "duplicate_of_page": seen_hashes[sha], "sha256": sha[:16]})
                continue
            seen_hashes[sha] = pno

            webp_name = f"page_{pno:03d}.webp"
            webp_path = WEB_IMG_DIR / webp_name
            with Image.open(io.BytesIO(raw_bytes)) as im:
                im = im.convert("RGB")
                im.thumbnail((1000, 1000), Image.Resampling.LANCZOS)
                if not webp_path.exists():
                    im.save(webp_path, "WEBP", quality=82, method=4)
                # Run RapidOCR on resized RGB image bytes
                buf = io.BytesIO()
                im.save(buf, format="JPEG", quality=85)
                ocr_res, _ = ocr(buf.getvalue())

            ocr_lines = [row[1].strip() for row in (ocr_res or []) if row and len(row) >= 2 and row[2] >= 0.55]
            brand = _detect_brand(ocr_lines)
            price = _detect_price(ocr_lines)
            model_code = _detect_model_code(ocr_lines)
            cat_slug = _classify_category(" ".join(ocr_lines).upper(), brand)
            name, needs_review = _build_product_name(pno, ocr_lines, brand, model_code, cat_slug)

            entry = {
                "page": pno,
                "sku": f"AFGS-PDF2-{pno:03d}",
                "name": name,
                "brand": brand,
                "model_number": model_code,
                "category_slug": cat_slug,
                "printed_price": price,
                "image_url": f"/media/product-images/ecom2-catalogue/{webp_name}",
                "ocr_lines": ocr_lines[:8],
                "needs_review": needs_review,
                "price_status": "verified" if price is not None else "price_pending",
                "stock_status": "stock_pending",
                "sha256": sha[:16],
            }
            extracted.append(entry)
            if pno % 50 == 0 or pno == total_pages:
                print(f"  Processed {pno}/{total_pages} pages (extracted={len(extracted)}, dups={len(duplicates)})")

        OUT_JSON.write_text(json.dumps({"source_pdf": PDF_PATH.name, "total_pages": total_pages, "duplicates": duplicates, "products": extracted}, indent=2, ensure_ascii=False), encoding="utf-8")
        with open(OUT_CSV, "w", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            w.writerow(["page", "sku", "name", "brand", "model_number", "category_slug", "printed_price", "price_status", "needs_review", "image_url"])
            for e in extracted:
                w.writerow([e["page"], e["sku"], e["name"], e["brand"] or "", e["model_number"] or "", e["category_slug"], e["printed_price"] or "", e["price_status"], e["needs_review"], e["image_url"]])

    # Import idempotently into PostgreSQL (production via .env)
    db: Session = SessionLocal()
    try:
        cats = {c.slug: c for c in db.execute(select(Category)).scalars().all()}
        fallback_cat = cats.get("bangles-fashion-accessories") or next(iter(cats.values()))
        brands = {b.name.lower(): b for b in db.execute(select(Brand)).scalars().all()}
        existing_skus = set(db.execute(select(Product.sku)).scalars().all())
        existing_slugs = set(db.execute(select(Product.slug)).scalars().all())

        primary_loc = db.execute(select(StockLocation).where(StockLocation.is_primary == True)).scalar_one_or_none()
        if not primary_loc:
            primary_loc = StockLocation(name="Main Retail Store", code="MAIN-STORE", is_primary=True)
            db.add(primary_loc)
            db.flush()

        batch = ProductImportBatch(
            batch_code=f"PDF-ECOM2-{secrets.token_hex(3).upper()}",
            source_format="pdf",
            total_rows=total_pages,
            imported_count=0,
            skipped_duplicate_count=len(duplicates),
            failed_count=0,
            status="committed",
            report={"source_pdf": PDF_PATH.name, "duplicates": len(duplicates), "unique_extracted": len(extracted)},
        )
        db.add(batch)
        db.flush()

        imported = 0
        skipped_existing = 0
        priced_count = 0
        for e in extracted:
            sku = e["sku"]
            if sku in existing_skus:
                skipped_existing += 1
                continue

            cat = cats.get(e["category_slug"]) or fallback_cat
            brand_id = None
            if e["brand"]:
                bkey = e["brand"].lower()
                b_obj = brands.get(bkey)
                if not b_obj:
                    bslug = _slugify(e["brand"])
                    if db.execute(select(Brand).where(Brand.slug == bslug)).scalar_one_or_none():
                        bslug = f"{bslug}-{secrets.token_hex(2)}"
                    b_obj = Brand(name=e["brand"], slug=bslug, is_active=True)
                    db.add(b_obj)
                    db.flush()
                    brands[bkey] = b_obj
                brand_id = b_obj.id

            base_slug = f"{_slugify(e['name'])}-{sku.lower()}"[:220]
            slug = base_slug
            if slug in existing_slugs:
                slug = f"{base_slug}-{secrets.token_hex(2)}"
            existing_slugs.add(slug)

            has_price = e["printed_price"] is not None
            if has_price:
                priced_count += 1
            selling = Decimal(str(e["printed_price"])) if has_price else Decimal("0.00")
            mrp = selling

            # Products with verified printed price are published; unpriced products stay active in catalogue with Price Pending status for Admin bulk pricing
            prod = Product(
                category_id=cat.id,
                brand_id=brand_id,
                name=e["name"],
                slug=slug,
                sku=sku,
                short_description=f"{e['name']} — available at Adhya Fancy General Store.",
                description=f"{e['name']}. Available for in-store pickup at Yaranadahalli and home delivery across Bengaluru.",
                product_type="physical",
                track_inventory=True,
                mrp=mrp,
                selling_price=selling,
                gst_rate=Decimal("12.00"),
                model_number=e["model_number"],
                source_name=PDF_PATH.name,
                image_rights_status="client_uploaded",
                verification_status="verified" if (has_price and not e["needs_review"]) else "pending_review",
                publication_status="published" if has_price else "draft",
                status="active",
                import_batch_id=batch.id,
                specifications={
                    "brand": e["brand"] or "Store Collection",
                    "availability": "In Store & Online",
                },
            )
            db.add(prod)
            db.flush()

            db.add(
                ProductImage(
                    product_id=prod.id,
                    image_url=e["image_url"],
                    alt_text=e["name"],
                    display_order=0,
                    is_primary=True,
                    source_website=PDF_PATH.name,
                    source_page=f"page_{e['page']:03d}",
                    usage_permission_status="client_uploaded",
                    image_type="primary",
                    uploaded_at=datetime.now(timezone.utc),
                )
            )

            var = ProductVariant(
                product_id=prod.id,
                sku=sku,
                title="Standard",
                model_name=e["model_number"],
                mrp=mrp,
                selling_price=selling,
            )
            db.add(var)
            db.flush()

            db.add(
                Inventory(
                    location_id=primary_loc.id,
                    product_id=prod.id,
                    variant_id=var.id,
                    quantity_on_hand=0,
                    quantity_reserved=0,
                    reorder_level=5,
                )
            )
            existing_skus.add(sku)
            imported += 1

        batch.imported_count = imported
        batch.skipped_duplicate_count = len(duplicates) + skipped_existing
        batch.report = {
            "source_pdf": PDF_PATH.name,
            "total_pages": total_pages,
            "unique_extracted": len(extracted),
            "imported_new": imported,
            "skipped_duplicates_in_pdf": len(duplicates),
            "skipped_already_in_db": skipped_existing,
            "with_printed_price": priced_count,
            "price_pending": len(extracted) - priced_count,
            "needs_name_review": sum(1 for e in extracted if e["needs_review"]),
        }
        db.commit()
        print("=== IMPORT COMPLETE ===")
        print(json.dumps(batch.report, indent=2))
        return batch.report
    finally:
        db.close()


if __name__ == "__main__":
    extract_and_import(db_only="--db-only" in sys.argv)
