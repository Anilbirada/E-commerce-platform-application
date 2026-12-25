# 09. Full End-to-End Business Workflow Verification Report
## ADHYA FANCY GENERAL STORE

| Step | End-to-End Business Action | Result | Proof |
|---:|---|---|---|
| 1 | Admin logs in (`POST /api/v1/auth/login`) | **PASS** | `200 OK`, JWT + refresh token issued |
| 2 | Admin adds product (`₹500`, MRP `₹600`, stock `3`) & uploads durable images | **PASS** | `201 Created`; images persisted in `stored_media` DB table |
| 3 | Simulated Render restart / disk wipe — image still loads | **PASS** | `GET /media/public/...` returns `200 OK` (`CORP: cross-origin`) |
| 4 | Customer searches & views product at `₹500` (wholesale hidden) | **PASS** | `GET /products/{slug} -> 200`, `selling_price=500.0` |
| 5 | Admin updates price `₹500 → ₹450` (and `₹450 → ₹420` with stale cart) | **PASS** | Live PDP, Catalogue, Cart, Checkout all revalidate to live price; Price History logged |
| 6 | Concurrent Checkout Oversell Guard (`stock=3`, 2 customers buy `2` each) | **PASS** | Exact `[201, 409]`, remaining stock `1` |
| 7 | Admin updates order item fulfilment & generates invoice | **PASS** | `200 OK`, `201 Created`, over-delivery rejected (`400`) |
| 8 | Customer downloads own invoice PDF & raises support ticket | **PASS** | `GET /orders/{id}/invoice/pdf -> 200 (%PDF)`, other customer `403` |
| 9 | Admin archives product → public PDP returns `404` | **PASS** | Public `404`, Admin preview `200`, historical order preserved |
