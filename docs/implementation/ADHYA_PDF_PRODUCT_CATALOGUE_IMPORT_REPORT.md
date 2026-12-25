# ADHYA FANCY GENERAL STORE — PDF Product Catalogue Import Report

**Date:** 2026-12-25  
**Source PDF:** `c:\Users\anilb\Downloads\e com2.pdf` (`109.66 MB`, `304` pages)  
**Target Database:** Render Managed PostgreSQL 18.7 (`ecom_db_x6ui`)  
**Import Pipeline:** [import_ecom2_catalogue.py](file:///e:/E%20commerce%20application%20beng/apps/backend/scripts/import_ecom2_catalogue.py)  
**Structured Deliverables:**
- [ECOM2_CATALOGUE.json](file:///e:/E%20commerce%20application%20beng/docs/catalogue/ECOM2_CATALOGUE.json)
- [ECOM2_CATALOGUE.csv](file:///e:/E%20commerce%20application%20beng/docs/catalogue/ECOM2_CATALOGUE.csv)

---

## 1. PDF Analysis & Extraction Summary

| Metric | Value | Notes |
|---|---|---|
| Source PDF Filename | `e com2.pdf` | Customer-supplied product catalogue (original file preserved untouched) |
| Total PDF Pages | `304` | 1 full-page product photograph per page (image-based PDF; 0 embedded text layers) |
| Embedded Product Images | `304` | Extracted directly from PDF XObjects via `PyMuPDF` (`fitz`) |
| Exact Duplicate Pages Skipped | `1` | Page `80` is a bit-for-bit SHA-256 duplicate (`61480880525cf77a`) of Page `79` |
| Unique Products Extracted | `303` | Assigned deterministic SKUs `AFGS-PDF2-001` through `AFGS-PDF2-304` (excluding dup Page 80) |
| OCR Engine Used | `RapidOCR (ONNX CPU)` | Extracted packaging text, model codes, brand labels, and printed retail prices |
| Products with Verified Printed Price | `70` | Auto-published (`publication_status="published"`) with verified printed INR price |
| Products Pending Admin Pricing | `233` | No printed price in PDF → kept as `draft` with `₹0.00` (`price_pending`) — **zero invented prices** |
| Products Flagged for Name Review | `34` | Marked `verification_status="pending_review"` where photo had minimal/no label text |
| Initial Stock Policy | `0` (Stock Pending) | **Zero invented stock quantities**; Admin configures real opening stock via Bulk Inventory |

---

## 2. Category Distribution (303 Unique Products)

| Category Slug | Extracted Products |
|---|---:|
| `bangles-fashion-accessories-3` (Earrings / Jhumkas / Studs) | 70 |
| `bangles-fashion-accessories` (Fashion & Fancy Accessories) | 64 |
| `stationery-writing-materials` (Pens, Pencils, Erasers, Sharpeners, Glue) | 39 |
| `beauty-personal-care` (Cosmetics, Bindi, Skincare, Haircare) | 32 |
| `bangles-fashion-accessories-1` (Necklaces / Chains / Sets) | 31 |
| `bangles-fashion-accessories-4` (Bangles / Bracelets) | 28 |
| `bangles-fashion-accessories-6` (Hair Accessories / Clips / Combs) | 22 |
| `arts-crafts-school-project-materials` (Sketch Pens, Crayons, Adhesives, Crafts) | 11 |
| `paper-books-office-supplies` (Notebooks, Files, Office Supplies) | 4 |
| `pooja-devotional-items` (Pooja Essentials) | 1 |
| `childrens-toys-educational-products` (Kids / Educational) | 1 |
| **Total** | **303** |

---

## 3. Extracted Brands (Only From Actual Product Packaging / Labels)

No fictional brands were created. The following **14 authentic brands** were detected directly from product labels and auto-linked in the `brands` table:

`MFS` (31), `DOMS` (16), `Rich Jewellery` (11), `Apsara` (9), `Lakme` (7), `Camlin` (6), `Hauser` (2), `Himalaya` (2), `Linc` (1), `Fevicol` (1), `Dove` (1), `Garnier` (1), `Pentonic` (1), `Classmate` (1).

---

## 4. Persistent Image Pipeline & Idempotency

- **Exact 1:1 Image Mapping**: Every product (`AFGS-PDF2-XXX`) is linked exclusively to its corresponding extracted page photo (`page_XXX.webp`). No generic placeholder or cross-assigned images were used.
- **Optimization**: Original PDF images (`109.66 MB` total) were converted to `WebP` (max `1000px`, quality `82`) totaling **`24.38 MB`** (~80 KB average per image — 78% reduction) under `apps/web/public/media/product-images/ecom2-catalogue/`.
- **Persistent Hosting**: Served from Vercel's global CDN with `Cache-Control: public, max-age=31536000, immutable` — completely immune to Render ephemeral filesystem restarts. Admin-uploaded product images continue to persist in PostgreSQL `stored_media` (`0004_stored_media`).
- **Idempotency & Provenance**: Re-running `import_ecom2_catalogue.py` skips existing SKUs and existing WebP files, and logs every batch in `product_import_batches` for full auditability and rollback capability.
