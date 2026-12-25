# ADHYA FANCY GENERAL STORE — Product Image Verification Report

**Date:** 2026-12-25  
**Image Directory:** `apps/web/public/media/product-images/ecom2-catalogue/`

---

## 1. Extraction & Optimization Verification

| Check | Result | Evidence |
|---|---|---|
| Total Source PDF Pages (`e com2.pdf`) | `304` | Verified via `PyMuPDF` (`len(doc) == 304`) |
| Exact Duplicate Pages Filtered | `1` | Page `80` matched Page `79` SHA-256 (`61480880525cf77a`) |
| Total Optimized WebP Files Generated | `303` | `Get-ChildItem *.webp` count = `303` (`page_001.webp` .. `page_304.webp`, minus `page_080.webp`) |
| Total WebP Bundle Size | `24.38 MB` | Down from `109.66 MB` raw PDF (`77.8%` compression) |
| Average Image Size | `~82 KB` | Resized to max `1000px` LANCZOS, `WebP` quality `82` |
| Broken / Zero-Byte Files | `0` | All 303 images converted cleanly via Pillow RGB pipeline |

---

## 2. Visual & Product-to-Image Alignment Spot Checks

| Page / SKU | Extracted Image | Visual & OCR Verification |
|---|---|---|
| Page 1 (`AFGS-PDF2-001`) | `page_001.webp` | Verified silver chain jewellery photograph (`RJ Chain` label) |
| Page 24 (`AFGS-PDF2-024`) | `page_024.webp` | Verified `Linc Pentonic` ball pen packaging (`₹10` printed) |
| Page 25 (`AFGS-PDF2-025`) | `page_025.webp` | Verified `Hauser` ball pen packaging (`₹10` printed) |
| Page 75 (`AFGS-PDF2-075`) | `page_075.webp` | Verified `Rich Jewellery` Peacock Jhumka (`Price: ₹180 Only`) |
| Page 175 (`AFGS-PDF2-175`) | `page_175.webp` | Verified `DOMS Fixy Fix White Glue 20GMS` bottle photograph |
| Page 275 (`AFGS-PDF2-275`) | `page_275.webp` | Verified `MFS 9400` CZ Earrings photograph |

---

## 3. Storage Durability & Delivery Architecture

- **Catalogue Images (`e com2.pdf` + `e commerce.pdf`)**: Stored under `apps/web/public/media/product-images/` and deployed directly to **Vercel Global Edge CDN** with `Cache-Control: public, max-age=31536000, immutable` (`next.config.ts`). Zero dependency on Render's ephemeral disk.
- **Admin-Uploaded Images (up to 5 per product)**: Stored durably in PostgreSQL `stored_media` (`0004_stored_media`) and served via `/media/public/{path}` (`BUG-017` verified intact).
- **Customer & Admin Rendering**: `ProductVisual.tsx` resolves `/media/product-images/*` same-origin from Vercel CDN with automatic fallback handling so no single broken asset can block page rendering.
