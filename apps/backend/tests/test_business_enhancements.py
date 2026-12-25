"""
Automated End-to-End Tests for Business Enhancements:
- Feature 1: Brand Management (create, rename, logo upload, customer sync)
- Feature 2: Category & Subcategory Management (create, edit, safe delete/reassign)
- Feature 3: ₹500 Minimum Order Value for Home Delivery (₹100/₹499 blocked, ₹500/₹550 FREE, Store Pickup allowed)
- Features 4-7: Bengaluru 5 Zones, 110 Verified Localities, Validation, Customer Addresses & Immutable Order Snapshot
"""
import io
import os
import secrets
import tempfile
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

import app.core.database as db_mod
import app.main as main_mod
from app.core.cache import cache_invalidate_prefix
from app.core.database import Base, get_db
from app.core.seed import seed_initial_data
from app.core.security import hash_password
from app.main import app
from app.models.auth import Role, User, UserRole


@pytest.fixture(scope="module")
def enh_client():
    db_mod.engine.dispose()
    fd, tmp_db_path = tempfile.mkstemp(prefix="test_enhancements_", suffix=".db")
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

    with IsoSession() as db:
        seed_initial_data(db)
        admin = User(
            full_name="Enhancement Super Admin",
            email="enh.admin@example.com",
            mobile="9876544444",
            password_hash=hash_password("EnhAdmin@123"),
            is_active=True,
            is_staff=True,
        )
        db.add(admin)
        db.flush()
        sa_role = db.query(Role).filter_by(name="super_admin").one()
        db.add(UserRole(user_id=admin.id, role_id=sa_role.id))
        db.commit()

    try:
        with TestClient(app) as c:
            yield c
    finally:
        cache_invalidate_prefix("")
        app.dependency_overrides.pop(get_db, None)
        db_mod.engine, db_mod.SessionLocal, main_mod.engine, main_mod.SessionLocal = orig
        iso_engine.dispose()
        if os.path.exists(tmp_db_path):
            try:
                os.remove(tmp_db_path)
            except OSError:
                pass


def _login(c: TestClient, identifier: str, password: str) -> str:
    r = c.post("/api/v1/auth/login", json={"identifier": identifier, "password": password})
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


