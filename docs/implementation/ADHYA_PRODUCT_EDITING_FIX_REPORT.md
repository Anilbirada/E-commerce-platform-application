# ADHYA FANCY GENERAL STORE — Screenshot Audit, Defect Register & Product Editing Fix Report

**Date:** 2026-12-26

## 1. Uploaded Screenshot Audit & Defect Register

| Defect ID | Source Screenshot / Module | Problem Description | Root Cause | Priority | Fix Implemented | Status |
|---|---|---|---|---|---|---|
| **BUG-031** | Screenshot #3 (`Edit Product` — `MFS 9860 Antique Combo Set`) | Stock Quantity input (`0`) and SKU input were grayed out / non-editable during product editing; Pricing & Inventory inputs lacked visible labels; Brand/Subcategory/Low-Stock/Publication Status were incomplete on edit. | `ProductManager.tsx` set `disabled={!!form.id}` on SKU & Initial Stock inputs, and `PATCH /api/v1/products/{id}` did not accept `sku`, `stock_quantity`, `low_stock_threshold`, `colour`, or `size`. | **Critical** | Unlocked SKU & Stock Quantity on edit; added explicit `<label>` above every field; added Low-Stock Threshold & Publication Status; extended `PATCH /api/v1/products/{id}` in [catalogue.py](file:///e:/E%20commerce%20application%20beng/apps/backend/app/api/v1/catalogue.py) with atomic `Inventory` row-lock (`FOR UPDATE`) + `StockMovement` ledger recording. | **FIXED & VERIFIED** |
| **BUG-032** | Screenshot #2 (`✨ Write for Me` reference) | Admin Product Add/Edit form had no AI-assisted description writer or quick rewrite/translate tools. | Feature not yet implemented in `ProductManager.tsx` or `admin_ai.py`. | **High** | Implemented `POST /api/v1/ai/generate-description` + **✨ Adhya Smart Assist / ✨ Write for Me** toolbar with 8 actions (Generate, Rewrite, Shorter, More Attractive, SEO, Kannada, Hindi, English) and character counter (`X / 4096`). | **FIXED & VERIFIED** |
| **BUG-033** | Screenshot #1 (WhatsApp / Social reference) | No floating WhatsApp button on storefront, no PDP `Enquire on WhatsApp`, and no dedicated WhatsApp Business settings card in Admin. | Floating WhatsApp widget and settings controls were missing. | **High** | Built `FloatingWhatsAppButton.tsx`, PDP `Enquire on WhatsApp`, and `Admin → Settings → WhatsApp Business` live editor with Preview. | **FIXED & VERIFIED** |

## 2. Editable Fields Verified End-to-End
Product Name, SKU (uniqueness-validated), Barcode, Brand, Category, Subcategory, Up to 5 Product Images (upload, reorder, set primary, delete), Short & Full Description, Model Number, Colour, Size, Warranty Info, MRP, Selling Price, Wholesale Price, Stock Quantity, Low-Stock Threshold, and Publication Status (`published`, `draft`, `unpublished`).
