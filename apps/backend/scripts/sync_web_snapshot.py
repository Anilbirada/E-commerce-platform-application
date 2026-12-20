"""Export the live PostgreSQL catalogue (settings, categories, and all active products)
into apps/web/src/data/catalogue-snapshot.json so Next.js SSR/BFF routes match PostgreSQL 1:1.
"""

import json
from pathlib import Path
import sys

BACKEND_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_ROOT.parents[1]
sys.path.insert(0, str(BACKEND_ROOT))

from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.core.database import SessionLocal
from app.api.v1.catalogue import _get_stock_map, _serialize_product, list_categories
from app.models.catalogue import Product
from app.models.settings import BusinessSetting

OUT_PATH = REPO_ROOT / "apps" / "web" / "src" / "data" / "catalogue-snapshot.json"


def main():
    db = SessionLocal()
    try:
        biz = db.execute(select(BusinessSetting)).scalar_one_or_none()
        settings_dict = {
            "store_display_name": biz.store_display_name if biz else "Adhya Fancy & General Store",
            "contact_number": biz.contact_number if biz else "",
            "whatsapp_number": biz.whatsapp_number if biz else "",
            "business_email": biz.business_email if biz else "",
            "physical_address": biz.physical_address if biz else "",
            "gstin": biz.gstin if biz else "",
        }
        cats_resp = list_categories(include_inactive=False, db=db)
        prods = (
            db.execute(
                select(Product)
                .options(
                    selectinload(Product.category),
                    selectinload(Product.brand),
                    selectinload(Product.images),
                    selectinload(Product.variants),
                )
                .where(Product.status == "active")
                .order_by(Product.id.asc())
            )
            .scalars()
            .all()
        )
        v_ids = [v.id for p in prods for v in p.variants]
        stock_map = _get_stock_map(db, v_ids)
        serialized = []
        for p in prods:
            item = _serialize_product(p, stock_map, include_wholesale=False)
            if p.category and p.category.parent_id:
                item["subcategory_id"] = p.category.id
                item["subcategory_slug"] = p.category.slug
                item["subcategory_name"] = p.category.name
                item["category_id"] = p.category.parent_id
                parent_cat = next((c for c in cats_resp["categories"] if c["id"] == p.category.parent_id), None)
                if parent_cat:
                    item["category_name"] = parent_cat["name"]
                    item["category_slug"] = parent_cat["slug"]
            serialized.append(item)

        payload = {
            "settings": settings_dict,
            "categories": cats_resp["categories"],
            "products": serialized,
        }
        OUT_PATH.write_text(json.dumps(payload, indent=2, default=str, ensure_ascii=False), encoding="utf-8")
        print(f"Synced {len(serialized)} products and {len(cats_resp['categories'])} categories to {OUT_PATH}")
    finally:
        db.close()


if __name__ == "__main__":
    main()