def test_feature1_brand_management_and_live_customer_sync(enh_client: TestClient):
    tok = _login(enh_client, "enh.admin@example.com", "EnhAdmin@123")
    hdr = {"Authorization": f"Bearer {tok}"}

    # TC-BRAND-001: Create brand
    b1 = enh_client.post("/api/v1/brands", headers=hdr, json={"name": "Brand A", "description": "Original Brand A"})
    assert b1.status_code == 201, b1.text
    bid = b1.json()["id"]

    # Duplicate rejected
    dup = enh_client.post("/api/v1/brands", headers=hdr, json={"name": "brand a"})
    assert dup.status_code == 409

    # Connect product to Brand A
    cat_id = enh_client.get("/api/v1/categories").json()["categories"][0]["id"]
    p = enh_client.post(
        "/api/v1/products",
        headers=hdr,
        json={"category_id": cat_id, "brand_id": bid, "name": "Brand Sync Bangle", "sku": "BR-SYNC-01", "mrp": 600, "selling_price": 500},
    )
    assert p.status_code == 201
    slug = p.json()["slug"]
    assert enh_client.get(f"/api/v1/products/{slug}").json()["brand_name"] == "Brand A"

    # TC-BRAND-002 & TC-BRAND-003: Rename Brand A -> Brand B & upload durable logo
    upd = enh_client.patch(f"/api/v1/brands/{bid}", headers=hdr, json={"name": "Brand B", "description": "Renamed Brand B"})
    assert upd.status_code == 200 and upd.json()["name"] == "Brand B"

    png = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\x0f\x00\x00\x01\x01\x00\x05\x18\xd8N\x00\x00\x00\x00IEND\xaeB`\x82"
    logo_res = enh_client.post(f"/api/v1/brands/{bid}/logo", headers=hdr, files={"file": ("brand_b.png", io.BytesIO(png), "image/png")})
    assert logo_res.status_code == 200 and logo_res.json()["logo_url"].startswith("/media/public/brands/")

    # TC-BRAND-004: Customer product page & listing immediately reflect Brand B
    pdp = enh_client.get(f"/api/v1/products/{slug}").json()
    assert pdp["brand_name"] == "Brand B"
    assert pdp["brand_id"] == bid


def test_feature2_subcategory_create_edit_and_safe_remove(enh_client: TestClient):
    tok = _login(enh_client, "enh.admin@example.com", "EnhAdmin@123")
    hdr = {"Authorization": f"Bearer {tok}"}

    cats = enh_client.get("/api/v1/categories").json()["categories"]
    parent_id = cats[0]["id"]
    fallback_id = cats[1]["id"]

    # TC-SUB-001: Add subcategory
    sub = enh_client.post("/api/v1/categories", headers=hdr, json={"name": "Face Care QA", "parent_id": parent_id})
    assert sub.status_code == 201
    sub_id = sub.json()["id"]

    # TC-SUB-002: Edit subcategory
    ed = enh_client.patch(f"/api/v1/categories/{sub_id}", headers=hdr, json={"name": "Face Care Premium"})
    assert ed.status_code == 200 and ed.json()["name"] == "Face Care Premium"

    # TC-SUB-003: Remove unused subcategory
    sub_unused = enh_client.post("/api/v1/categories", headers=hdr, json={"name": "Temp Unused Sub", "parent_id": parent_id}).json()["id"]
    rem_ok = enh_client.delete(f"/api/v1/categories/{sub_unused}", headers=hdr)
    assert rem_ok.status_code == 200 and rem_ok.json()["deleted"] is True

    # TC-SUB-004: Attempt removal of subcategory containing products -> 409, then safe reassign -> 200
    p = enh_client.post(
        "/api/v1/products",
        headers=hdr,
        json={"category_id": sub_id, "name": "Face Cream", "sku": "FC-001", "mrp": 250, "selling_price": 200},
    )
    assert p.status_code == 201
    blocked = enh_client.delete(f"/api/v1/categories/{sub_id}", headers=hdr)
    assert blocked.status_code == 409

    reassigned = enh_client.delete(f"/api/v1/categories/{sub_id}?reassign_to_category_id={fallback_id}", headers=hdr)
    assert reassigned.status_code == 200 and reassigned.json()["archived"] is True


def test_feature3_500_min_home_delivery_and_features4_to_7_bengaluru_zones(enh_client: TestClient):
    tok = _login(enh_client, "enh.admin@example.com", "EnhAdmin@123")
    admin_hdr = {"Authorization": f"Bearer {tok}"}

    # Verify 5 Bengaluru zones & 110 verified localities
    zones = enh_client.get("/api/v1/delivery/bengaluru/zones").json()["zones"]
    assert len(zones) == 5
    zone_names = {z["zone_name"] for z in zones}
    assert zone_names == {"Central Bengaluru", "East Bengaluru", "West Bengaluru", "North Bengaluru", "South Bengaluru"}

    locs_resp = enh_client.get("/api/v1/delivery/bengaluru/localities").json()
    assert locs_resp["total"] == 110
    assert len({l["locality_code"] for l in locs_resp["localities"]}) == 110

    # Find Yaranadahalli (South Bengaluru, 560105)
    yr_list = enh_client.get("/api/v1/delivery/bengaluru/localities?q=Yaranadahalli").json()["localities"]
    assert len(yr_list) == 1
    yr = yr_list[0]
    assert yr["pincode"] == "560105"
    other_zone = next(z for z in zones if z["id"] != yr["zone_id"])

    # Validation rejects mismatched zone or mismatched PIN
    assert enh_client.post("/api/v1/delivery/bengaluru/validate", json={"zone_id": yr["zone_id"], "locality_id": yr["id"], "pincode": "560105"}).status_code == 200
    assert enh_client.post("/api/v1/delivery/bengaluru/validate", json={"zone_id": other_zone["id"], "locality_id": yr["id"], "pincode": "560105"}).status_code == 400
    assert enh_client.post("/api/v1/delivery/bengaluru/validate", json={"zone_id": yr["zone_id"], "locality_id": yr["id"], "pincode": "560001"}).status_code == 400

    # Register customer & create Bengaluru address
    enh_client.post("/api/v1/auth/register", json={"full_name": "BLR Buyer", "email": "blr.buyer@example.com", "mobile": "9876555555", "password": "BuyerPass@123"})
    cust_hdr = {"Authorization": f"Bearer {_login(enh_client, 'blr.buyer@example.com', 'BuyerPass@123')}"}

    addr_bad = enh_client.post(
        "/api/v1/customers/addresses",
        headers=cust_hdr,
        json={"recipient_name": "BLR Buyer", "phone": "9876555555", "line1": "#108 Main Rd", "city": "Bengaluru", "state": "Karnataka", "pin_code": "560001", "zone_id": yr["zone_id"], "locality_id": yr["id"]},
    )
    assert addr_bad.status_code == 400

    addr_ok = enh_client.post(
        "/api/v1/customers/addresses",
        headers=cust_hdr,
        json={
            "recipient_name": "BLR Buyer", "phone": "9876555555", "line1": "#108 Pillappa Building",
            "house_number": "#108", "building_name": "Pillappa Building", "street_name": "Temple Rd",
            "city": "Bengaluru", "state": "Karnataka", "pin_code": "560105",
            "zone_id": yr["zone_id"], "locality_id": yr["id"], "is_default": True,
        },
    )
    assert addr_ok.status_code == 201
    addr_id = addr_ok.json()["id"]

    # Create ₹499 and ₹1 products for exact boundary tests (₹499 blocked, ₹500 allowed FREE)
    cat_id = enh_client.get("/api/v1/categories").json()["categories"][0]["id"]
    p499 = enh_client.post("/api/v1/products", headers=admin_hdr, json={
        "category_id": cat_id, "name": "Item 499", "sku": "DEL-499", "mrp": 550, "selling_price": 499,
        "variants": [{"sku": "DEL-499-V1", "title": "Std", "mrp": 550, "selling_price": 499, "initial_stock": 20}],
    }).json()["id"]
    p1 = enh_client.post("/api/v1/products", headers=admin_hdr, json={
        "category_id": cat_id, "name": "Item 1", "sku": "DEL-001", "mrp": 5, "selling_price": 1,
        "variants": [{"sku": "DEL-001-V1", "title": "Std", "mrp": 5, "selling_price": 1, "initial_stock": 20}],
    }).json()["id"]

    # TC-DELIVERY-003: ₹499 Home Delivery REJECTED
    enh_client.post("/api/v1/cart/items", headers=cust_hdr, json={"product_id": p499, "quantity": 1})
    cart499 = enh_client.get("/api/v1/cart", headers=cust_hdr).json()
    assert cart499["delivery_policy"]["home_delivery_eligible"] is False
    assert cart499["delivery_policy"]["remaining_amount"] == 1.0

    hd_499 = enh_client.post(
        "/api/v1/checkout",
        headers=cust_hdr,
        json={
            "idempotency_key": f"hd499-{secrets.token_hex(4)}",
            "fulfilment_type": "home_delivery",
            "payment_method": "cod",
            "shipping_address": {"recipient_name": "BLR Buyer", "phone": "9876555555", "line1": "#108", "city": "Bengaluru", "state": "Karnataka", "pin_code": "560105", "zone_id": yr["zone_id"], "locality_id": yr["id"]},
        },
    )
    assert hd_499.status_code == 400

    # TC-DELIVERY-007: Store Pickup STILL ALLOWED at ₹499
    sp_499 = enh_client.post(
        "/api/v1/checkout",
        headers=cust_hdr,
        json={"idempotency_key": f"sp499-{secrets.token_hex(4)}", "fulfilment_type": "store_pickup", "payment_method": "cod"},
    )
    assert sp_499.status_code == 201

    # TC-DELIVERY-004 & 006: Exactly ₹500 -> Home Delivery ALLOWED with ₹0 FREE delivery!
    enh_client.post("/api/v1/cart/items", headers=cust_hdr, json={"product_id": p499, "quantity": 1})
    enh_client.post("/api/v1/cart/items", headers=cust_hdr, json={"product_id": p1, "quantity": 1})
    cart500 = enh_client.get("/api/v1/cart", headers=cust_hdr).json()
    assert cart500["delivery_policy"]["home_delivery_eligible"] is True
    assert cart500["delivery_charge"] == 0.0

    hd_500 = enh_client.post(
        "/api/v1/checkout",
        headers=cust_hdr,
        json={
            "idempotency_key": f"hd500-{secrets.token_hex(4)}",
            "fulfilment_type": "home_delivery",
            "payment_method": "cod",
            "shipping_address": {"recipient_name": "BLR Buyer", "phone": "9876555555", "line1": "#108 Pillappa Building", "city": "Bengaluru", "state": "Karnataka", "pin_code": "560105", "zone_id": yr["zone_id"], "locality_id": yr["id"]},
        },
    )
    assert hd_500.status_code == 201, hd_500.text
    ord_id = hd_500.json()["order_id"]

    # Editing saved address later MUST NOT change existing order's immutable address snapshot
    enh_client.patch(f"/api/v1/customers/addresses/{addr_id}", headers=cust_hdr, json={"line1": "Changed Later Address"})
    ord_det = enh_client.get(f"/api/v1/orders/{ord_id}", headers=cust_hdr).json()
    assert ord_det["delivery_charge"] == 0.0
    assert ord_det["shipping_address"]["locality_name"] == "Yaranadahalli"
    assert ord_det["shipping_address"]["line1"] == "#108 Pillappa Building"

    # Admin CSV Export of 110 localities
    csv_res = enh_client.get("/api/v1/delivery/admin/localities/export-csv", headers=admin_hdr)
    assert csv_res.status_code == 200 and "Yaranadahalli" in csv_res.text
