import hashlib
import hmac
import io
import os
import secrets
import tempfile
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

os.environ.setdefault("OTP_TEST_MODE", "true")
os.environ.setdefault("PAYMENT_TEST_MODE", "true")
os.environ.setdefault("LOCAL_STORAGE_PATH", "./test_storage")

import app.core.database as db_mod
import app.main as main_mod
from app.core.cache import cache_invalidate_prefix
from app.core.database import Base, get_db
from app.core.seed import seed_initial_data
from app.core.security import hash_password
from app.main import app
from app.models.auth import Role, User, UserRole
from app.models.inventory import Inventory


@pytest.fixture(scope="module")
def client():
    # Dispose any pre-existing shared engine handles (prevents WinError 32 on Windows)
    db_mod.engine.dispose()

    fd, tmp_db_path = tempfile.mkstemp(prefix="test_enterprise_", suffix=".db")
    os.close(fd)
    iso_engine = create_engine(
        f"sqlite:///{tmp_db_path}",
        connect_args={"check_same_thread": False},
        future=True,
    )

    @event.listens_for(iso_engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    IsoSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=iso_engine, future=True)

    orig_engine = db_mod.engine
    orig_session_local = db_mod.SessionLocal
    orig_main_engine = main_mod.engine
    orig_main_session = main_mod.SessionLocal

    db_mod.engine = iso_engine
    db_mod.SessionLocal = IsoSessionLocal
    main_mod.engine = iso_engine
    main_mod.SessionLocal = IsoSessionLocal
    cache_invalidate_prefix("")

    def _override_get_db():
        db = IsoSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_get_db
    Base.metadata.create_all(bind=iso_engine)

    db = IsoSessionLocal()
    try:
        seed_initial_data(db)
        # Create a super_admin and a printing_operator for RBAC tests
        admin = User(
            full_name="Test Super Admin",
            email="admin@rsrtest.local",
            password_hash=hash_password("AdminPass123!"),
            is_active=True,
            is_staff=True,
        )
        printer = User(
            full_name="Test Print Operator",
            email="printer@rsrtest.local",
            password_hash=hash_password("PrintPass123!"),
            is_active=True,
            is_staff=True,
        )
        db.add_all([admin, printer])
        db.flush()
        sa_role = db.query(Role).filter_by(name="super_admin").one()
        pr_role = db.query(Role).filter_by(name="printing_operator").one()
        db.add_all([
            UserRole(user_id=admin.id, role_id=sa_role.id),
            UserRole(user_id=printer.id, role_id=pr_role.id),
        ])
        db.commit()
    finally:
        db.close()

    try:
        with TestClient(app) as c:
            yield c
    finally:
        cache_invalidate_prefix("")
        app.dependency_overrides.pop(get_db, None)
        db_mod.engine = orig_engine
        db_mod.SessionLocal = orig_session_local
        main_mod.engine = orig_main_engine
        main_mod.SessionLocal = orig_main_session
        iso_engine.dispose()
        if os.path.exists(tmp_db_path):
            try:
                os.remove(tmp_db_path)
            except OSError:
                pass


def _login(client: TestClient, identifier: str, password: str) -> str:
    res = client.post("/api/v1/auth/login", json={"identifier": identifier, "password": password})
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


