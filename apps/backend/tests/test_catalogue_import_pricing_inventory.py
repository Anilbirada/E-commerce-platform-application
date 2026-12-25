"""
Automated End-to-End Tests for Catalogue Import, Bulk Pricing CSV & Bulk Inventory:
1. Bulk Pricing (Preview -> Confirm, validation guards, draft auto-publish, price history, live customer sync)
2. CSV Pricing Export (all + price_pending_only) & CSV Pricing Import (preview, row errors, confirm, live sync)
3. Bulk Inventory Adjustment (set_quantity, delta, reorder_level, negative guard, live stock sync)
"""
import io
import os
import secrets
import tempfile
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import sessionmaker

import app.core.database as db_mod
import app.main as main_mod
from app.core.cache import cache_invalidate_prefix
from app.core.database import Base, get_db
from app.core.seed import seed_initial_data
from app.core.security import hash_password
from app.main import app
from app.models.auth import Role, User, UserRole
from app.models.catalogue import Category, Product, ProductImage, ProductPriceHistory, ProductVariant
from app.models.inventory import Inventory, StockLocation, StockMovement


@pytest.fixture(scope="module")
def cat_client():
    db_mod.engine.dispose()
    fd, tmp_db_path = tempfile.mkstemp(prefix="test_cat_pricing_inv_", suffix=".db")
    os.close(fd)
    iso_engine = create_engine(
        f"sqlite:///{tmp_db_path}",
        connect_args={"check_same_thread": False},
        future=True,
    )

    @event.listens_for(iso_engine, "connect")
    def _pragma(dbapi_conn, _):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.close()

    IsoSession = sessionmaker(autocommit=False, autoflush=False, bind=iso_engine, future=True)
    orig = (db_mod.engine, db_mod.SessionLocal, main_mod.engine, main_mod.SessionLocal)
    db_mod.engine = iso_engine
    db_mod.SessionLocal = IsoSession
    main_mod.engine = iso_engine
    main_mod.SessionLocal = IsoSession
    cache_invalidate_prefix("")

    def _override_db():
        s = IsoSession()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_db] = _override_db
    Base.metadata.create_all(bind=iso_engine)

    admin_pwd = f"Adm!{secrets.token_hex(6)}"
    with IsoSession() as db:
        seed_initial_data(db)
        admin = User(
            full_name="Catalogue Super Admin",
            email="cat-admin@adhya.test",
            mobile="9888877771",
            password_hash=hash_password(admin_pwd),
            is_staff=True,
            is_active=True,
        )
        db.add(admin)
        db.flush()
        role = db.execute(select(Role).where(Role.name == "super_admin")).scalar_one()
        db.add(UserRole(user_id=admin.id, role_id=role.id))

        cat = db.execute(select(Category)).scalars().first()
        loc = db.execute(select(StockLocation)).scalars().first()

        # Seed 2 unpriced draft PDF-imported products to test bulk pricing & stock activation
        for idx, (sku, name) in enumerate([
            ("AFGS-PDF2-T01", "DOMS Fixy Fix White Glue 20GMS"),
            ("AFGS-PDF2-T02", "Rich Jewellery Peacock Jhumka"),
        ], start=1):
            p = Product(
                sku=sku,
                slug=f"test-pdf2-{idx}",
                name=name,
                category_id=cat.id,
                short_description="Imported from customer catalogue PDF.",
                description=name,
                mrp=Decimal("0.00"),
                selling_price=Decimal("0.00"),
                status="active",
                verification_status="pending",
                publication_status="draft",
            )
            db.add(p)
            db.flush()
            db.add(ProductImage(product_id=p.id, image_url=f"/media/product-images/ecom2-catalogue/page_00{idx}.webp", is_primary=True, display_order=0))
            v = ProductVariant(product_id=p.id, sku=f"{sku}-STD", title="Standard", mrp=Decimal("0.00"), selling_price=Decimal("0.00"))
            db.add(v)
            db.flush()
            db.add(Inventory(product_id=p.id, variant_id=v.id, location_id=loc.id, quantity_on_hand=0, quantity_reserved=0, reorder_level=5))

        db.commit()

    client = TestClient(app)
    login_res = client.post("/api/v1/auth/login", json={"identifier": "cat-admin@adhya.test", "password": admin_pwd})
    assert login_res.status_code == 200, login_res.text
    token = login_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    yield client, headers, IsoSession

    app.dependency_overrides.clear()
    iso_engine.dispose()
    db_mod.engine, db_mod.SessionLocal, main_mod.engine, main_mod.SessionLocal = orig
    cache_invalidate_prefix("")
    try:
        os.remove(tmp_db_path)
    except OSError:
        pass


