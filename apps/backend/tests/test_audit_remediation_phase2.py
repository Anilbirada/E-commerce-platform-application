"""
Regression Test Suite for Independent QA Audit Remediation (BUG-001 through BUG-014 & IMPROVEMENT-001..005).
Uses an isolated temporary SQLite database per module so dev_ecommerce.db is never touched.
"""
import os
import secrets
import tempfile
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

import app.core.database as db_mod
from app.core.database import Base, get_db
from app.core.seed import seed_initial_data
from app.core.security import hash_password
from app.main import app
from app.models.auth import Role, User, UserRole
from app.models.catalogue import Category, Product, ProductVariant
from app.models.inventory import Inventory, StockLocation
from app.models.commerce import Order


@pytest.fixture(scope="module")
def audit_client():
    db_mod.engine.dispose()
    fd, tmp_db_path = tempfile.mkstemp(prefix="test_audit_rem_", suffix=".db")
    os.close(fd)
    iso_engine = create_engine(
        f"sqlite:///{tmp_db_path}",
        connect_args={"check_same_thread": False},
        future=True,
    )
    IsoSession = sessionmaker(autocommit=False, autoflush=False, bind=iso_engine, future=True)
    Base.metadata.create_all(bind=iso_engine)

    with IsoSession() as db:
        seed_initial_data(db)
        # Ensure super_admin exists
        admin = db.scalar(select(User).where(User.email == "audit_admin@example.com"))
        if not admin:
            admin = User(
                full_name="Audit Admin",
                email="audit_admin@example.com",
                mobile="9000099901",
                password_hash=hash_password("AdminPass123!"),
                is_active=True,
                is_staff=True,
            )
            db.add(admin)
            db.flush()
            role = db.scalar(select(Role).where(Role.name == "super_admin"))
            if role:
                db.add(UserRole(user_id=admin.id, role_id=role.id))
            db.commit()

    def override_get_db():
        db = IsoSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as client:
        yield client, IsoSession

    app.dependency_overrides.pop(get_db, None)
    iso_engine.dispose()
    try:
        os.remove(tmp_db_path)
    except OSError:
        pass


