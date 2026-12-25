"""
Automated Regression Tests for Independent QA Audit Remediation (BUG-017 through BUG-025, MF-01 through MF-03).
Uses a fully isolated temporary SQLite database; never mutates dev_ecommerce.db or production PostgreSQL.
"""
import concurrent.futures
import io
import os
import secrets
import tempfile
from pathlib import Path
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
def rem_client():
    db_mod.engine.dispose()
    fd, tmp_db_path = tempfile.mkstemp(prefix="test_remediation_", suffix=".db")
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
            full_name="Rem Super Admin",
            email="rem.admin@example.com",
            mobile="9876511111",
            password_hash=hash_password("RemAdmin@123"),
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


def test_bug017_durable_db_media_survives_disk_wipe_and_reorder(rem_client: TestClient):
    tok = _login(rem_client, "rem.admin@example.com", "RemAdmin@123")
    hdr = {"Authorization": f"Bearer {tok}"}
    cat_id = rem_client.get("/api/v1/categories").json()["categories"][0]["id"]

    p = rem_client.post(
        "/api/v1/products",
        headers=hdr,
        json={"category_id": cat_id, "name": "Durable Photo Bangle", "sku": "DUR-IMG-01", "mrp": 400, "selling_price": 350},
    )
    assert p.status_code == 201, p.text
    pid = p.json()["id"]

    png_bytes = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\x0f\x00\x00\x01\x01\x00\x05\x18\xd8N\x00\x00\x00\x00IEND\xaeB`\x82"
    up1 = rem_client.post(
        f"/api/v1/catalogue-manager/products/{pid}/images/upload?is_primary=true",
        headers=hdr,
        files={"file": ("img1.png", io.BytesIO(png_bytes), "image/png")},
    )
    up2 = rem_client.post(
        f"/api/v1/catalogue-manager/products/{pid}/images/upload?is_primary=false",
        headers=hdr,
        files={"file": ("img2.png", io.BytesIO(png_bytes), "image/png")},
    )
    assert up1.status_code == 201 and up2.status_code == 201
    url1 = up1.json()["image_url"]
    img1_id, img2_id = up1.json()["id"], up2.json()["id"]

    # Simulate Render ephemeral disk wipe: remove local file if present
    from app.core.config import get_settings
    local_candidate = Path(get_settings().LOCAL_STORAGE_PATH).resolve() / url1.replace("/media/", "")
    if local_candidate.exists():
        local_candidate.unlink()

    # Must STILL serve 200 OK from durable PostgreSQL/SQLite stored_media with CORP cross-origin
    res = rem_client.get(url1)
    assert res.status_code == 200
    assert res.content == png_bytes
    assert res.headers.get("cross-origin-resource-policy") == "cross-origin"
    assert "immutable" in (res.headers.get("cache-control") or "")

    # Reorder images (MF-02): put img2 first
    reord = rem_client.patch(
        f"/api/v1/catalogue-manager/products/{pid}/images/reorder",
        headers=hdr,
        json={"image_ids": [img2_id, img1_id]},
    )
    assert reord.status_code == 200
    assert reord.json()["order"] == [img2_id, img1_id]


def test_bug018_concurrent_overselling_prevented_and_bug020_customer_invoice(rem_client: TestClient):
    admin_tok = _login(rem_client, "rem.admin@example.com", "RemAdmin@123")
    admin_hdr = {"Authorization": f"Bearer {admin_tok}"}
    cat_id = rem_client.get("/api/v1/categories").json()["categories"][0]["id"]

    # Create product with exact initial stock = 3
    p = rem_client.post(
        "/api/v1/products",
        headers=admin_hdr,
        json={
            "category_id": cat_id,
            "name": "Limited Stock Necklace",
            "sku": "LIM-STK-03",
            "mrp": 600,
            "selling_price": 500,
            "variants": [{"sku": "LIM-STK-03-STD", "title": "Standard", "mrp": 600, "selling_price": 500, "initial_stock": 3}],
        },
    )
    assert p.status_code == 201
    pid = p.json()["id"]
    slug = p.json()["slug"]
    vid = rem_client.get(f"/api/v1/products/{slug}").json()["variants"][0]["id"]

    # Register Customer A and Customer B
    rem_client.post("/api/v1/auth/register", json={"full_name": "Cust A", "email": "rem.a@example.com", "mobile": "9876522221", "password": "UserPass@123"})
    rem_client.post("/api/v1/auth/register", json={"full_name": "Cust B", "email": "rem.b@example.com", "mobile": "9876522222", "password": "UserPass@123"})
    hdr_a = {"Authorization": f"Bearer {_login(rem_client, 'rem.a@example.com', 'UserPass@123')}"}
    hdr_b = {"Authorization": f"Bearer {_login(rem_client, 'rem.b@example.com', 'UserPass@123')}"}

    # Attempting to add 10 units when only 3 in stock must be rejected (409)
    over_cart = rem_client.post("/api/v1/cart/items", headers=hdr_a, json={"product_id": pid, "variant_id": vid, "quantity": 10})
    assert over_cart.status_code == 409

    # Both Customer A and Customer B add 2 units each (2 + 2 = 4 > 3)
    assert rem_client.post("/api/v1/cart/items", headers=hdr_a, json={"product_id": pid, "variant_id": vid, "quantity": 2}).status_code == 200
    assert rem_client.post("/api/v1/cart/items", headers=hdr_b, json={"product_id": pid, "variant_id": vid, "quantity": 2}).status_code == 200

    # Concurrent checkout: at most 1 of the two 2-unit orders can succeed (total <= 3)
    def do_checkout(hdr, key):
        return rem_client.post(
            "/api/v1/checkout",
            headers=hdr,
            json={"idempotency_key": key, "fulfilment_type": "store_pickup", "payment_method": "cod"},
        )

    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
        f_a = ex.submit(do_checkout, hdr_a, f"conc-a-{secrets.token_hex(4)}")
        f_b = ex.submit(do_checkout, hdr_b, f"conc-b-{secrets.token_hex(4)}")
        r_a, r_b = f_a.result(), f_b.result()

    statuses = sorted([r_a.status_code, r_b.status_code])
    assert statuses == [201, 409], f"Expected one 201 and one 409, got {statuses}"

    # Remaining stock must be exactly 1 (3 - 2)
    rem_stock = rem_client.get(f"/api/v1/products/{slug}").json()["available_stock"]
    assert rem_stock == 1

    # BUG-020: Winning customer downloads their own invoice PDF; losing customer blocked (403); unauth blocked (401)
    winner_res, winner_hdr, loser_hdr = (r_a, hdr_a, hdr_b) if r_a.status_code == 201 else (r_b, hdr_b, hdr_a)
    order_id = winner_res.json()["order_id"]

    pdf_ok = rem_client.get(f"/api/v1/orders/{order_id}/invoice/pdf", headers=winner_hdr)
    assert pdf_ok.status_code == 200
    assert pdf_ok.headers["content-type"].startswith("application/pdf")
    assert pdf_ok.content.startswith(b"%PDF")

    assert rem_client.get(f"/api/v1/orders/{order_id}/invoice/pdf", headers=loser_hdr).status_code == 403
    assert rem_client.get(f"/api/v1/orders/{order_id}/invoice/pdf").status_code == 401


def test_bug021_bug023_bug024_bug025_and_ready_health(rem_client: TestClient):
    admin_tok = _login(rem_client, "rem.admin@example.com", "RemAdmin@123")
    admin_hdr = {"Authorization": f"Bearer {admin_tok}"}
    cat_id = rem_client.get("/api/v1/categories").json()["categories"][0]["id"]

    # BUG-023: ₹0 manual product rejected
    z = rem_client.post(
        "/api/v1/products",
        headers=admin_hdr,
        json={"category_id": cat_id, "name": "Zero Item", "sku": "ZERO-001", "mrp": 100, "selling_price": 0},
    )
    assert z.status_code == 400

    # BUG-024: <script> stripped from product name
    xss = rem_client.post(
        "/api/v1/products",
        headers=admin_hdr,
        json={"category_id": cat_id, "name": "<script>alert(1)</script> Clean Gold Ring", "sku": "XSS-CLEAN-01", "mrp": 300, "selling_price": 250},
    )
    assert xss.status_code == 201
    slug = xss.json()["slug"]
    pid = xss.json()["id"]
    pdp = rem_client.get(f"/api/v1/products/{slug}")
    assert pdp.status_code == 200
    assert "<script>" not in pdp.json()["name"]
    assert pdp.json()["name"] == "Clean Gold Ring"

    # BUG-021: Archiving hides product from BOTH listing AND direct slug URL for public users
    arch = rem_client.patch(f"/api/v1/products/{pid}", headers=admin_hdr, json={"status": "archived", "publication_status": "unpublished"})
    assert arch.status_code == 200
    assert rem_client.get(f"/api/v1/products/{slug}").status_code == 404
    assert rem_client.get(f"/api/v1/products/{slug}", headers=admin_hdr).status_code == 200

    # Deep readiness endpoint
    ready = rem_client.get("/health/ready")
    assert ready.status_code == 200
    assert ready.json()["status"] == "ready"
    assert ready.json()["database"] == "connected"
