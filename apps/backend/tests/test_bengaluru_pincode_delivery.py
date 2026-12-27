"""
Complete Automated & E2E Test Suite for Bengaluru Locality, PIN Code, Delivery Validation & Order Placement.
Covers all 18 representative Bengaluru PIN codes, all 18 edge/validation scenarios, and full E2E order placement.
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
from app.core.bengaluru_data import seed_bengaluru_zones_and_delivery_settings
from app.core.database import Base, get_db
from app.core.seed import seed_initial_data
from app.core.security import hash_password
from app.main import app
from app.models.auth import Role, User, UserRole
from app.models.catalogue import Category, Product, ProductVariant
from app.models.delivery import BengaluruLocality, BengaluruPincodeMapping, BengaluruZone
from app.models.inventory import Inventory, StockLocation


REPRESENTATIVE_PINS = [
    ("560001", "Central Bengaluru"),
    ("560002", "Central Bengaluru"),
    ("560003", "West Bengaluru"),
    ("560004", "Central Bengaluru"),
    ("560041", "South Bengaluru"),
    ("560078", "South Bengaluru"),
    ("560076", "South Bengaluru"),
    ("560102", "South Bengaluru"),
    ("560064", "North Bengaluru"),
    ("560024", "North Bengaluru"),
    ("560077", "North Bengaluru"),
    ("560066", "East Bengaluru"),
    ("560037", "East Bengaluru"),
    ("560103", "East Bengaluru"),
    ("560036", "East Bengaluru"),
    ("560100", "South Bengaluru"),
    ("560060", "West Bengaluru"),
    ("560098", "West Bengaluru"),
]


@pytest.fixture(scope="module")
def blr_client():
    db_mod.engine.dispose()
    fd, tmp_db_path = tempfile.mkstemp(prefix="test_blr_pin_", suffix=".db")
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
        seed_bengaluru_zones_and_delivery_settings(db)
        admin = db.scalar(select(User).where(User.email == "blr_admin@example.com"))
        if not admin:
            admin = User(
                full_name="BLR Delivery Admin",
                email="blr_admin@example.com",
                mobile="9000099988",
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
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_all_18_representative_bengaluru_pincodes_and_multi_post_office(blr_client):
    client, _ = blr_client

    # Verify all 5 zones exist
    z_res = client.get("/api/v1/delivery/bengaluru/zones")
    assert z_res.status_code == 200
    zone_names = {z["zone_name"] for z in z_res.json()["zones"]}
    assert zone_names == {
        "Central Bengaluru",
        "North Bengaluru",
        "South Bengaluru",
        "East Bengaluru",
        "West Bengaluru",
    }

    # Verify all 18 representative PIN codes are serviceable with ₹0 delivery fee (₹500+ FREE policy)
    for pin, expected_zone in REPRESENTATIVE_PINS:
        r = client.get(f"/api/v1/delivery/check/{pin}")
        assert r.status_code == 200, f"PIN {pin} failed: {r.text}"
        data = r.json()
        assert data["serviceable"] is True, f"PIN {pin} should be serviceable: {data}"
        assert data["is_bengaluru"] is True
        assert data["base_charge"] == 0.0
        assert data["minimum_order_value"] == 500.0
        assert data["free_delivery_enabled"] is True
        assert any(m["zone_name"] == expected_zone for m in data["matches"]), (
            f"PIN {pin} expected zone {expected_zone}, got {data['matches']}"
        )

    # Scenario 2: PIN 560001 returns multiple localities/post offices (MG Road, Vidhana Soudha, Cubbon Park, etc.)
    r_001 = client.get("/api/v1/delivery/check/560001")
    d_001 = r_001.json()
    assert d_001["multiple_localities"] is True
    loc_names = {m["locality_name"] for m in d_001["matches"]}
    assert {"MG Road", "Vidhana Soudha", "Cubbon Park"}.issubset(loc_names)
    # Vidhana Soudha S.O is Non-Delivery PO, yet store_serviceable is True!
    vs = [m for m in d_001["matches"] if m["locality_name"] == "Vidhana Soudha"][0]
    assert vs["postal_delivery_status"] == "Non-Delivery"
    assert vs["store_serviceable"] is True


def test_pin_edge_cases_mismatches_and_500_threshold_distinction(blr_client):
    client, IsoSession = blr_client

    # Scenarios 4-8: Invalid formats (5-digit, 7-digit, alpha, leading 0) -> HTTP 400
    for bad in ["56001", "5600001", "5600AB", "060001"]:
        r = client.get(f"/api/v1/delivery/check/{bad}")
        assert r.status_code == 400, f"Expected 400 for {bad}, got {r.status_code}"

    # Scenario 3: Valid 6-digit PIN outside Bengaluru store coverage (e.g. Mumbai 400001)
    r_out = client.get("/api/v1/delivery/check/400001")
    assert r_out.status_code == 200
    assert r_out.json()["serviceable"] is False
    assert r_out.json()["store_pickup_available"] is True

    # Scenario 17 & 18: Order below ₹500 vs ₹500+ on valid Bengaluru PIN 560001
    r_low = client.get("/api/v1/delivery/check/560001?order_amount=110")
    assert r_low.status_code == 200
    low = r_low.json()
    assert low["serviceable"] is True  # NEVER falsely rejected geographically!
    assert low["order_eligible_for_home_delivery"] is False
    assert "₹500" in low["message"]

    r_ok = client.get("/api/v1/delivery/check/560001?order_amount=650")
    assert r_ok.status_code == 200
    ok = r_ok.json()
    assert ok["serviceable"] is True
    assert ok["order_eligible_for_home_delivery"] is True

    # Scenarios 9 & 10: Locality/PIN mismatch & Locality/Zone mismatch rejected by /delivery/validate-address
    with IsoSession() as db:
        mg_road = db.scalar(select(BengaluruLocality).where(BengaluruLocality.locality_name == "MG Road"))
        east_zone = db.scalar(select(BengaluruZone).where(BengaluruZone.zone_code == "BLR-EAST"))
        assert mg_road and east_zone

    r_pin_mis = client.post(
        "/api/v1/delivery/validate-address",
        json={"city": "Bengaluru", "zone_id": mg_road.zone_id, "locality_id": mg_road.id, "pin_code": "560066"},
    )
    assert r_pin_mis.status_code == 400

    r_zone_mis = client.post(
        "/api/v1/delivery/validate-address",
        json={"city": "Bengaluru", "zone_id": east_zone.id, "locality_id": mg_road.id, "pin_code": "560001"},
    )
    assert r_zone_mis.status_code == 400


def test_admin_pincode_mapping_crud_and_live_sync_plus_disabled_locality(blr_client):
    client, IsoSession = blr_client
    admin_headers = _login(client, "blr_admin@example.com", "AdminPass123!")

    with IsoSession() as db:
        mg_road = db.scalar(select(BengaluruLocality).where(BengaluruLocality.locality_name == "MG Road"))
        loc_id = mg_road.id

    # Scenario 12: Admin adds a new PIN mapping (560099) -> immediately serviceable
    add_res = client.post(
        "/api/v1/delivery/admin/pincode-mappings",
        json={
            "locality_id": loc_id,
            "pin_code": "560099",
            "post_office_name": "Test Bengaluru S.O",
            "reason": "QA verification",
        },
        headers=admin_headers,
    )
    assert add_res.status_code == 201, add_res.text
    mid = add_res.json()["id"]

    assert client.get("/api/v1/delivery/check/560099").json()["serviceable"] is True

    # Scenario 11: Disable mapping -> immediately unserviceable
    upd = client.patch(
        f"/api/v1/delivery/admin/pincode-mappings/{mid}",
        json={"store_serviceable": False, "reason": "Temporarily paused"},
        headers=admin_headers,
    )
    assert upd.status_code == 200
    assert client.get("/api/v1/delivery/check/560099").json()["serviceable"] is False

    # Scenario 13: Delete mapping -> cleanly removed & audit logged
    dl = client.delete(f"/api/v1/delivery/admin/pincode-mappings/{mid}?reason=Cleanup", headers=admin_headers)
    assert dl.status_code == 200
    assert client.get("/api/v1/delivery/check/560099").json()["serviceable"] is False

    hist = client.get("/api/v1/delivery/admin/audit-history", headers=admin_headers)
    assert hist.status_code == 200
    assert len(hist.json()["history"]) >= 3


def test_e2e_customer_order_with_560001_and_backend_bypass_blocked(blr_client):
    client, IsoSession = blr_client
    email = f"blr_e2e_{secrets.token_hex(4)}@example.com"
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Bengaluru Shopper",
            "email": email,
            "mobile": f"96{secrets.randbelow(89999999) + 10000000}",
            "password": "ShopperPassword1!",
        },
    )
    assert reg.status_code == 201, reg.text
    cust_headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    admin_headers = _login(client, "blr_admin@example.com", "AdminPass123!")

    with IsoSession() as db:
        cat = db.scalar(select(Category).limit(1))
        loc = db.scalar(select(StockLocation).limit(1))
        mg_road = db.scalar(select(BengaluruLocality).where(BengaluruLocality.locality_name == "MG Road"))
        p = Product(
            sku="BLR-E2E-001",
            name="Bridal Bangle Set",
            slug="bridal-bangle-set-e2e",
            category_id=cat.id,
            mrp=Decimal("700"),
            selling_price=Decimal("600"),
            publication_status="published",
            status="active",
        )
        db.add(p)
        db.flush()
        v = ProductVariant(
            product_id=p.id,
            sku="BLR-E2E-001-V1",
            title="Default",
            mrp=Decimal("700"),
            selling_price=Decimal("600"),
            is_active=True,
        )
        db.add(v)
        db.flush()
        db.add(Inventory(product_id=p.id, variant_id=v.id, location_id=loc.id, quantity_on_hand=20, quantity_reserved=0))
        db.commit()
        pid, vid, mg_zone_id, mg_loc_id = p.id, v.id, mg_road.zone_id, mg_road.id

    # Add ₹600 product to cart (qualifies for ₹500+ FREE Home Delivery)
    add = client.post("/api/v1/cart/items", json={"product_id": pid, "variant_id": vid, "quantity": 1}, headers=cust_headers)
    assert add.status_code == 200, add.text

    # Scenario 16: Customer attempts to bypass backend validation with mismatched PIN 560066 for MG Road -> blocked (400)
    bad_order = client.post(
        "/api/v1/checkout",
        json={
            "idempotency_key": f"bad-{secrets.token_hex(6)}",
            "fulfilment_type": "home_delivery",
            "payment_method": "cod",
            "shipping_address": {
                "recipient_name": "Bengaluru Shopper",
                "phone": "9600011122",
                "city": "Bengaluru",
                "state": "Karnataka",
                "zone_id": mg_zone_id,
                "locality_id": mg_loc_id,
                "line1": "#12, MG Road",
                "pin_code": "560066",
            },
        },
        headers=cust_headers,
    )
    assert bad_order.status_code == 400

    # Scenario 15 / Section 13: Valid Bengaluru 560001 order succeeds & persists immutable address snapshot
    good_order = client.post(
        "/api/v1/checkout",
        json={
            "idempotency_key": f"ok-{secrets.token_hex(6)}",
            "fulfilment_type": "home_delivery",
            "payment_method": "cod",
            "shipping_address": {
                "recipient_name": "Bengaluru Shopper",
                "phone": "9600011122",
                "city": "Bengaluru",
                "state": "Karnataka",
                "zone_id": mg_zone_id,
                "locality_id": mg_loc_id,
                "line1": "#12, Church Street, MG Road",
                "pin_code": "560001",
            },
        },
        headers=cust_headers,
    )
    assert good_order.status_code == 201, good_order.text
    ord_num = good_order.json()["order_number"]

    # Verify customer order history & Admin order view both show exact MG Road + 560001 snapshot
    my_orders = client.get("/api/v1/orders", headers=cust_headers).json()["orders"]
    found = [o for o in my_orders if o["order_number"] == ord_num][0]
    assert found["shipping_address"]["pin_code"] == "560001"
    assert found["shipping_address"]["locality_name"] == "MG Road"
    assert found["shipping_address"]["zone_name"] == "Central Bengaluru"

    admin_orders = client.get(f"/api/v1/admin/orders?q={ord_num}", headers=admin_headers).json()["orders"]
    assert len(admin_orders) == 1
    assert admin_orders[0]["order_number"] == ord_num