def _login(client: TestClient, identifier: str, password: str) -> dict:
    r = client.post("/api/v1/auth/login", json={"identifier": identifier, "password": password})
    assert r.status_code == 200, r.text
    token = r.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_bug001_and_improvement003_cart_guards_and_price_change_detection(audit_client):
    client, IsoSession = audit_client

    # Register fresh customer
    cust_email = f"buyer_{secrets.token_hex(4)}@example.com"
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Cart Guard Buyer",
            "email": cust_email,
            "mobile": f"98{secrets.randbelow(89999999) + 10000000}",
            "password": "BuyerPassword123!",
        },
    )
    assert reg.status_code == 201, reg.text
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    with IsoSession() as db:
        cat = db.scalar(select(Category).limit(1))
        loc = db.scalar(select(StockLocation).limit(1))
        assert cat is not None and loc is not None

        # 1) Unpriced product (selling_price=0)
        p_unpriced = Product(
            sku="TST-UNPRICED-01",
            name="Unpriced Test Item",
            slug="unpriced-test-item",
            category_id=cat.id,
            mrp=Decimal("0"),
            selling_price=Decimal("0"),
            publication_status="published",
            status="active",
        )
        db.add(p_unpriced)
        db.flush()
        v_unpriced = ProductVariant(
            product_id=p_unpriced.id,
            sku="TST-UNPRICED-01-V1",
            title="Default",
            mrp=Decimal("0"),
            selling_price=Decimal("0"),
            is_active=True,
        )
        db.add(v_unpriced)
        db.flush()
        db.add(Inventory(product_id=p_unpriced.id, variant_id=v_unpriced.id, location_id=loc.id, quantity_on_hand=10, quantity_reserved=0))

        # 2) Draft product
        p_draft = Product(
            sku="TST-DRAFT-01",
            name="Draft Test Item",
            slug="draft-test-item",
            category_id=cat.id,
            mrp=Decimal("200"),
            selling_price=Decimal("150"),
            publication_status="draft",
            status="active",
        )
        db.add(p_draft)
        db.flush()
        v_draft = ProductVariant(
            product_id=p_draft.id,
            sku="TST-DRAFT-01-V1",
            title="Default",
            mrp=Decimal("200"),
            selling_price=Decimal("150"),
            is_active=True,
        )
        db.add(v_draft)
        db.flush()
        db.add(Inventory(product_id=p_draft.id, variant_id=v_draft.id, location_id=loc.id, quantity_on_hand=10, quantity_reserved=0))

        # 3) Zero-stock product
        p_oos = Product(
            sku="TST-OOS-01",
            name="Zero Stock Item",
            slug="zero-stock-item",
            category_id=cat.id,
            mrp=Decimal("200"),
            selling_price=Decimal("180"),
            publication_status="published",
            status="active",
        )
        db.add(p_oos)
        db.flush()
        v_oos = ProductVariant(
            product_id=p_oos.id,
            sku="TST-OOS-01-V1",
            title="Default",
            mrp=Decimal("200"),
            selling_price=Decimal("180"),
            is_active=True,
        )
        db.add(v_oos)
        db.flush()
        db.add(Inventory(product_id=p_oos.id, variant_id=v_oos.id, location_id=loc.id, quantity_on_hand=0, quantity_reserved=0))

        # 4) Valid priced + in-stock product
        p_valid = Product(
            sku="TST-VALID-01",
            name="Valid Priced Bangle",
            slug="valid-priced-bangle",
            category_id=cat.id,
            mrp=Decimal("600"),
            selling_price=Decimal("500"),
            publication_status="published",
            status="active",
        )
        db.add(p_valid)
        db.flush()
        v_valid = ProductVariant(
            product_id=p_valid.id,
            sku="TST-VALID-01-V1",
            title="Default",
            mrp=Decimal("600"),
            selling_price=Decimal("500"),
            is_active=True,
        )
        db.add(v_valid)
        db.flush()
        db.add(Inventory(product_id=p_valid.id, variant_id=v_valid.id, location_id=loc.id, quantity_on_hand=15, quantity_reserved=0))
        db.commit()
        p_unpriced_id, v_unpriced_id = p_unpriced.id, v_unpriced.id
        p_draft_id, v_draft_id = p_draft.id, v_draft.id
        p_oos_id, v_oos_id = p_oos.id, v_oos.id
        p_valid_id, v_valid_id = p_valid.id, v_valid.id

    # Assert BUG-001 guards
    r1 = client.post("/api/v1/cart/items", json={"product_id": p_unpriced_id, "variant_id": v_unpriced_id, "quantity": 1}, headers=headers)
    assert r1.status_code == 400, r1.text

    r2 = client.post("/api/v1/cart/items", json={"product_id": p_draft_id, "variant_id": v_draft_id, "quantity": 1}, headers=headers)
    assert r2.status_code == 404, r2.text

    r3 = client.post("/api/v1/cart/items", json={"product_id": p_oos_id, "variant_id": v_oos_id, "quantity": 1}, headers=headers)
    assert r3.status_code == 409, r3.text

    # Valid add succeeds
    r4 = client.post("/api/v1/cart/items", json={"product_id": p_valid_id, "variant_id": v_valid_id, "quantity": 1}, headers=headers)
    assert r4.status_code == 200, r4.text
    assert r4.json()["has_price_changes"] is False

    # Simulate Admin changing live price from 500 -> 550 (IMPROVEMENT-003)
    with IsoSession() as db:
        v = db.get(ProductVariant, v_valid_id)
        v.selling_price = Decimal("550")
        p = db.get(Product, v.product_id)
        p.selling_price = Decimal("550")
        db.commit()

    cart_after = client.get("/api/v1/cart", headers=headers)
    assert cart_after.status_code == 200
    body = cart_after.json()
    assert body["has_price_changes"] is True
    assert len(body["price_changes"]) == 1
    assert body["price_changes"][0]["previous_unit_price"] == 500.0
    assert body["price_changes"][0]["current_unit_price"] == 550.0

    # Acknowledge price changes
    ack = client.post("/api/v1/cart/acknowledge-price-changes", headers=headers)
    assert ack.status_code == 200
    assert ack.json()["has_price_changes"] is False


