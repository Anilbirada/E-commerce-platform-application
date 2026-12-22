# Adhya Fancy General Store — Requirement Traceability Matrix (RTM)

**Date:** 2026-12-22

| Req ID | Module | Expected Functionality | Final Status |
|---|---|---|---|
| REQ-01 | Auth & Security | Register, Login, Lockout, Eye-Toggle, RBAC, Security Headers | **Implemented and Verified** |
| REQ-02 | Catalogue & Images | 16 Categories, 324 PDF Products, WebP Images, Variants, Search | **Implemented and Verified** |
| REQ-03 | Pricing & Wholesale | Retail/Wholesale isolation, GST, Coupons, Server-side math | **Implemented and Verified** |
| REQ-04 | Cart, Wishlist & Checkout | Persistent Cart/Wishlist, Idempotent Checkout, Store Pickup | **Implemented and Verified** |
| REQ-05 | Payments (UPI QR & COD) | Official uploaded UPI QR, UTR submission, Admin verification, COD | **Implemented and Verified** |
| REQ-06 | Payments (Razorpay) | Removed from Checkout UI per explicit client request (`i dont want razor`) | **Not Applicable (Client Disabled)** |
| REQ-07 | Orders, Fulfilment & Invoices | Item-level partial fulfilment, Cancellation, Refunds, PDF Invoice | **Implemented and Verified** |
| REQ-08 | Delivery & PIN Codes | 6-digit Indian PIN validation (`560105` seeded), Admin PIN CRUD | **Implemented and Verified** |
| REQ-09 | Printing & Custom Gifts | B&W ₹2/₹4, Colour ₹10/₹20, Lamination ₹60/₹30, Quote Breakdown | **Implemented and Verified** |
| REQ-10 | Database & Hosting | New Render PostgreSQL 18.7 (`ecom_db_x6ui`), Alembic `0003`, `/health/database` | **Implemented and Verified** |
| REQ-11 | Contact & Store Location | Authoritative address, `tel:` links, email, Google Maps link | **Implemented and Verified** |
| REQ-12 | CI/CD & Performance | GitHub Actions CI, GZip, Caching, Indexes, Mobile Responsive | **Implemented and Verified** |
