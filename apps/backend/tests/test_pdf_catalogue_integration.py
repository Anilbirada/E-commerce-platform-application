import json
from pathlib import Path
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.core.database import SessionLocal
from app.main import app
from app.models.catalogue import Category, Product, ProductImage, ProductImportBatch, ProductVariant
from app.models.inventory import Inventory

REPO_ROOT = Path(__file__).resolve().parents[3]
DOCS_CAT = REPO_ROOT / "docs" / "catalogue"
WEB_IMG_DIR = REPO_ROOT / "apps" / "web" / "public" / "media" / "product-images" / "pdf-catalogue"


def test_extraction_deliverables_exist_and_complete():
    for fname in [
        "CLIENT_PRODUCT_EXTRACTION_REPORT.md",
        "PRODUCT_CATALOGUE.json",
        "PRODUCT_CATALOGUE.csv",
        "PRODUCT_CATALOGUE.xlsx",
    ]:
        p = DOCS_CAT / fname
        assert p.exists() and p.stat().st_size > 0, f"Missing deliverable: {p}"

    data = json.loads((DOCS_CAT / "PRODUCT_CATALOGUE.json").read_text(encoding="utf-8"))
    assert len(data) == 324
    assert [r["page_number"] for r in data] == list(range(1, 325))
    priced = [r for r in data if r["retail_price"] is not None]
    assert len(priced) == 7


def test_postgresql_catalogue_counts_and_images():
    db = SessionLocal()
    try:
        prod_count = db.execute(select(func.count(Product.id))).scalar()
        img_count = db.execute(select(func.count(ProductImage.id))).scalar()
        var_count = db.execute(select(func.count(ProductVariant.id))).scalar()
        inv_count = db.execute(select(func.count(Inventory.id))).scalar()
        batch_count = db.execute(select(func.count(ProductImportBatch.id))).scalar()

        assert prod_count >= 324
        assert img_count >= 324
        assert var_count >= 324
        assert inv_count >= 324
        assert batch_count >= 2  # initial import + idempotent re-import check

        # Verify all 324 WebP images exist on disk
        webp_files = list(WEB_IMG_DIR.glob("page_*.webp"))
        assert len(webp_files) == 324
    finally:
        db.close()


def test_catalogue_api_search_filters_and_wholesale_isolation():
    client = TestClient(app)

    # Categories with rolled-up counts
    r_cats = client.get("/api/v1/categories")
    assert r_cats.status_code == 200
    cats = r_cats.json()["categories"]
    total_cat_prods = sum(c["product_count"] for c in cats)
    assert total_cat_prods >= 324

    # Search by model number
    r_search = client.get("/api/v1/products?q=MFS+9305&page_size=50")
    assert r_search.status_code == 200
    search_data = r_search.json()
    assert search_data["total"] == 9
    assert all("wholesale_price" in item and item["wholesale_price"] is None for item in search_data["items"])

    # Subcategory filtering: Pooja Festival & Devotional Kits (7 Ammavari Face Masks)
    r_pooja = client.get("/api/v1/products?category_slug=pooja-devotional-items-4&page_size=50")
    assert r_pooja.status_code == 200
    assert r_pooja.json()["total"] == 7

    # Subcategory filtering: Stationery Pencil Boxes & Pouches (1128 Ring Pouch)
    r_stat = client.get("/api/v1/products?category_slug=stationery-writing-materials-5&page_size=50")
    assert r_stat.status_code == 200
    assert r_stat.json()["total"] == 1
    assert "1128 Ring Pouch" in r_stat.json()["items"][0]["name"]
