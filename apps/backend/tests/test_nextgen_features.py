"""
Automated End-to-End Tests for Next-Generation Platform Features:
1. WhatsApp Business Settings & Live Public Sync (zero redeploy)
2. Live Shop Address & Google Maps Location Management (https://maps.app.goo.gl/fFhwmMPq6gbVZwfW6)
3. Full Product Editing (BUG-031 fix: SKU, Stock Quantity, Low-Stock Threshold, Colour, Size, Publication Status)
4. Complete Inventory Stock Management (Add +50, Remove -10 with reason, Movement History, CSV Export/Import)
5. AI Product Description Generator (✨ Write for Me: generate, rewrite, shorter, attractive, seo, Kannada, Hindi, English)
6. Customer AI Store Assistant (grounded products, delivery policy, shop location, printing, order privacy)
7. Admin AI Business Assistant (RBAC-protected live zero-stock, missing-prices, today's orders, monthly revenue)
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
from app.models.catalogue import Category, Product, ProductVariant
from app.models.inventory import Inventory, StockLocation


@pytest.fixture(scope="module")
def nextgen_client():
    db_mod.engine.dispose()
    fd, tmp_db_path = tempfile.mkstemp(prefix="test_nextgen_", suffix=".db")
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
    cust_pwd = f"Cus!{secrets.token_hex(6)}"
    with IsoSession() as db:
        seed_initial_data(db)
        admin = User(
            full_name="NextGen Super Admin",
            email="nextgen-admin@adhya.test",
            mobile="9888877772",
            password_hash=hash_password(admin_pwd),
            is_staff=True,
            is_active=True,
        )
        cust = User(
            full_name="NextGen Customer",
            email="nextgen-cust@adhya.test",
            mobile="9888877773",
            password_hash=hash_password(cust_pwd),
            is_staff=False,
            is_active=True,
        )
        db.add_all([admin, cust])
        db.flush()
        role = db.execute(select(Role).where(Role.name == "super_admin")).scalar_one()
        db.add(UserRole(user_id=admin.id, role_id=role.id))

        cat = db.execute(select(Category)).scalars().first()
        loc = db.execute(select(StockLocation)).scalars().first()
        p = Product(
            sku="NG-BANGLE-001",
            slug="designer-bangles-ng",
            name="Designer Bangles",
            category_id=cat.id,
            short_description="Traditional gold-plated designer bangles.",
            description="Designer bangles for festive occasions.",
            mrp=Decimal("450.00"),
            selling_price=Decimal("350.00"),
            wholesale_price=Decimal("280.00"),
            status="active",
            verification_status="verified",
            publication_status="published",
        )
        db.add(p)
        db.flush()
        v = ProductVariant(
            product_id=p.id,
            sku="NG-BANGLE-001",
            title="Size 2.4",
            mrp=Decimal("450.00"),
            selling_price=Decimal("350.00"),
            wholesale_price=Decimal("280.00"),
        )
        db.add(v)
        db.flush()
        db.add(Inventory(product_id=p.id, variant_id=v.id, location_id=loc.id, quantity_on_hand=20, quantity_reserved=0, reorder_level=5))
        db.commit()

    client = TestClient(app)
    a_tok = client.post("/api/v1/auth/login", json={"identifier": "nextgen-admin@adhya.test", "password": admin_pwd}).json()["access_token"]
    c_tok = client.post("/api/v1/auth/login", json={"identifier": "nextgen-cust@adhya.test", "password": cust_pwd}).json()["access_token"]

    try:
        yield client, {"Authorization": f"Bearer {a_tok}"}, {"Authorization": f"Bearer {c_tok}"}, IsoSession
    finally:
        app.dependency_overrides.clear()
        iso_engine.dispose()
        db_mod.engine, db_mod.SessionLocal, main_mod.engine, main_mod.SessionLocal = orig
        cache_invalidate_prefix("")
        try:
            os.remove(tmp_db_path)
        except OSError:
            pass


def test_whatsapp_and_business_location_live_sync(nextgen_client):
    client, a_headers, _, _ = nextgen_client
    patch = client.patch(
        "/api/v1/settings",
        headers=a_headers,
        json={
            "whatsapp_number": "7676997703",
            "google_maps_url": "https://maps.app.goo.gl/fFhwmMPq6gbVZwfW6",
            "physical_address": "#108, Pillappa Building, Yaranadahalli, Bengaluru - 560105",
            "customer_support_details": {
                "whatsapp": {
                    "enabled": True,
                    "country_code": "91",
                    "number": "7676997703",
                    "default_greeting": "Hello ADHYA FANCY GENERAL STORE!",
                },
                "location": {
                    "locality": "Yaranadahalli",
                    "pickup_available": True,
                },
            },
        },
    )
    assert patch.status_code == 200
    pub = client.get("/api/v1/settings").json()
    assert pub["whatsapp_number"] == "7676997703"
    assert pub["google_maps_url"] == "https://maps.app.goo.gl/fFhwmMPq6gbVZwfW6"
    assert pub["customer_support_details"]["whatsapp"]["enabled"] is True


def test_bug031_full_product_editing_and_inventory_lifecycle(nextgen_client):
    client, a_headers, _, IsoSession = nextgen_client
    with IsoSession() as db:
        prod = db.execute(select(Product).where(Product.sku == "NG-BANGLE-001")).scalar_one()
        inv = db.execute(select(Inventory).where(Inventory.product_id == prod.id)).scalar_one()
        pid, inv_id = prod.id, inv.id

    # Edit ALL fields including SKU, stock_quantity, low_stock_threshold, colour, size
    res = client.patch(
        f"/api/v1/products/{pid}",
        headers=a_headers,
        json={
            "sku": "NG-BANGLE-001-REV",
            "colour": "Antique Gold",
            "size": "2.6",
            "mrp": 480,
            "selling_price": 399,
            "stock_quantity": 20,
            "low_stock_threshold": 8,
        },
    )
    assert res.status_code == 200

    # Add Stock: 20 + 50 = 70
    add_r = client.post(
        "/api/v1/inventory/adjust",
        headers=a_headers,
        json={"inventory_id": inv_id, "quantity_delta": 50, "movement_type": "purchase_in", "note": "Supplier delivery"},
    )
    assert add_r.status_code == 200
    assert add_r.json()["quantity_on_hand"] == 70

    # Remove Stock: 70 - 10 = 60 (Damaged products)
    rem_r = client.post(
        "/api/v1/inventory/adjust",
        headers=a_headers,
        json={"inventory_id": inv_id, "quantity_delta": -10, "movement_type": "adjustment", "note": "Damaged products"},
    )
    assert rem_r.status_code == 200
    assert rem_r.json()["quantity_on_hand"] == 60

    # Reject removing more than available (60 - 100 -> 400)
    bad_rem = client.post(
        "/api/v1/inventory/adjust",
        headers=a_headers,
        json={"inventory_id": inv_id, "quantity_delta": -100, "movement_type": "adjustment", "note": "Invalid"},
    )
    assert bad_rem.status_code == 400

    # Stock Movement History contains previous_stock, quantity_added, quantity_removed, updated_stock
    mov = client.get(f"/api/v1/inventory/movements?inventory_id={inv_id}", headers=a_headers)
    assert mov.status_code == 200
    items = mov.json()["movements"]
    assert any(m["previous_stock"] == 70 and m["quantity_removed"] == 10 and m["updated_stock"] == 60 for m in items)

    # CSV Export & Import Preview/Confirm
    exp = client.get("/api/v1/inventory/export-csv", headers=a_headers)
    assert exp.status_code == 200
    assert "NG-BANGLE-001-REV" in exp.text

    csv_data = b"sku,quantity_delta,reason\nNG-BANGLE-001-REV,5,CSV Restock\n"
    imp_prev = client.post("/api/v1/inventory/import-csv?confirm=false", headers=a_headers, files={"file": ("inv.csv", io.BytesIO(csv_data), "text/csv")})
    assert imp_prev.status_code == 200 and imp_prev.json()["affected_count"] == 1
    imp_conf = client.post("/api/v1/inventory/import-csv?confirm=true", headers=a_headers, files={"file": ("inv.csv", io.BytesIO(csv_data), "text/csv")})
    assert imp_conf.status_code == 200 and imp_conf.json()["confirmed"] is True

    # Verify live customer product detail shows updated SKU, price ₹399, and stock 65
    live = client.get("/api/v1/products/designer-bangles-ng").json()
    assert live["sku"] == "NG-BANGLE-001-REV"
    assert float(live["selling_price"]) == 399.0
    assert live["variants"][0]["available_stock"] == 65


def test_ai_description_generator_and_dual_assistants(nextgen_client):
    client, a_headers, c_headers, _ = nextgen_client

    # 1. AI Product Description Generator (Write for Me + Kannada + Hindi + SEO)
    for act in ("generate", "rewrite", "shorter", "attractive", "seo", "translate_kn", "translate_hi"):
        r = client.post(
            "/api/v1/ai/generate-description",
            headers=a_headers,
            json={
                "name": "Designer Bangles",
                "category_name": "Bangles & Fashion Accessories",
                "brand_name": "Rich Jewellery",
                "colour": "Antique Gold",
                "size": "2.6",
                "action": act,
            },
        )
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["grounded"] is True
        assert body["requires_admin_review"] is True
        assert "Designer Bangles" in body["description"]

    # 2. Customer AI Store Assistant (live product search + delivery + location + privacy)
    ai_prod = client.post("/api/v1/ai/assistant", json={"message": "Show me bangles"})
    assert ai_prod.status_code == 200
    recs = ai_prod.json()["recommendations"]
    assert any(r["name"] == "Designer Bangles" and float(r["selling_price"]) == 399.0 and r["in_stock"] is True for r in recs)

    ai_del = client.post("/api/v1/ai/assistant", json={"message": "Is free delivery available?"})
    assert "500" in ai_del.json()["reply"]

    ai_loc = client.post("/api/v1/ai/assistant", json={"message": "Where is your shop?"})
    assert "fFhwmMPq6gbVZwfW6" in ai_loc.json()["reply"]

    ai_priv = client.post("/api/v1/ai/assistant", json={"message": "Track my order status"})
    assert "sign in" in ai_priv.json()["reply"].lower()

    # 3. Admin AI Business Assistant — blocked for customer (403), works for admin (200)
    forbidden = client.post("/api/v1/admin/ai/assistant", headers=c_headers, json={"question": "Show zero stock"})
    assert forbidden.status_code == 403

    adm_oos = client.post("/api/v1/admin/ai/assistant", headers=a_headers, json={"question": "Show all products with zero stock"})
    assert adm_oos.status_code == 200 and adm_oos.json()["grounded"] is True

    adm_price = client.post("/api/v1/admin/ai/assistant", headers=a_headers, json={"question": "How many products are missing prices?"})
    assert adm_price.status_code == 200 and "unpriced_count" in adm_price.json()["metric"]

    adm_rev = client.post("/api/v1/admin/ai/assistant", headers=a_headers, json={"question": "How much revenue was recorded this month?"})
    assert adm_rev.status_code == 200 and "monthly_revenue" in adm_rev.json()["metric"]


def test_section_de_direct_manual_entry_roundtrip_and_cost_privacy(nextgen_client):
    client, a_headers, _, IsoSession = nextgen_client
    with IsoSession() as db:
        cat = db.execute(select(Category)).scalars().first()
        cat_id = cat.id

    # Create product with decimal purchase cost 85.50, MRP 199, selling 149, wholesale 120, stock 100, threshold 10
    cr = client.post(
        "/api/v1/products",
        headers=a_headers,
        json={
            "name": "Manual Entry Test Bangles",
            "sku": "MANUAL-DE-001",
            "category_id": cat_id,
            "mrp": 199,
            "selling_price": 149,
            "wholesale_price": 120,
            "cost_price": 85.50,
            "low_stock_threshold": 10,
            "publication_status": "published",
            "variants": [
                {
                    "sku": "MANUAL-DE-001",
                    "title": "Standard",
                    "mrp": 199,
                    "selling_price": 149,
                    "wholesale_price": 120,
                    "initial_stock": 100,
                }
            ],
        },
    )
    assert cr.status_code == 201, cr.text
    slug = cr.json()["slug"]
    pid = cr.json()["id"]

    # Reopen as Admin -> all 6 Section D & E fields restored accurately
    adm_view = client.get(f"/api/v1/products/{slug}", headers=a_headers)
    assert adm_view.status_code == 200
    aj = adm_view.json()
    assert aj["mrp"] == 199.0
    assert aj["selling_price"] == 149.0
    assert aj["wholesale_price"] == 120.0
    assert aj["cost_price"] == 85.5
    assert aj["available_stock"] == 100
    assert aj["low_stock_threshold"] == 10

    # Public customer sees updated price & stock, but NEVER sees admin-only cost_price
    pub_view = client.get(f"/api/v1/products/{slug}").json()
    assert pub_view["selling_price"] == 149.0
    assert pub_view["available_stock"] == 100
    assert pub_view["cost_price"] is None

    # Edit all 6 values simultaneously via PATCH and verify persistence
    upd = client.patch(
        f"/api/v1/products/{pid}",
        headers=a_headers,
        json={
            "mrp": 249,
            "selling_price": 179.50,
            "wholesale_price": 140,
            "cost_price": 92.25,
            "stock_quantity": 0,
            "low_stock_threshold": 15,
        },
    )
    assert upd.status_code == 200
    adm_after = client.get(f"/api/v1/products/{slug}", headers=a_headers).json()
    assert adm_after["mrp"] == 249.0
    assert adm_after["selling_price"] == 179.5
    assert adm_after["wholesale_price"] == 140.0
    assert adm_after["cost_price"] == 92.25
    assert adm_after["available_stock"] == 0
    assert adm_after["low_stock_threshold"] == 15