def test_bug003_profile_edit_and_change_password(audit_client):
    client, _ = audit_client
    email = f"prof_{secrets.token_hex(4)}@example.com"
    mobile = f"97{secrets.randbelow(89999999) + 10000000}"
    reg = client.post(
        "/api/v1/auth/register",
        json={"full_name": "Original Name", "email": email, "mobile": mobile, "password": "OldPassword1!"},
    )
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    # Edit profile
    new_email = f"prof_new_{secrets.token_hex(4)}@example.com"
    upd = client.patch(
        "/api/v1/customers/profile",
        json={"full_name": "Updated Customer", "email": new_email, "mobile": mobile},
        headers=headers,
    )
    assert upd.status_code == 200
    assert upd.json()["full_name"] == "Updated Customer"
    assert upd.json()["email"] == new_email

    # Wrong current password rejected
    bad_pw = client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "WrongPassword!", "new_password": "NewPassword2!"},
        headers=headers,
    )
    assert bad_pw.status_code == 400

    # Valid password change succeeds
    ok_pw = client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "OldPassword1!", "new_password": "NewPassword2!"},
        headers=headers,
    )
    assert ok_pw.status_code == 200

    # Login works with new password & updated email
    login_new = client.post("/api/v1/auth/login", json={"identifier": new_email, "password": "NewPassword2!"})
    assert login_new.status_code == 200


def test_bug004_admin_orders_search_and_filters(audit_client):
    client, IsoSession = audit_client
    admin_headers = _login(client, "audit_admin@example.com", "AdminPass123!")

    with IsoSession() as db:
        db.add(
            Order(
                order_number="ORD-SEARCH-991",
                order_type="retail",
                fulfilment_type="home_delivery",
                payment_method="cod",
                payment_status="pending",
                order_status="confirmed",
                subtotal=Decimal("600"),
                discount_amount=Decimal("0"),
                tax_amount=Decimal("0"),
                delivery_charge=Decimal("0"),
                total_amount=Decimal("600"),
                shipping_address_snapshot={"recipient_name": "Kiran Rao", "phone": "9888777666", "locality_name": "Electronic City"},
            )
        )
        db.commit()

    r = client.get("/api/v1/admin/orders?q=ORD-SEARCH-991&status_filter=confirmed&sort=latest&page=1&page_size=10", headers=admin_headers)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["total"] >= 1
    assert any(o["order_number"] == "ORD-SEARCH-991" for o in data["orders"])


def test_bug006_bug014_ocr_title_and_spec_cleaner(audit_client):
    client, IsoSession = audit_client
    admin_headers = _login(client, "audit_admin@example.com", "AdminPass123!")

    with IsoSession() as db:
        cat = db.scalar(select(Category).limit(1))
        p = Product(
            sku="TST-OCR-01",
            name="MFS Gold Eariings & Fingers Rings Set",
            slug="mfs-gold-eariings-fingers-rings",
            category_id=cat.id,
            mrp=Decimal("300"),
            selling_price=Decimal("250"),
            specifications={"brand": "MFS", "availability": "In Stock"},
            publication_status="published",
            status="active",
        )
        db.add(p)
        db.commit()
        pid = p.id

    prev = client.get("/api/v1/admin/catalogue/ocr-cleaner/preview", headers=admin_headers)
    assert prev.status_code == 200, prev.text
    assert prev.json()["total_suggestions"] >= 1

    app_res = client.post("/api/v1/admin/catalogue/ocr-cleaner/apply", json={}, headers=admin_headers)
    assert app_res.status_code == 200, app_res.text
    assert app_res.json()["updated_count"] >= 1

    with IsoSession() as db:
        fixed = db.get(Product, pid)
        assert "Earrings" in fixed.name
        assert "Finger Rings" in fixed.name
        assert "Brand" in fixed.specifications
        assert "Availability" in fixed.specifications


def test_bug008_notification_diagnostics_and_bug012_pin_check(audit_client):
    client, _ = audit_client
    admin_headers = _login(client, "audit_admin@example.com", "AdminPass123!")

    diag = client.post("/api/v1/admin/notifications/test-connection", headers=admin_headers)
    assert diag.status_code == 200, diag.text
    body = diag.json()
    assert "smtp" in body and "whatsapp_api" in body and "sms_api" in body

    pin = client.get("/api/v1/delivery/check/560105")
    assert pin.status_code == 200, pin.text
    p = pin.json()
    assert p["serviceable"] is True
    assert p["base_charge"] == 0.0
    assert p["minimum_order_value"] == 500.0
    assert p["free_delivery_enabled"] is True