def test_bulk_pricing_validation_preview_and_live_sync(cat_client):
    client, headers, IsoSession = cat_client
    with IsoSession() as db:
        prod = db.execute(select(Product).where(Product.sku == "AFGS-PDF2-T01")).scalar_one()
        pid = prod.id

    # 1. Draft product must NOT be publicly accessible before pricing/publishing (BUG-021 guard)
    pub_before = client.get("/api/v1/products/test-pdf2-1")
    assert pub_before.status_code == 404

    # 2. Reject selling_price <= 0 and selling_price > mrp
    bad_zero = client.post(
        "/api/v1/admin/pricing/bulk-update",
        headers=headers,
        json={"confirm": True, "items": [{"product_id": pid, "mrp": 30, "selling_price": 0}]},
    )
    assert bad_zero.status_code == 400

    bad_over_mrp = client.post(
        "/api/v1/admin/pricing/bulk-update",
        headers=headers,
        json={"confirm": True, "items": [{"product_id": pid, "mrp": 25, "selling_price": 30}]},
    )
    assert bad_over_mrp.status_code == 400

    # 3. Preview does NOT mutate DB
    prev = client.post(
        "/api/v1/admin/pricing/bulk-update",
        headers=headers,
        json={"confirm": False, "items": [{"product_id": pid, "mrp": 30, "selling_price": 25, "wholesale_price": 20}]},
    )
    assert prev.status_code == 200
    assert prev.json()["confirmed"] is False
    assert prev.json()["affected_count"] == 1
    assert prev.json()["changes"][0]["will_publish"] is True

    # Still draft on public API
    assert client.get("/api/v1/products/test-pdf2-1").status_code == 404

    # 4. Confirm updates DB, publishes product, logs price history, and syncs live storefront
    conf = client.post(
        "/api/v1/admin/pricing/bulk-update",
        headers=headers,
        json={"confirm": True, "items": [{"product_id": pid, "mrp": 30, "selling_price": 25, "wholesale_price": 20}]},
    )
    assert conf.status_code == 200
    assert conf.json()["confirmed"] is True

    live = client.get("/api/v1/products/test-pdf2-1")
    assert live.status_code == 200
    body = live.json()
    assert float(body["selling_price"]) == 25.0
    assert float(body["mrp"]) == 30.0
    assert float(body["variants"][0]["selling_price"]) == 25.0

    hist = client.get(f"/api/v1/admin/price-history?product_id={pid}", headers=headers)
    assert hist.status_code == 200
    assert any(float(h["new_price"]) == 25.0 for h in hist.json()["history"])


def test_csv_pricing_export_and_import_workflow(cat_client):
    client, headers, _ = cat_client

    # Export price-pending CSV should include AFGS-PDF2-T02 (still ₹0) and NOT AFGS-PDF2-T01 (now ₹25)
    exp = client.get("/api/v1/admin/pricing/export-csv?price_pending_only=true", headers=headers)
    assert exp.status_code == 200
    assert "AFGS-PDF2-T02" in exp.text
    assert "AFGS-PDF2-T01" not in exp.text

    # Upload CSV with 1 valid row + 2 invalid rows (selling > mrp, unknown sku)
    csv_body = (
        "sku,new_mrp,new_selling_price,new_wholesale_price\n"
        "AFGS-PDF2-T02,220,180,150\n"
        "AFGS-PDF2-T01,100,150,90\n"
        "UNKNOWN-SKU-999,50,40,30\n"
    ).encode("utf-8")

    prev = client.post(
        "/api/v1/admin/pricing/import-csv?confirm=false",
        headers=headers,
        files={"file": ("pricing.csv", io.BytesIO(csv_body), "text/csv")},
    )
    assert prev.status_code == 200
    pjson = prev.json()
    assert pjson["confirmed"] is False
    assert pjson["affected_count"] == 1
    assert pjson["error_count"] == 2

    # Confirm CSV import
    conf = client.post(
        "/api/v1/admin/pricing/import-csv?confirm=true",
        headers=headers,
        files={"file": ("pricing.csv", io.BytesIO(csv_body), "text/csv")},
    )
    assert conf.status_code == 200
    assert conf.json()["confirmed"] is True
    assert conf.json()["affected_count"] == 1

    # Verify live customer endpoint reflects ₹180 immediately
    live = client.get("/api/v1/products/test-pdf2-2")
    assert live.status_code == 200
    assert float(live.json()["selling_price"]) == 180.0
    assert float(live.json()["mrp"]) == 220.0


def test_bulk_inventory_adjustment_and_guards(cat_client):
    client, headers, IsoSession = cat_client
    with IsoSession() as db:
        v1 = db.execute(select(ProductVariant).where(ProductVariant.sku == "AFGS-PDF2-T01-STD")).scalar_one()
        v2 = db.execute(select(ProductVariant).where(ProductVariant.sku == "AFGS-PDF2-T02-STD")).scalar_one()
        inv1 = db.execute(select(Inventory).where(Inventory.variant_id == v1.id)).scalar_one()
        inv2 = db.execute(select(Inventory).where(Inventory.variant_id == v2.id)).scalar_one()
        inv1_id, inv2_id = inv1.id, inv2.id

    # Reject negative stock
    bad = client.post(
        "/api/v1/inventory/bulk-adjust",
        headers=headers,
        json={"items": [{"inventory_id": inv1_id, "set_quantity": -5, "note": "Invalid test"}]},
    )
    assert bad.status_code == 400

    # Bulk set stock & low-stock threshold
    ok = client.post(
        "/api/v1/inventory/bulk-adjust",
        headers=headers,
        json={
            "items": [
                {"inventory_id": inv1_id, "set_quantity": 40, "reorder_level": 8, "note": "Opening stock count"},
                {"inventory_id": inv2_id, "set_quantity": 15, "reorder_level": 3, "note": "Opening stock count"},
            ],
        },
    )
    assert ok.status_code == 200
    assert ok.json()["updated_count"] == 2

    # Verify stock delta adjustment (+10 on inv1 -> 50)
    delta_ok = client.post(
        "/api/v1/inventory/bulk-adjust",
        headers=headers,
        json={"items": [{"inventory_id": inv1_id, "quantity_delta": 10, "note": "Supplier restock"}]},
    )
    assert delta_ok.status_code == 200
    assert delta_ok.json()["items"][0]["new_qty"] == 50

    # Verify StockMovement history recorded and customer API sees live stock
    with IsoSession() as db:
        moves = db.execute(select(StockMovement).where(StockMovement.inventory_id == inv1_id)).scalars().all()
        assert len(moves) >= 2

    live = client.get("/api/v1/products/test-pdf2-1")
    assert live.status_code == 200
    assert live.json()["variants"][0]["available_stock"] == 50
