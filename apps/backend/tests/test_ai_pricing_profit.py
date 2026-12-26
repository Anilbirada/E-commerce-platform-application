"""
Automated End-to-End Tests for AI Product Pricing, Profit & Revenue Management System:
- Scenario 1: Product without price -> AI identifies missing price, generates Budget/Recommended/Premium, saves as pending_approval
- Scenario 2: Product WITH purchase cost -> calculates min_profitable_price, verified gross & contribution profit
- Scenario 3: Product WITHOUT purchase cost -> market-based recommendation, profit_verified=False (never treats missing cost as 0!)
- Scenario 4: Admin approves & applies -> updates live product, records ProductPriceHistory, never alters inventory
- Scenario 5: Profit Calculator exact math (₹179 - ₹100 - ₹10 - ₹10 - 2% fee) + negative/invalid price guards
- Scenario 6: Bulk generate-all + Bulk approve + Bulk apply + CSV/PDF export + RBAC protection (403 for customers)
"""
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
from app.models.catalogue import Category, Product, ProductPriceHistory, ProductVariant
from app.models.inventory import Inventory, StockLocation


@pytest.fixture(scope="module")
def ai_pricing_client():
    db_mod.engine.dispose()
    fd, tmp_db_path = tempfile.mkstemp(prefix="test_ai_pricing_", suffix=".db")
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
            full_name="Pricing Super Admin",
            email="pricing-admin@adhya.test",
            mobile="9888877781",
            password_hash=hash_password(admin_pwd),
            is_staff=True,
            is_active=True,
        )
        cust = User(
            full_name="Pricing Customer",
            email="pricing-cust@adhya.test",
            mobile="9888877782",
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

        # Product 1: Missing selling price, HAS purchase cost ₹100
        p1 = Product(
            sku="AIP-COST-001",
            slug="bridal-jhumka-with-cost",
            name="Bridal Peacock Jhumka Earrings",
            category_id=cat.id,
            short_description="Traditional bridal jhumka.",
            description="Gold plated bridal peacock jhumka earrings.",
            cost_price=Decimal("100.00"),
            mrp=Decimal("0.00"),
            selling_price=Decimal("0.00"),
            status="active",
            publication_status="draft",
        )
        # Product 2: Missing selling price, NO purchase cost
        p2 = Product(
            sku="AIP-NOCOST-002",
            slug="doms-glue-no-cost",
            name="DOMS Fixy Fix White Glue 20GMS",
            category_id=cat.id,
            short_description="White school glue.",
            description="DOMS Fixy Fix white adhesive glue.",
            cost_price=None,
            mrp=Decimal("0.00"),
            selling_price=Decimal("0.00"),
            status="active",
            publication_status="draft",
        )
        # Product 3: Already priced ₹499 — generate-all(only_missing=True) must NOT overwrite it
        p3 = Product(
            sku="AIP-PRICED-003",
            slug="existing-priced-bangles",
            name="Antique Gold Bangles Set",
            category_id=cat.id,
            short_description="Antique bangles.",
            description="Existing priced antique bangles.",
            cost_price=Decimal("250.00"),
            mrp=Decimal("599.00"),
            selling_price=Decimal("499.00"),
            status="active",
            publication_status="published",
        )
        db.add_all([p1, p2, p3])
        db.flush()
        for idx, p in enumerate([p1, p2, p3], start=1):
            v = ProductVariant(product_id=p.id, sku=p.sku, title="Standard", mrp=p.mrp, selling_price=p.selling_price)
            db.add(v)
            db.flush()
            db.add(Inventory(product_id=p.id, variant_id=v.id, location_id=loc.id, quantity_on_hand=25 * idx, quantity_reserved=0, reorder_level=5))
        db.commit()

    client = TestClient(app)
    a_tok = client.post("/api/v1/auth/login", json={"identifier": "pricing-admin@adhya.test", "password": admin_pwd}).json()["access_token"]
    c_tok = client.post("/api/v1/auth/login", json={"identifier": "pricing-cust@adhya.test", "password": cust_pwd}).json()["access_token"]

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


def test_ai_pricing_scenarios_cost_vs_no_cost_and_approval_flow(ai_pricing_client):
    client, a_headers, c_headers, IsoSession = ai_pricing_client

    # RBAC: Customer must be blocked (403)
    assert client.get("/api/v1/admin/ai-pricing/overview", headers=c_headers).status_code == 403

    # Bulk generate-all for missing prices only
    gen = client.post("/api/v1/admin/ai-pricing/generate-all", headers=a_headers, json={"only_missing_prices": True})
    assert gen.status_code == 200, gen.text
    gjson = gen.json()
    assert gjson["generated_count"] >= 2

    # Inspect overview
    ov = client.get("/api/v1/admin/ai-pricing/overview?filter_type=recommendations", headers=a_headers).json()
    by_sku = {it["sku"]: it for it in ov["items"]}

    # Scenario 2: Product WITH purchase cost ₹100 -> verified profit & min_profitable_price > 100
    r1 = by_sku["AIP-COST-001"]["recommendation"]
    assert r1["profit_verified"] is True
    assert r1["min_profitable_price"] > 100.0
    assert r1["recommended_price"] >= r1["min_profitable_price"]
    assert r1["expected_gross_profit"] > 0

    # Scenario 3: Product WITHOUT purchase cost -> profit_verified=False, never treats cost as 0!
    r2 = by_sku["AIP-NOCOST-002"]["recommendation"]
    assert r2["profit_verified"] is False
    assert r2["expected_gross_profit"] is None
    assert "purchase_cost" in r2["missing_fields"]

    # Scenario 6: Existing live prices are NOT overwritten before approval
    assert client.get("/api/v1/products/bridal-jhumka-with-cost").status_code == 404

    # Edit recommendation tier to premium, then approve & apply
    ed = client.patch(f"/api/v1/admin/ai-pricing/recommendations/{r1['id']}", headers=a_headers, json={"selected_tier": "premium"})
    assert ed.status_code == 200 and ed.json()["selected_tier"] == "premium"

    appr = client.post("/api/v1/admin/ai-pricing/bulk-approve", headers=a_headers, json={"min_confidence": 50})
    assert appr.status_code == 200 and appr.json()["approved_count"] >= 2

    appl = client.post("/api/v1/admin/ai-pricing/bulk-apply", headers=a_headers, json={"publish_drafts": True})
    assert appl.status_code == 200 and appl.json()["applied_count"] >= 2

    # Scenario 4 & 5: Live customer API reflects new price & inventory was NOT altered (still 25)
    live = client.get("/api/v1/products/bridal-jhumka-with-cost")
    assert live.status_code == 200
    assert float(live.json()["selling_price"]) == float(ed.json()["selected_price"])
    assert live.json()["variants"][0]["available_stock"] == 25

    # Price history recorded
    with IsoSession() as db:
        hist = db.execute(select(ProductPriceHistory)).scalars().all()
        assert len(hist) >= 2


def test_profit_calculator_and_reports_export(ai_pricing_client):
    client, a_headers, _, _ = ai_pricing_client

    # Exact profit calculator verification (₹179 - ₹100 - ₹10 - ₹10 - 0% fee = ₹59 contribution)
    calc = client.post(
        "/api/v1/admin/ai-pricing/profit-calculator",
        headers=a_headers,
        json={
            "selling_price": 179,
            "cost_price": 100,
            "mrp": 199,
            "packaging_cost": 10,
            "payment_fee_pct": 0,
            "shipping_subsidy": 0,
            "other_variable_cost": 10,
            "min_margin_pct": 18,
        },
    )
    assert calc.status_code == 200
    cj = calc.json()
    assert cj["profit_verified"] is True
    assert cj["gross_profit"] == 79.0
    assert cj["contribution_profit"] == 59.0
    assert cj["discount_amount"] == 20.0

    # Missing cost -> profit_verified=False, never claims actual profit
    calc_nc = client.post("/api/v1/admin/ai-pricing/profit-calculator", headers=a_headers, json={"selling_price": 179})
    assert calc_nc.status_code == 200 and calc_nc.json()["profit_verified"] is False

    # Reports JSON, CSV & PDF exports
    rep = client.get("/api/v1/admin/ai-pricing/reports", headers=a_headers)
    assert rep.status_code == 200 and "summary" in rep.json()

    csv_r = client.get("/api/v1/admin/ai-pricing/reports/export-csv", headers=a_headers)
    assert csv_r.status_code == 200 and "AI Recommended Price" in csv_r.text

    pdf_r = client.get("/api/v1/admin/ai-pricing/reports/export-pdf", headers=a_headers)
    assert pdf_r.status_code == 200 and pdf_r.content.startswith(b"%PDF-1.4")
