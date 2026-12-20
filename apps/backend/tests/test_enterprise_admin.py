from decimal import Decimal
import secrets
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.database import SessionLocal
from app.core.security import create_access_token
from app.main import app
from app.models.auth import Role, User, UserRole
from app.models.commerce import Invoice, Order, OrderItem
from app.core.security import hash_password


def _ensure_test_admin(db):
    admin = db.execute(select(User).where(User.is_staff == True)).scalars().first()
    if admin:
        return admin, False
    admin = User(
        full_name="Test Enterprise Admin",
        email=f"test-admin-{secrets.token_hex(4)}@adhya.local",
        password_hash=hash_password("TempTestPass!123"),
        is_active=True,
        is_staff=True,
    )
    db.add(admin)
    db.flush()
    role = db.execute(select(Role).where(Role.name == "super_admin")).scalar_one_or_none()
    if role:
        db.add(UserRole(user_id=admin.id, role_id=role.id))
    db.commit()
    db.refresh(admin)
    return admin, True


def _get_admin_headers():
    db = SessionLocal()
    try:
        admin, _ = _ensure_test_admin(db)
        token = create_access_token(str(admin.id))
        return {"Authorization": f"Bearer {token}"}, admin.id
    finally:
        db.close()


def test_admin_rbac_blocks_unauthenticated():
    client = TestClient(app)
    for path in ["/api/v1/admin/dashboard", "/api/v1/admin/analytics", "/api/v1/admin/invoices", "/api/v1/admin/system-health"]:
        r = client.get(path)
        assert r.status_code in (401, 403), f"{path} returned {r.status_code}"


def test_executive_dashboard_analytics_and_health():
    client = TestClient(app)
    headers, _ = _get_admin_headers()

    r_dash = client.get("/api/v1/admin/dashboard", headers=headers)
    assert r_dash.status_code == 200
    assert r_dash.json()["catalogue"]["total_products"] >= 324

    r_ana = client.get("/api/v1/admin/analytics?period=30d", headers=headers)
    assert r_ana.status_code == 200
    ana = r_ana.json()
    assert "summary" in ana and "order_distribution" in ana and "alerts" in ana

    r_hlth = client.get("/api/v1/admin/system-health", headers=headers)
    assert r_hlth.status_code == 200
    assert r_hlth.json()["database"] == "connected"
    assert r_hlth.json()["products_count"] >= 324


def test_order_item_partial_fulfilment_and_invoice_pdf_lifecycle():
    client = TestClient(app)
    headers, admin_id = _get_admin_headers()
    db = SessionLocal()
    order_id = None
    inv_id = None
    try:
        ord_num = f"ADS-TEST-{secrets.token_hex(3).upper()}"
        order = Order(
            order_number=ord_num,
            user_id=admin_id,
            order_type="b2c",
            fulfilment_type="home_delivery",
            order_status="confirmed",
            payment_status="paid",
            payment_method="upi_qr",
            subtotal=Decimal("700.00"),
            discount_amount=Decimal("0.00"),
            tax_amount=Decimal("21.00"),
            delivery_charge=Decimal("40.00"),
            total_amount=Decimal("761.00"),
            shipping_address_snapshot={"full_name": "Test Buyer", "phone": "7676997703"},
        )
        it1 = OrderItem(
            product_name="Test Bangles Item 1",
            sku="AFGS-PDF-001",
            variant_label="Standard",
            quantity=5,
            unit_price=Decimal("100.00"),
            gst_rate=Decimal("3.00"),
            tax_amount=Decimal("15.00"),
            line_total=Decimal("500.00"),
        )
        it2 = OrderItem(
            product_name="Test Necklace Item 2",
            sku="AFGS-PDF-050",
            variant_label="Standard",
            quantity=2,
            unit_price=Decimal("100.00"),
            gst_rate=Decimal("3.00"),
            tax_amount=Decimal("6.00"),
            line_total=Decimal("200.00"),
        )
        order.items.extend([it1, it2])
        db.add(order)
        db.commit()
        db.refresh(order)
        order_id = order.id
        it1_id = order.items[0].id
        it2_id = order.items[1].id

        # Reject invalid qty > ordered
        r_bad = client.patch(
            f"/api/v1/admin/orders/{order_id}/items/{it1_id}/status",
            headers=headers,
            json={"item_status": "packed", "packed_qty": 9},
        )
        assert r_bad.status_code == 400

        # Partial fulfilment on item 1 (3 of 5 packed) -> parent must NOT be delivered
        r_part = client.patch(
            f"/api/v1/admin/orders/{order_id}/items/{it1_id}/status",
            headers=headers,
            json={"item_status": "packed", "packed_qty": 3},
        )
        assert r_part.status_code == 200
        assert r_part.json()["order_status"] == "packed"

        # Deliver both items completely -> parent becomes delivered
        r_d1 = client.patch(
            f"/api/v1/admin/orders/{order_id}/items/{it1_id}/status",
            headers=headers,
            json={"item_status": "delivered", "delivered_qty": 5},
        )
        assert r_d1.status_code == 200
        assert r_d1.json()["order_status"] != "delivered"  # item 2 still pending

        r_d2 = client.patch(
            f"/api/v1/admin/orders/{order_id}/items/{it2_id}/status",
            headers=headers,
            json={"item_status": "delivered", "delivered_qty": 2},
        )
        assert r_d2.status_code == 200
        assert r_d2.json()["order_status"] == "delivered"

        # Generate immutable invoice & stream PDF
        r_inv = client.post(f"/api/v1/admin/invoices/generate/{order_id}", headers=headers)
        assert r_inv.status_code == 201
        inv_id = r_inv.json()["id"]
        assert r_inv.json()["invoice_number"].startswith("INV-")

        r_pdf = client.get(f"/api/v1/admin/invoices/{inv_id}/pdf", headers=headers)
        assert r_pdf.status_code == 200
        assert r_pdf.content.startswith(b"%PDF-")

        # Issue credit note & block duplicate credit note
        r_cn = client.post(f"/api/v1/admin/invoices/{inv_id}/credit-note", headers=headers)
        assert r_cn.status_code == 200
        assert r_cn.json()["credit_note_number"].startswith("CN-INV-")

        r_cn_dup = client.post(f"/api/v1/admin/invoices/{inv_id}/credit-note", headers=headers)
        assert r_cn_dup.status_code == 409
    finally:
        if inv_id:
            inv_obj = db.get(Invoice, inv_id)
            if inv_obj:
                db.delete(inv_obj)
                db.commit()
        if order_id:
            ord_obj = db.get(Order, order_id)
            if ord_obj:
                db.delete(ord_obj)
                db.commit()
        db.close()
