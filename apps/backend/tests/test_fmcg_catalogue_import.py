"""
Automated Tests for Complete FMCG Product Catalogue Import, Brand/Pack-Size Search, Filters & Idempotency.
"""
import json
import os
import tempfile

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import sessionmaker

import app.core.database as db_mod
from app.core.database import Base, get_db
from app.core.fmcg_catalogue_importer import EXCEL_PRODUCTS, run_fmcg_catalogue_import
from app.core.seed import seed_initial_data
from app.main import app
from app.models.catalogue import Product


@pytest.fixture(scope="module")
def fmcg_client():
    db_mod.engine.dispose()
    fd, tmp_db_path = tempfile.mkstemp(prefix="test_fmcg_imp_", suffix=".db")
    os.close(fd)
    iso_engine = create_engine(
        f"sqlite:///{tmp_db_path}",
        connect_args={"check_same_thread": False},
        future=True,
    )
    IsoSession = sessionmaker(autocommit=False, autoflush=False, bind=iso_engine, future=True)
    Base.metadata.create_all(bind=iso_engine)

    # Create minimal synthetic PDF JSON representing 3 pages (2 matching Excel + 1 extra Noodles without price)
    pdf_fd, pdf_json_path = tempfile.mkstemp(prefix="test_fmcg_pdf_", suffix=".json")
    os.close(pdf_fd)
    sample_pdf = [
        {
            "source_pdf": "2026-12-31 13-04-17.pdf",
            "tag": "pdf1",
            "page": 1,
            "image_web_path": "/media/product-images/fmcg-catalogue/pdf1_p001.webp",
            "pdf_title": "Gillette Guard Shaving Razor",
            "pdf_pack_size": "1 Pc",
            "pdf_mrp": 30.0,
        },
        {
            "source_pdf": "2026-12-31 13-04-17.pdf",
            "tag": "pdf1",
            "page": 14,
            "image_web_path": "/media/product-images/fmcg-catalogue/pdf1_p014.webp",
            "pdf_title": "Himalaya Neem Face Wash",
            "pdf_pack_size": "100ml",
            "pdf_mrp": 185.0,
        },
        {
            "source_pdf": "2026-12-31 13-05-34.pdf",
            "tag": "pdf2",
            "page": 15,
            "image_web_path": "/media/product-images/fmcg-catalogue/pdf2_p015.webp",
            "pdf_title": "Maggi Masala Noodles",
            "pdf_pack_size": "70g",
            "pdf_mrp": None,
        },
    ]
    with open(pdf_json_path, "w", encoding="utf-8") as f:
        json.dump(sample_pdf, f)

    with IsoSession() as db:
        seed_initial_data(db)

    def override_get_db():
        db = IsoSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as client:
        yield client, IsoSession, pdf_json_path

    app.dependency_overrides.pop(get_db, None)
    iso_engine.dispose()
    for p in (tmp_db_path, pdf_json_path):
        try:
            os.remove(p)
        except OSError:
            pass


def test_fmcg_import_162_products_idempotency_and_search_filters(fmcg_client):
    client, IsoSession, pdf_json_path = fmcg_client

    with IsoSession() as db:
        res1 = run_fmcg_catalogue_import(db, pdf_json_path)
        assert res1["excel_products_total"] == 162
        assert res1["products_created"] == 162
        assert res1["extra_pdf_products_created"] == 1
        assert res1["extra_pdf_pending_price"] == 1  # Maggi Noodles saved as draft (zero invented price!)
        assert res1["images_matched"] == 2

        # Re-running import must be 100% idempotent (zero duplicate products created)
        res2 = run_fmcg_catalogue_import(db, pdf_json_path)
        assert res2["products_created"] == 0
        assert res2["products_updated"] == 162
        assert res2["extra_pdf_products_created"] == 0

        # Verify exact price for Himalaya Neem 100ml = ₹185.00
        him = db.scalar(select(Product).where(Product.sku == "AFGS-FMCG-014"))
        assert him is not None
        assert float(him.selling_price) == 185.0
        assert him.publication_status == "published"
        assert him.pack_size == "100ml"

        # Verify unpriced PDF-only item is draft and never published with fake price
        maggi = db.scalar(select(Product).where(Product.sku == "AFGS-PDF3-PDF2-P015"))
        assert maggi is not None
        assert float(maggi.selling_price) == 0.0
        assert maggi.publication_status == "draft"

    # Verify customer-facing API search by product name, brand, pack size, in_stock & sort
    r_him = client.get("/api/v1/products?q=Himalaya&in_stock=true&sort=popular")
    assert r_him.status_code == 200
    assert r_him.json()["total"] >= 4
    assert any(p["sku"] == "AFGS-FMCG-014" and p["selling_price"] == 185.0 for p in r_him.json()["items"])

    # Search by pack size ("400ml")
    r_size = client.get("/api/v1/products?q=400ml&sort=price_asc")
    assert r_size.status_code == 200
    assert r_size.json()["total"] >= 5

    # Best offers sort works cleanly
    r_disc = client.get("/api/v1/products?sort=discount&page_size=10")
    assert r_disc.status_code == 200
    assert r_disc.json()["total"] >= 162
