# Product Validation Report — Adhya Fancy General Store

## Validation Scope
All 324 product entries extracted from `e commerce.pdf` (Pages 1–324) were validated prior to and after PostgreSQL import.

## Validation Results
| Check | Result | Notes |
|---|---|---|
| Sequential Page Coverage | **324 / 324 (100%)** | Pages 1 through 324 accounted for with zero gaps |
| Unique SKU Generation | **324 / 324 (100%)** | `AFGS-PDF-001` through `AFGS-PDF-324` |
| Category & Subcategory Assignment | **324 / 324 (100%)** | Mapped to 4 main categories and 9 subcategories |
| Model Numbers Preserved | **213 entries** | Exact `MFS` / `Mfs` / `1128` / `A6` model numbers preserved |
| Brands Preserved | **226 entries** | `Mfs`, `Mayco Gold`, `Sargam`, `Chamunda Art`, `Chamunda`, `S. Laxmi / Roop Laxmi Bangles`, `K Jio Bangles`, `Vardhman`, `Master`, `G.V.G Fashion Jewellery / Mfs`, `Riya Shree`, `Pawan Shree` |
| Extracted Prices (Handwritten) | **7 entries** | Pages 185 (`₹350`), 187 (`₹350`), 189 (`₹600`), 190 (`₹680`), 191 (`₹370`), 192 (`₹650`), 195 (`₹350`) — marked `pending_review` for client price-type confirmation |
| Unpriced Items (No Fabricated Prices) | **317 entries** | Stored as `0.00` with `verification_status = "pending_review"` and displayed on storefront as `Price Unavailable — Contact Store` |
| Stock Quantities (No Fabricated Stock) | **324 entries** | All initialized to `quantity_on_hand = 0` in `inventory` |
