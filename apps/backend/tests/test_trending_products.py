from fastapi.testclient import TestClient
from sqlalchemy import select
from app.core.database import SessionLocal
from app.core.security import create_access_token
from app.main import app
from app.models.auth import User


def _admin_headers() -> dict:
    db = SessionLocal()
    try:
        admin = db.execute(select(User).where(User.is_staff == True)).scalars().first()
        assert admin is not None, "No staff user found in test DB"
        token = create_access_token(str(admin.id))
        return {"Authorization": f"Bearer {token}"}
    finally:
        db.close()


def test_trending_products_public_eligibility_and_pagination():
    with TestClient(app) as client:
        r = client.get("/api/v1/trending-products?page=1&page_size=30&in_stock_only=true")
        assert r.status_code == 200
        body = r.json()
        assert "items" in body
        assert "eligibility_summary" in body
        assert "config" in body
        # Every returned item when in_stock_only=true must be published, priced > 0, and available
        for item in body["items"]:
            assert item["publication_status"] == "published"
            assert float(item["selling_price"]) > 0
            assert item["in_stock"] or item["available_stock"] > 0 or item["track_inventory"] is False
            assert item["trending_meta"]["is_eligible_purchasable"] is True

        # Pagination produces no duplicate IDs across page 1 and page 2
        r1 = client.get("/api/v1/trending-products?page=1&page_size=5&in_stock_only=false")
        r2 = client.get("/api/v1/trending-products?page=2&page_size=5&in_stock_only=false")
        assert r1.status_code == 200 and r2.status_code == 200
        ids1 = {p["id"] for p in r1.json()["items"]}
        ids2 = {p["id"] for p in r2.json()["items"]}
        assert ids1.isdisjoint(ids2)


def test_product_view_tracking_bot_filter_and_dedup():
    with TestClient(app) as client:
        prods = client.get("/api/v1/products?page=1&page_size=1").json()["items"]
        assert prods
        pid = prods[0]["id"]

        # Bot user-agent must be filtered
        r_bot = client.post(
            f"/api/v1/products/{pid}/track-view",
            headers={"User-Agent": "Googlebot/2.1 (+http://www.google.com/bot.html)"},
        )
        assert r_bot.status_code == 200
        assert r_bot.json()["tracked"] is False
        assert r_bot.json()["reason"] == "bot_filtered"

        # First human view from a unique IP is tracked; second repeat view is deduplicated
        human_headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/125.0",
            "X-Forwarded-For": "203.0.113.77",
        }
        r1 = client.post(f"/api/v1/products/{pid}/track-view", headers=human_headers)
        assert r1.status_code == 200
        r2 = client.post(f"/api/v1/products/{pid}/track-view", headers=human_headers)
        assert r2.status_code == 200
        assert r2.json()["tracked"] is False
        assert r2.json()["reason"] == "deduplicated"


def test_admin_trending_rbac_curation_and_quick_stock_fix():
    with TestClient(app) as client:
        # Unauthenticated cannot access admin trending overview
        assert client.get("/api/v1/admin/trending/overview").status_code in (401, 403)

        headers = _admin_headers()
        ov = client.get("/api/v1/admin/trending/overview", headers=headers)
        assert ov.status_code == 200
        ov_data = ov.json()
        assert "summary" in ov_data
        assert "curated" in ov_data
        assert "needing_action" in ov_data

        # Update config and verify persistence
        cfg_res = client.patch(
            "/api/v1/admin/trending/config",
            headers=headers,
            json={"mode": "hybrid", "display_limit": 30, "homepage_enabled": True},
        )
        assert cfg_res.status_code == 200
        assert cfg_res.json()["display_limit"] == 30

        # Pick an eligible product from auto_ranked (has image & verified price), update stock and curate it
        assert ov_data["auto_ranked"], "Expected at least one eligible product in test DB"
        pid = ov_data["auto_ranked"][-1]["product_id"]

        fix = client.post(
            "/api/v1/admin/trending/quick-fix-stock",
            headers=headers,
            json={"product_id": pid, "quantity_on_hand": 15, "publish": True},
        )
        assert fix.status_code == 200
        assert fix.json()["available_stock"] >= 15

        cur = client.post(
            "/api/v1/admin/trending/curated",
            headers=headers,
            json={"product_id": pid, "is_featured": True, "is_trending": True, "priority": 1, "is_active": True},
        )
        assert cur.status_code == 200

        # Verify curated item appears at rank #1 in public trending endpoint immediately
        pub = client.get("/api/v1/trending-products?page=1&page_size=30&in_stock_only=true")
        assert pub.status_code == 200
        items = pub.json()["items"]
        assert len(items) >= 1
        assert items[0]["id"] == pid
        assert items[0]["trending_meta"]["source"] == "curated"

        # Clean up curated entry
        rm = client.delete(f"/api/v1/admin/trending/curated/{pid}", headers=headers)
        assert rm.status_code == 200
