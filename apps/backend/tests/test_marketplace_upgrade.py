from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.database import SessionLocal
from app.core.security import create_access_token
from app.main import app
from app.models.auth import User


def _staff_headers() -> dict:
    db = SessionLocal()
    try:
        admin = db.execute(select(User).where(User.is_staff == True)).scalars().first()
        assert admin is not None
        return {"Authorization": f"Bearer {create_access_token(str(admin.id))}"}
    finally:
        db.close()


def test_homepage_layout_and_cms_admin_flow():
    with TestClient(app) as client:
        r = client.get("/api/v1/homepage/layout")
        assert r.status_code == 200
        body = r.json()
        assert len(body["banners"]) >= 1
        assert len(body["sections"]) >= 5
        assert "catalogue_stats" in body
        assert "best_sellers" in body
        assert "new_arrivals" in body

        # Admin CMS requires auth
        assert client.get("/api/v1/admin/homepage/cms").status_code in (401, 403)
        headers = _staff_headers()
        cms = client.get("/api/v1/admin/homepage/cms", headers=headers)
        assert cms.status_code == 200
        assert len(cms.json()["sections"]) >= 5

        # Toggle section update works and persists
        upd = client.patch(
            "/api/v1/admin/homepage/sections/best_sellers",
            headers=headers,
            json={"is_visible": True, "display_order": 30},
        )
        assert upd.status_code == 200


def test_compare_recommendations_and_ai_pin_budget():
    with TestClient(app) as client:
        prods = client.get("/api/v1/products?page=1&page_size=2").json()["items"]
        assert len(prods) >= 2
        ids = f"{prods[0]['id']},{prods[1]['id']}"
        cmp_res = client.get(f"/api/v1/products/compare?ids={ids}")
        assert cmp_res.status_code == 200
        assert len(cmp_res.json()["items"]) == 2

        rec = client.get("/api/v1/customers/recommendations?limit=5")
        assert rec.status_code == 200
        assert "items" in rec.json()

        # AI PIN code check
        ai_pin = client.post("/api/v1/ai/assistant", json={"message": "Can I get delivery to 560105?"})
        assert ai_pin.status_code == 200
        assert "560105" in ai_pin.json()["reply"]

        # AI budget query
        ai_budget = client.post("/api/v1/ai/assistant", json={"message": "Find products under ₹500"})
        assert ai_budget.status_code == 200
        assert ai_budget.json()["grounded"] is True