def test_health_and_sixteen_categories(client: TestClient):
    r = client.get("/api/v1/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"

    cats = client.get("/api/v1/categories")
    assert cats.status_code == 200
    assert len(cats.json()["categories"]) == 16


def test_unauthenticated_cannot_access_admin(client: TestClient):
    r = client.get("/api/v1/admin/dashboard")
    assert r.status_code == 401


def test_customer_address_create_update_default_and_delete(client: TestClient):
    registration = client.post(
        "/api/v1/auth/register",
        json={"full_name": "Address Customer", "email": "address_customer@example.com", "password": "Password123!"},
    )
    assert registration.status_code == 201, registration.text
    headers = {"Authorization": f"Bearer {registration.json()['access_token']}"}
    address_data = {
        "label": "Home",
        "recipient_name": "Address Customer",
        "phone": "9876543210",
        "line1": "10 Main Street",
        "city": "Bengaluru",
        "state": "Karnataka",
        "pin_code": "560001",
        "is_default": True,
    }

    first = client.post("/api/v1/customers/addresses", headers=headers, json=address_data)
    second = client.post("/api/v1/customers/addresses", headers=headers, json={**address_data, "line1": "20 Park Road"})
    assert first.status_code == 201, first.text
    assert second.status_code == 201, second.text

    first_id = first.json()["id"]
    second_id = second.json()["id"]
    addresses = client.get("/api/v1/customers/addresses", headers=headers).json()
    assert [address["id"] for address in addresses if address["is_default"]] == [second_id]

    updated = client.patch(
        f"/api/v1/customers/addresses/{first_id}",
        headers=headers,
        json={"line1": "11 Main Street", "is_default": True},
    )
    assert updated.status_code == 200, updated.text
    addresses = client.get("/api/v1/customers/addresses", headers=headers).json()
    assert [address["id"] for address in addresses if address["is_default"]] == [first_id]
    assert next(address for address in addresses if address["id"] == first_id)["line1"] == "11 Main Street"

    removed = client.delete(f"/api/v1/customers/addresses/{second_id}", headers=headers)
    assert removed.status_code == 200, removed.text
    assert [address["id"] for address in client.get("/api/v1/customers/addresses", headers=headers).json()] == [first_id]


def test_rbac_enforcement(client: TestClient):
    printer_token = _login(client, "printer@rsrtest.local", "PrintPass123!")
    r = client.get("/api/v1/admin/orders", headers={"Authorization": f"Bearer {printer_token}"})
    assert r.status_code == 403

    r_print = client.get("/api/v1/printing/staff/orders", headers={"Authorization": f"Bearer {printer_token}"})
    assert r_print.status_code == 200


def test_full_commerce_security_and_concurrency(client: TestClient):
    admin_token = _login(client, "admin@rsrtest.local", "AdminPass123!")

    # Admin creates product with initial stock of 3
    cats = client.get("/api/v1/categories").json()["categories"]
    cat_id = cats[0]["id"]
    p_res = client.post(
        "/api/v1/products",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={
            "category_id": cat_id,
            "name": "Bridal Gold-Plated Bangles Set",
            "sku": "BNG-001",
            "mrp": 999.00,
            "selling_price": 799.00,
            "wholesale_price": 650.00,
            "gst_rate": 3.00,
            "variants": [
                {"sku": "BNG-001-24", "title": "Size 2.4", "size": "2.4", "mrp": 999.00, "selling_price": 799.00, "initial_stock": 3}
            ],
        },
    )
    assert p_res.status_code == 201, p_res.text
    prod_id = p_res.json()["id"]

    # Register Customer A and Customer B
    ca = client.post("/api/v1/auth/register", json={"full_name": "Customer A", "email": "cust_a@example.com", "password": "Password123!"})
    assert ca.status_code == 201, ca.text
    token_a = ca.json()["access_token"]

    cb = client.post("/api/v1/auth/register", json={"full_name": "Customer B", "email": "cust_b@example.com", "password": "Password123!"})
    assert cb.status_code == 201, cb.text
    token_b = cb.json()["access_token"]

    # Customer A adds 2 units to cart and checks out
    client.post("/api/v1/cart/items", headers={"Authorization": f"Bearer {token_a}"}, json={"product_id": prod_id, "quantity": 2})
    idem_key = f"chk-{secrets.token_hex(8)}"
    chk_a = client.post(
        "/api/v1/checkout",
        headers={"Authorization": f"Bearer {token_a}"},
        json={"idempotency_key": idem_key, "fulfilment_type": "store_pickup", "payment_method": "razorpay"},
    )
    assert chk_a.status_code == 201, chk_a.text
    order_id = chk_a.json()["order_id"]

    # Idempotent replay returns same order
    chk_replay = client.post(
        "/api/v1/checkout",
        headers={"Authorization": f"Bearer {token_a}"},
        json={"idempotency_key": idem_key, "fulfilment_type": "store_pickup", "payment_method": "razorpay"},
    )
    assert chk_replay.status_code == 201
    assert chk_replay.json()["order_id"] == order_id
    assert chk_replay.json().get("idempotent_replay") is True

    # Customer B CANNOT access Customer A's order
    forbidden_res = client.get(f"/api/v1/orders/{order_id}", headers={"Authorization": f"Bearer {token_b}"})
    assert forbidden_res.status_code == 403

    # Customer B can order 2 units even though only 1 remains.
    client.post("/api/v1/cart/items", headers={"Authorization": f"Bearer {token_b}"}, json={"product_id": prod_id, "quantity": 2})
    oversell_res = client.post(
        "/api/v1/checkout",
        headers={"Authorization": f"Bearer {token_b}"},
        json={"idempotency_key": f"chk-{secrets.token_hex(8)}", "fulfilment_type": "store_pickup", "payment_method": "cod"},
    )
    assert oversell_res.status_code == 201, oversell_res.text
    with db_mod.SessionLocal() as db:
        inv = db.query(Inventory).filter_by(product_id=prod_id).one()
        assert inv.quantity_on_hand == 3
        assert inv.quantity_reserved == 4
        assert inv.quantity_available == 0

    # Payment creation & signature verification + idempotent webhook
    pg_res = client.post("/api/v1/payments/create", headers={"Authorization": f"Bearer {token_a}"}, json={"order_id": order_id, "provider": "razorpay"})
    assert pg_res.status_code == 200
    pg_order_id = pg_res.json()["provider_order_id"]
    pg_pay_id = "pay_test_12345"
    sig = hmac.new(b"test_mode_secret", f"{pg_order_id}|{pg_pay_id}".encode("utf-8"), hashlib.sha256).hexdigest()

    ver_res = client.post(
        "/api/v1/payments/verify",
        headers={"Authorization": f"Bearer {token_a}"},
        json={"order_id": order_id, "provider_order_id": pg_order_id, "provider_payment_id": pg_pay_id, "provider_signature": sig},
    )
    assert ver_res.status_code == 200
    assert ver_res.json()["verified"] is True

    # Duplicate webhook must be idempotent
    wh_payload = {"event_id": "evt_unique_001", "event": "payment.captured", "provider_order_id": pg_order_id, "provider_payment_id": pg_pay_id}
    w1 = client.post("/api/v1/payments/webhook/razorpay", json=wh_payload)
    w2 = client.post("/api/v1/payments/webhook/razorpay", json=wh_payload)
    assert w1.status_code == 200 and w1.json()["status"] == "processed"
    assert w2.status_code == 200 and w2.json()["status"] == "already_processed"


def test_checkout_without_inventory_record_and_partial_restock(client: TestClient):
    admin_token = _login(client, "admin@rsrtest.local", "AdminPass123!")
    headers = {"Authorization": f"Bearer {admin_token}"}
    cat_id = client.get("/api/v1/categories").json()["categories"][0]["id"]
    product = client.post(
        "/api/v1/products",
        headers=headers,
        json={
            "category_id": cat_id,
            "name": "Backorder Test Product",
            "sku": "BACKORDER-TEST",
            "mrp": 100,
            "selling_price": 100,
        },
    )
    assert product.status_code == 201, product.text
    product_id = product.json()["id"]
    with db_mod.SessionLocal() as db:
        inv = db.query(Inventory).filter_by(product_id=product_id).one()
        db.delete(inv)
        db.commit()

    guest_headers = {"X-Guest-Token": f"backorder-{secrets.token_hex(8)}"}
    add = client.post("/api/v1/cart/items", headers=guest_headers, json={"product_id": product_id, "quantity": 3})
    assert add.status_code == 200, add.text
    payload = {
        "idempotency_key": f"chk-{secrets.token_hex(8)}",
        "fulfilment_type": "store_pickup",
        "guest_email": "backorder@example.com",
    }
    checkout = client.post("/api/v1/checkout", headers=guest_headers, json=payload)
    assert checkout.status_code == 201, checkout.text
    replay = client.post("/api/v1/checkout", headers=guest_headers, json=payload)
    assert replay.status_code == 201
    assert replay.json()["order_id"] == checkout.json()["order_id"]
    with db_mod.SessionLocal() as db:
        inv = db.query(Inventory).filter_by(product_id=product_id).one()
        assert (inv.quantity_on_hand, inv.quantity_reserved, inv.quantity_available) == (0, 3, 0)
        inventory_id = inv.id

    restock = client.post(
        "/api/v1/inventory/adjust",
        headers=headers,
        json={"inventory_id": inventory_id, "quantity_delta": 1, "movement_type": "adjustment", "note": "Partial restock"},
    )
    assert restock.status_code == 200, restock.text
    assert restock.json()["quantity_on_hand"] == 1
    assert restock.json()["quantity_available"] == 0


def test_printing_customization_b2b_and_ai(client: TestClient):
    token_a = _login(client, "cust_a@example.com", "Password123!")
    token_b = _login(client, "cust_b@example.com", "Password123!")

    # Printing quote & upload
    q = client.post("/api/v1/printing/quote", json={"color_mode": "bw", "paper_size": "A4", "sided": "single", "page_count": 10, "copies": 2})
    assert q.status_code == 200
    assert q.json()["requires_manual_quote"] is False
    assert q.json()["quoted_amount"] == 40.0

    up = client.post(
        "/api/v1/printing/orders",
        headers={"Authorization": f"Bearer {token_a}"},
        data={"color_mode": "bw", "paper_size": "A4", "sided": "single", "copies": "1", "page_count": "5"},
        files={"file": ("notes.pdf", io.BytesIO(b"%PDF-1.4 test"), "application/pdf")},
    )
    assert up.status_code == 201, up.text

    # Customer B cannot download Customer A's print file
    my_prints = client.get("/api/v1/printing/orders", headers={"Authorization": f"Bearer {token_a}"}).json()["orders"]
    file_id = my_prints[0]["files"][0]["id"]
    dl_b = client.get(f"/api/v1/printing/files/{file_id}/download", headers={"Authorization": f"Bearer {token_b}"})
    assert dl_b.status_code == 403

    # Customization project
    tmpls = client.get("/api/v1/customization/templates").json()["templates"]
    cst = client.post(
        "/api/v1/customization/projects",
        headers={"Authorization": f"Bearer {token_a}"},
        json={"template_id": tmpls[0]["id"], "selected_color": "#FFFFFF", "selected_size": "M", "quantity": 2, "design_state": {"texts": ["RSR"]}},
    )
    assert cst.status_code == 201

    # B2B bulk quotation request
    rfq = client.post(
        "/api/v1/b2b/quotations/request",
        headers={"Authorization": f"Bearer {token_a}"},
        json={"organization_name": "Sunrise Public School", "contact_name": "Principal", "contact_phone": "9999999999", "items_requested": [{"item": "Notebooks", "qty": 500}]},
    )
    assert rfq.status_code == 201

    # AI Assistant grounded search
    ai = client.post("/api/v1/ai/assistant", json={"message": "Show me Bridal Bangles"})
    assert ai.status_code == 200
    assert ai.json()["grounded"] is True
    assert len(ai.json()["recommendations"]) >= 1


def test_real_catalogue_import_and_manager_pipeline(client: TestClient):
    from app.core.real_catalogue_seed import import_real_catalogue
    db = db_mod.SessionLocal()
    try:
        res = import_real_catalogue(db)
        assert res["total_dataset"] == 160
        assert res["imported"] == 160
    finally:
        db.close()

    admin_token = _login(client, "admin@rsrtest.local", "AdminPass123!")
    headers = {"Authorization": f"Bearer {admin_token}"}

    # Preview & commit a JSON batch
    preview = client.post(
        "/api/v1/catalogue-manager/import/preview",
        headers=headers,
        json={
            "source_format": "json",
            "items": [
                {
                    "product_name": "Test Verified Notebook",
                    "brand_name": "Classmate",
                    "category_slug": "paper-books-office-supplies",
                    "sku": "TEST-NB-999",
                    "mrp": 100.0,
                    "online_reference_price": 90.0,
                    "shop_selling_price": 95.0,
                    "source_name": "statmo.in",
                }
            ],
        },
    )
    assert preview.status_code == 200
    assert preview.json()["valid_count"] == 1

    commit = client.post(
        "/api/v1/catalogue-manager/import/commit",
        headers=headers,
        json={
            "source_format": "json",
            "items": [
                {
                    "product_name": "Test Verified Notebook",
                    "brand_name": "Classmate",
                    "category_slug": "paper-books-office-supplies",
                    "sku": "TEST-NB-999",
                    "mrp": 100.0,
                    "online_reference_price": 90.0,
                    "shop_selling_price": 95.0,
                    "source_name": "statmo.in",
                }
            ],
        },
    )
    assert commit.status_code == 201
    batch_id = commit.json()["batch_id"]

    # Price check must NOT overwrite shop's approved selling_price (95.0)
    prods = client.get("/api/v1/catalogue-manager/products", headers=headers).json()["items"]
    nb = next(p for p in prods if p["sku"] == "TEST-NB-999")
    pc = client.post(
        f"/api/v1/catalogue-manager/products/{nb['id']}/price-check",
        headers=headers,
        json={"new_online_reference_price": 85.0, "source_name": "bigbasket.com"},
    )
    assert pc.status_code == 200
    assert pc.json()["update_status"] == "pending_approval"

    prods_after = client.get("/api/v1/catalogue-manager/products", headers=headers).json()["items"]
    nb_after = next(p for p in prods_after if p["sku"] == "TEST-NB-999")
    assert nb_after["shop_selling_price"] == 95.0
    assert nb_after["online_reference_price"] == 85.0

    # Rollback batch
    rb = client.post(f"/api/v1/catalogue-manager/import/{batch_id}/rollback", headers=headers)
    assert rb.status_code == 200
    assert rb.json()["status"] == "rolled_back"


def test_security_negative_inputs_and_lockout(client: TestClient):
    # Duplicate email registration -> 409
    dup = client.post("/api/v1/auth/register", json={"full_name": "Dup", "email": "cust_a@example.com", "password": "Password123!"})
    assert dup.status_code == 409

    # Invalid OTP -> 400
    client.post("/api/v1/auth/otp/request", json={"target": "9876543211", "purpose": "login"})
    bad_otp = client.post("/api/v1/auth/otp/verify", json={"target": "9876543211", "otp": "000000", "purpose": "login"})
    assert bad_otp.status_code == 400

    # Account lockout after 5 failed passwords -> 429
    client.post("/api/v1/auth/register", json={"full_name": "Lock User", "email": "locktest@example.com", "password": "ValidPassword123!"})
    for _ in range(5):
        r = client.post("/api/v1/auth/login", json={"identifier": "locktest@example.com", "password": "WrongPassword!"})
        assert r.status_code == 401
    locked = client.post("/api/v1/auth/login", json={"identifier": "locktest@example.com", "password": "ValidPassword123!"})
    assert locked.status_code == 429

    # SQL injection attempt in search -> safe parameterized query
    sqli = client.get("/api/v1/products?q=' OR 1=1--")
    assert sqli.status_code == 200
    assert sqli.json()["total"] == 0

    # Invalid file extension upload to printing -> 400
    token_a = _login(client, "cust_a@example.com", "Password123!")
    bad_file = client.post(
        "/api/v1/printing/orders",
        headers={"Authorization": f"Bearer {token_a}"},
        data={"color_mode": "bw", "paper_size": "A4", "sided": "single", "copies": "1", "page_count": "2"},
        files={"file": ("malware.exe", io.BytesIO(b"MZ"), "application/octet-stream")},
    )
    assert bad_file.status_code == 400

    # Duplicate payment creation on already-paid order -> 400
    orders = client.get("/api/v1/orders", headers={"Authorization": f"Bearer {token_a}"}).json()["orders"]
    paid_oid = orders[0]["id"]
    dup_pg = client.post("/api/v1/payments/create", headers={"Authorization": f"Bearer {token_a}"}, json={"order_id": paid_oid, "provider": "razorpay"})
    assert dup_pg.status_code == 400

    # Create fresh pending order & test invalid payment signature -> 400
    prods = client.get("/api/v1/products?page_size=2").json()["items"]
    client.post("/api/v1/cart/items", headers={"Authorization": f"Bearer {token_a}"}, json={"product_id": prods[0]["id"], "quantity": 1})
    chk_new = client.post(
        "/api/v1/checkout",
        headers={"Authorization": f"Bearer {token_a}"},
        json={"idempotency_key": f"neg-sig-{secrets.token_hex(6)}", "fulfilment_type": "store_pickup", "payment_method": "razorpay"},
    )
    assert chk_new.status_code == 201
    new_oid = chk_new.json()["order_id"]
    pg = client.post("/api/v1/payments/create", headers={"Authorization": f"Bearer {token_a}"}, json={"order_id": new_oid, "provider": "razorpay"}).json()
    bad_sig = client.post(
        "/api/v1/payments/verify",
        headers={"Authorization": f"Bearer {token_a}"},
        json={"order_id": new_oid, "provider_order_id": pg["provider_order_id"], "provider_payment_id": "pay_bad", "provider_signature": "tampered"},
    )
    assert bad_sig.status_code == 400


def test_coupons_refunds_delivery_b2b_and_image_dashboard(client: TestClient):
    admin_token = _login(client, "admin@rsrtest.local", "AdminPass123!")
    admin_headers = {"Authorization": f"Bearer {admin_token}"}
    token_a = _login(client, "cust_a@example.com", "Password123!")
    cust_headers = {"Authorization": f"Bearer {token_a}"}

    # Create coupon & apply
    c_res = client.post(
        "/api/v1/coupons",
        headers=admin_headers,
        json={"code": "QA10", "discount_type": "percentage", "discount_value": 10, "min_order_value": 50},
    )
    assert c_res.status_code == 201
    prods = client.get("/api/v1/products?page_size=2").json()["items"]
    client.post("/api/v1/cart/items", headers=cust_headers, json={"product_id": prods[0]["id"], "quantity": 1})
    applied = client.post("/api/v1/cart/coupon", headers=cust_headers, json={"code": "QA10"})
    assert applied.status_code == 200
    assert applied.json()["coupon"]["code"] == "QA10"

    # COD Checkout & Refund request
    chk = client.post(
        "/api/v1/checkout",
        headers=cust_headers,
        json={"idempotency_key": f"qa-cod-{secrets.token_hex(6)}", "fulfilment_type": "home_delivery", "payment_method": "cod"},
    )
    assert chk.status_code == 201
    oid = chk.json()["order_id"]
    ref = client.post("/api/v1/refunds", headers=cust_headers, json={"order_id": oid, "amount": 10.0, "reason": "QA refund test"})
    assert ref.status_code == 201

    # Delivery PIN code check
    client.post("/api/v1/delivery/areas", headers=admin_headers, json={"pin_code": "560001", "area_name": "MG Road", "city": "Bengaluru"})
    pin_ok = client.get("/api/v1/delivery/check/560001")
    assert pin_ok.status_code == 200 and pin_ok.json()["serviceable"] is True
    pin_no = client.get("/api/v1/delivery/check/999999")
    assert pin_no.status_code == 200 and pin_no.json()["serviceable"] is False

    # Admin Dashboard, Audit Logs & Image Dashboard
    dash = client.get("/api/v1/admin/dashboard", headers=admin_headers)
    assert dash.status_code == 200 and dash.json()["orders"]["total"] >= 1
    logs = client.get("/api/v1/admin/audit-logs", headers=admin_headers)
    assert logs.status_code == 200 and len(logs.json()["logs"]) >= 1
    img_dash = client.get("/api/v1/catalogue-manager/image-dashboard", headers=admin_headers)
    assert img_dash.status_code == 200 and img_dash.json()["summary"]["total_categories"] == 16

    # Admin Image Upload & Delete
    up = client.post(
        f"/api/v1/catalogue-manager/products/{prods[0]['id']}/images/upload?is_primary=true",
        headers=admin_headers,
        files={"file": ("qa_photo.png", io.BytesIO(b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"), "image/png")},
    )
    assert up.status_code == 201
    img_id = up.json()["id"]
    dl = client.delete(f"/api/v1/catalogue-manager/images/{img_id}", headers=admin_headers)
    assert dl.status_code == 200


def test_adhya_settings_upi_qr_printing_rules_and_customer_classification(client: TestClient):
    admin_token = _login(client, "admin@rsrtest.local", "AdminPass123!")
    admin_headers = {"Authorization": f"Bearer {admin_token}"}
    token_a = _login(client, "cust_a@example.com", "Password123!")
    cust_headers = {"Authorization": f"Bearer {token_a}"}

    # 1. Authoritative Business Settings & Local Store PIN 560105
    pub_settings = client.get("/api/v1/settings").json()
    assert pub_settings["legal_business_name"] == "ADHYA FANCY GENERAL STORE"
    assert pub_settings["business_email"] == "Adhyafancygeneralstore@gmail.com"
    assert pub_settings["upi_qr_image_url"] == "/images/adhya-upi-qr.jpg"
    assert "560105" in pub_settings["physical_address"]

    pin_560105 = client.get("/api/v1/delivery/check/560105")
    assert pin_560105.status_code == 200 and pin_560105.json()["serviceable"] is True

    # 2. Printing Price Rules (B&W ₹2/₹4, Colour ₹10/₹20, transparent breakdown, Admin update)
    q_bw_double = client.post(
        "/api/v1/printing/quote",
        json={"color_mode": "bw", "paper_size": "A4", "sided": "double", "page_count": 5, "copies": 2},
    ).json()
    assert q_bw_double["requires_manual_quote"] is False
    assert q_bw_double["quoted_amount"] == 40.0  # 5 * 2 * 4.00
    assert q_bw_double["breakdown"]["pricing_basis"] == "per_page"

    rules_res = client.get("/api/v1/printing/admin/price-rules", headers=admin_headers)
    assert rules_res.status_code == 200
    assert len(rules_res.json()["price_rules"]) >= 6

    # 3. UPI QR Payment Flow: Submit UTR -> Pending Verification (NOT auto-confirmed) -> Admin Verify
    prods = client.get("/api/v1/products?page_size=2").json()["items"]
    client.post("/api/v1/cart/items", headers=cust_headers, json={"product_id": prods[0]["id"], "quantity": 1})
    chk = client.post(
        "/api/v1/checkout",
        headers=cust_headers,
        json={"idempotency_key": f"upi-qr-{secrets.token_hex(6)}", "fulfilment_type": "store_pickup", "payment_method": "upi_qr"},
    )
    assert chk.status_code == 201
    upi_oid = chk.json()["order_id"]

    upi_sub = client.post(
        "/api/v1/payments/upi-qr/submit",
        headers=cust_headers,
        json={"order_id": upi_oid, "upi_reference": "UTR429912345678"},
    )
    assert upi_sub.status_code == 200
    assert upi_sub.json()["payment_status"] == "pending_verification"
    assert upi_sub.json()["order_status"] == "pending"  # Never auto-confirmed!
    payment_id = upi_sub.json()["payment_id"]

    # Admin verifies UPI payment
    verify_res = client.post(
        f"/api/v1/admin/payments/{payment_id}/verify-upi",
        headers=admin_headers,
        json={"decision": "approve", "notes": "Verified in SBI merchant statement"},
    )
    assert verify_res.status_code == 200
    assert verify_res.json()["status"] == "captured"
    assert verify_res.json()["order_payment_status"] == "paid"

    # Duplicate verification must be rejected (409)
    dup_verify = client.post(
        f"/api/v1/admin/payments/{payment_id}/verify-upi",
        headers=admin_headers,
        json={"decision": "approve"},
    )
    assert dup_verify.status_code == 409

    # 4. Customer Directory & Wholesale Classification
    custs = client.get("/api/v1/admin/customers", headers=admin_headers).json()["customers"]
    assert len(custs) >= 1
    cust_id = custs[0]["id"]
    cls_res = client.patch(
        f"/api/v1/admin/customers/{cust_id}/classification",
        headers=admin_headers,
        json={"customer_type": "wholesale"},
    )
    assert cls_res.status_code == 200 and cls_res.json()["customer_type"] == "wholesale"


def test_security_headers_health_database_and_bff_storefront(client: TestClient):
    from app.core.config import Settings

    # Regression for BUG-010: Security headers & /health/database
    r_db = client.get("/health/database")
    assert r_db.status_code == 200
    assert r_db.json() == {"status": "healthy", "database": "connected"}
    assert r_db.headers.get("x-content-type-options") == "nosniff"
    assert r_db.headers.get("x-frame-options") == "DENY"
    assert r_db.headers.get("referrer-policy") == "strict-origin-when-cross-origin"

    # /api/v1/bff/storefront direct FastAPI aggregation
    r_bff = client.get("/api/v1/bff/storefront")
    assert r_bff.status_code == 200
    data = r_bff.json()
    assert data["settings"]["legal_business_name"] == "ADHYA FANCY GENERAL STORE"
    assert len(data["categories"]) == 16

    # Production SQLite fallback guard
    with pytest.raises(ValueError):
        _ = Settings(APP_ENV="production", DATABASE_URL="sqlite:///./forbidden.db").normalized_database_url


def test_live_price_sync_500_to_450_and_dynamic_category_service(client: TestClient):
    admin_token = _login(client, "admin@rsrtest.local", "AdminPass123!")
    admin_headers = {"Authorization": f"Bearer {admin_token}"}
    cust_token = _login(client, "cust_a@example.com", "Password123!")
    cust_headers = {"Authorization": f"Bearer {cust_token}"}

    # 1. Admin creates product at MRP ₹600, Selling Price ₹500
    cats = client.get("/api/v1/categories").json()["categories"]
    cat_id = cats[0]["id"]
    p_res = client.post(
        "/api/v1/products",
        headers=admin_headers,
        json={
            "category_id": cat_id,
            "name": "Adhya Live Price Sync Necklace",
            "sku": "ADHYA-LIVE-500",
            "mrp": 600.00,
            "selling_price": 500.00,
            "gst_rate": 3.00,
            "variants": [
                {"sku": "ADHYA-LIVE-500-STD", "title": "Standard", "mrp": 600.00, "selling_price": 500.00, "initial_stock": 10}
            ],
        },
    )
    assert p_res.status_code == 201, p_res.text
    prod_id = p_res.json()["id"]
    prod_slug = p_res.json()["slug"]

    # Customer sees ₹500 on catalogue & PDP (populates public cache)
    list_500 = client.get("/api/v1/products?q=ADHYA-LIVE-500").json()
    assert list_500["total"] == 1
    assert list_500["items"][0]["selling_price"] == 500.0
    pdp_500 = client.get(f"/api/v1/products/{prod_slug}").json()
    assert pdp_500["selling_price"] == 500.0
    assert pdp_500["variants"][0]["selling_price"] == 500.0

    # Validation checks: negative price & selling_price > MRP blocked (400)
    assert client.patch(f"/api/v1/products/{prod_id}", headers=admin_headers, json={"selling_price": -10}).status_code == 400
    assert client.patch(f"/api/v1/products/{prod_id}", headers=admin_headers, json={"selling_price": 700}).status_code == 400
    # Unauthorized customer cannot modify price (403)
    assert client.patch(f"/api/v1/products/{prod_id}", headers=cust_headers, json={"selling_price": 1}).status_code == 403

    # 2. Admin changes price from ₹500 -> ₹450
    upd = client.patch(
        f"/api/v1/products/{prod_id}",
        headers=admin_headers,
        json={"selling_price": 450.00, "price_change_reason": "Festival Offer"},
    )
    assert upd.status_code == 200 and upd.json()["selling_price"] == 450.0

    # Customer immediately sees ₹450 on catalogue & PDP (cache invalidated + variant synced!)
    list_450 = client.get("/api/v1/products?q=ADHYA-LIVE-500").json()
    assert list_450["items"][0]["selling_price"] == 450.0
    assert list_450["items"][0]["variants"][0]["selling_price"] == 450.0
    pdp_450 = client.get(f"/api/v1/products/{prod_slug}").json()
    assert pdp_450["selling_price"] == 450.0
    assert pdp_450["variants"][0]["selling_price"] == 450.0

    # Price history recorded
    ph = client.get(f"/api/v1/admin/price-history?product_id={prod_id}", headers=admin_headers)
    assert ph.status_code == 200
    assert ph.json()["history"][0]["old_price"] == 500.0
    assert ph.json()["history"][0]["new_price"] == 450.0

    # 3. Customer adds to cart -> cart & checkout compute ₹450
    cart_add = client.post("/api/v1/cart/items", headers=cust_headers, json={"product_id": prod_id, "quantity": 1})
    assert cart_add.status_code == 200
    assert any(it["product_id"] == prod_id and it["unit_price"] == 450.0 for it in cart_add.json()["items"])

    chk = client.post(
        "/api/v1/checkout",
        headers=cust_headers,
        json={"idempotency_key": f"live-sync-{secrets.token_hex(6)}", "fulfilment_type": "store_pickup", "payment_method": "cod"},
    )
    assert chk.status_code == 201
    oid = chk.json()["order_id"]
    ord_detail = client.get(f"/api/v1/orders/{oid}", headers=cust_headers).json()
    assert ord_detail["items"][0]["unit_price"] == 450.0

    # 4. Subsequent price change to ₹480 must NOT alter historical order price (remains ₹450)
    assert client.patch(f"/api/v1/products/{prod_id}", headers=admin_headers, json={"selling_price": 480.00}).status_code == 200
    ord_after = client.get(f"/api/v1/orders/{oid}", headers=cust_headers).json()
    assert ord_after["items"][0]["unit_price"] == 450.0

    # 5. Dynamic Category & Customized Gift Template updates reflect immediately
    cat_upd = client.patch(f"/api/v1/categories/{cat_id}", headers=admin_headers, json={"description": "Updated live category description"})
    assert cat_upd.status_code == 200
    tmpls = client.get("/api/v1/customization/templates").json()["templates"]
    t_id = tmpls[0]["id"]
    t_upd = client.patch(f"/api/v1/customization/admin/templates/{t_id}", headers=admin_headers, json={"base_price": 325.00})
    assert t_upd.status_code == 200 and t_upd.json()["base_price"] == 325.0
    tmpls_after = client.get("/api/v1/customization/templates").json()["templates"]
    assert any(t["id"] == t_id and t["base_price"] == 325.0 for t in tmpls_after)
