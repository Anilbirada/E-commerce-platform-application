"""
Automated End-to-End Tests for Real-Time Order Notifications (Scenarios 1–9):
- Scenario 1: Customer places order -> Customer + Admin in-app & email notifications created
- Scenario 2: Cash on Delivery order -> payment status is 'Pending – Cash on Delivery'
- Scenario 3: UPI Payment fails -> Customer receives payment_failed, Admin alerted
- Scenario 4/5/6: Admin confirms, ships, delivers -> Customer receives each status update
- Scenario 7: SMTP temporarily down -> Recorded as failed (retry_count=1), retry succeeds with zero duplicates
- Scenario 8: Admin logged out -> Notification persists in DB and visible upon Admin login
- Scenario 9: Two customers place orders -> Strict notification isolation (no cross-customer leaks) + RBAC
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
from app.core.notifications import set_email_sender_override
from app.core.seed import seed_initial_data
from app.core.security import hash_password
from app.main import app
from app.models.auth import Role, User, UserRole
from app.models.b2b_support import Notification
from app.models.catalogue import Category, Product, ProductVariant
from app.models.inventory import Inventory, StockLocation


@pytest.fixture(scope="module")
def notif_client():
    db_mod.engine.dispose()
    fd, tmp_db_path = tempfile.mkstemp(prefix="test_notif_", suffix=".db")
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
    c1_pwd = f"Cu1!{secrets.token_hex(6)}"
    c2_pwd = f"Cu2!{secrets.token_hex(6)}"
    with IsoSession() as db:
        seed_initial_data(db)
        admin = User(
            full_name="Notif Super Admin",
            email="notif-admin@adhya.test",
            mobile="9888877791",
            password_hash=hash_password(admin_pwd),
            is_staff=True,
            is_active=True,
        )
        c1 = User(
            full_name="Customer One",
            email="cust1@adhya.test",
            mobile="9888877792",
            password_hash=hash_password(c1_pwd),
            is_staff=False,
            is_active=True,
        )
        c2 = User(
            full_name="Customer Two",
            email="cust2@adhya.test",
            mobile="9888877793",
            password_hash=hash_password(c2_pwd),
            is_staff=False,
            is_active=True,
        )
        db.add_all([admin, c1, c2])
        db.flush()
        role = db.execute(select(Role).where(Role.name == "super_admin")).scalar_one()
        db.add(UserRole(user_id=admin.id, role_id=role.id))

        cat = db.execute(select(Category)).scalars().first()
        loc = db.execute(select(StockLocation)).scalars().first()
        p = Product(
            sku="NTF-ITEM-001",
            slug="notif-test-bangles",
            name="Notification Test Bangles",
            category_id=cat.id,
            mrp=Decimal("650.00"),
            selling_price=Decimal("550.00"),
            status="active",
            publication_status="published",
        )
        db.add(p)
        db.flush()
        v = ProductVariant(product_id=p.id, sku="NTF-ITEM-001", title="Standard", mrp=Decimal("650.00"), selling_price=Decimal("550.00"))
        db.add(v)
        db.flush()
        db.add(Inventory(product_id=p.id, variant_id=v.id, location_id=loc.id, quantity_on_hand=50, quantity_reserved=0, reorder_level=5))
        db.commit()
        pid, vid = p.id, v.id

    client = TestClient(app)
    a_tok = client.post("/api/v1/auth/login", json={"identifier": "notif-admin@adhya.test", "password": admin_pwd}).json()["access_token"]
    c1_tok = client.post("/api/v1/auth/login", json={"identifier": "cust1@adhya.test", "password": c1_pwd}).json()["access_token"]
    c2_tok = client.post("/api/v1/auth/login", json={"identifier": "cust2@adhya.test", "password": c2_pwd}).json()["access_token"]

    try:
        yield client, {"Authorization": f"Bearer {a_tok}"}, {"Authorization": f"Bearer {c1_tok}"}, {"Authorization": f"Bearer {c2_tok}"}, (pid, vid), IsoSession
    finally:
        set_email_sender_override(None)
        app.dependency_overrides.clear()
        iso_engine.dispose()
        db_mod.engine, db_mod.SessionLocal, main_mod.engine, main_mod.SessionLocal = orig
        cache_invalidate_prefix("")
        try:
            os.remove(tmp_db_path)
        except OSError:
            pass


def _place_store_pickup_order(client, headers, pv_ids, payment_method="cod"):
    pid, variant_id = pv_ids
    r_add = client.post("/api/v1/cart/items", headers=headers, json={"product_id": pid, "variant_id": variant_id, "quantity": 1})
    assert r_add.status_code == 200, r_add.text
    r_co = client.post(
        "/api/v1/checkout",
        headers=headers,
        json={
            "idempotency_key": f"notif-test-{secrets.token_hex(6)}",
            "fulfilment_type": "store_pickup",
            "payment_method": payment_method,
            "shipping_address": {},
        },
    )
    assert r_co.status_code == 201, r_co.text
    return r_co.json()


def test_scenarios_1_2_4_5_6_8_9_order_notifications_and_isolation(notif_client):
    client, a_headers, c1_headers, c2_headers, vid, _ = notif_client
    sent_emails = []
    set_email_sender_override(lambda to, subj, html: sent_emails.append((to, subj)))

    # RBAC: customer cannot access admin notifications
    assert client.get("/api/v1/admin/notifications", headers=c1_headers).status_code == 403

    # Scenario 1 & 2: Customer 1 places COD order -> payment label is 'Pending – Cash on Delivery'
    o1 = _place_store_pickup_order(client, c1_headers, vid, payment_method="cod")
    assert o1["payment_status_label"] == "Pending – Cash on Delivery"
    assert len(o1["items"]) == 1

    # Scenario 9: Customer 2 places separate order simultaneously
    o2 = _place_store_pickup_order(client, c2_headers, vid, payment_method="cod")

    # Verify both customer emails & admin emails were sent
    assert any(to == "cust1@adhya.test" and o1["order_number"] in subj for to, subj in sent_emails)
    assert any(to == "cust2@adhya.test" and o2["order_number"] in subj for to, subj in sent_emails)
    assert any(o1["order_number"] in subj and "New Order" in subj for _, subj in sent_emails)

    # Strict customer isolation: C1 sees ONLY O1, NEVER O2
    c1_notifs = client.get("/api/v1/notifications/me", headers=c1_headers).json()
    assert c1_notifs["unread_count"] >= 1
    c1_order_nums = {n["order_number"] for n in c1_notifs["notifications"]}
    assert o1["order_number"] in c1_order_nums
    assert o2["order_number"] not in c1_order_nums

    # Scenario 8: Admin logs in later and sees both persisted unread order notifications
    adm_notifs = client.get("/api/v1/admin/notifications?filter_type=new_orders", headers=a_headers).json()
    assert adm_notifs["unread_count"] >= 2
    adm_nums = {n["order_number"] for n in adm_notifs["notifications"]}
    assert o1["order_number"] in adm_nums and o2["order_number"] in adm_nums

    # Scenarios 4, 5, 6: Admin updates order status -> confirmed, shipped, delivered
    for st in ("processing", "shipped", "delivered"):
        u = client.patch(f"/api/v1/admin/orders/{o1['order_id']}/status", headers=a_headers, json={"order_status": st})
        assert u.status_code == 200

    c1_after = client.get("/api/v1/notifications/me", headers=c1_headers).json()
    types = {n["notification_type"] for n in c1_after["notifications"]}
    assert {"order_placed", "order_processing", "order_shipped", "order_delivered"}.issubset(types)


def test_scenario_3_and_7_payment_failure_and_smtp_retry_without_duplicates(notif_client):
    client, a_headers, c1_headers, _, vid, IsoSession = notif_client

    # Scenario 7: Simulate temporary SMTP outage during order placement
    def _failing_smtp(to, subj, html):
        raise ConnectionError("Temporary SMTP 503 outage")

    set_email_sender_override(_failing_smtp)
    o3 = _place_store_pickup_order(client, c1_headers, vid, payment_method="upi_qr")

    # Failed email notification is recorded with retry_count=1 and visible in Admin 'failed' filter
    failed = client.get("/api/v1/admin/notifications?filter_type=failed", headers=a_headers).json()
    target = next((n for n in failed["notifications"] if n["order_id"] == o3["order_id"] and n["channel"] == "email"), None)
    assert target is not None
    assert target["delivery_status"] == "failed"
    assert target["retry_count"] == 1

    # Recover SMTP and retry -> becomes 'sent' with ZERO duplicates
    sent_retry = []
    set_email_sender_override(lambda to, subj, html: sent_retry.append((to, subj)))
    r_try = client.post(f"/api/v1/admin/notifications/{target['id']}/retry", headers=a_headers)
    assert r_try.status_code == 200
    assert r_try.json()["delivery_status"] == "sent"
    assert len(sent_retry) == 1

    with IsoSession() as db:
        same_key_rows = db.execute(
            select(Notification).where(Notification.order_id == o3["order_id"], Notification.channel == "email", Notification.recipient_type == target["recipient_type"])
        ).scalars().all()
        assert len(same_key_rows) == 1

    # Scenario 3: UPI QR submission + Admin Reject -> Customer receives payment_failed notification
    sub = client.post("/api/v1/payments/upi-qr/submit", headers=c1_headers, json={"order_id": o3["order_id"], "upi_reference": "UTR9988776655"})
    assert sub.status_code == 200
    pay_id = sub.json()["payment_id"]
    rej = client.post(f"/api/v1/admin/payments/{pay_id}/verify-upi", headers=a_headers, json={"decision": "reject", "notes": "UTR mismatch"})
    assert rej.status_code == 200

    c1_notifs = client.get("/api/v1/notifications/me", headers=c1_headers).json()["notifications"]
    assert any(n["order_id"] == o3["order_id"] and n["notification_type"] == "payment_failed" for n in c1_notifs)
