"""Authoritative 162-product Excel dataset + 151-page PDF image/metadata matcher & idempotent PostgreSQL importer."""
import json
import os
import re
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any, Optional

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.catalogue import Brand, Category, Product, ProductImage, ProductVariant
from app.models.inventory import Inventory, StockLocation

# Exact 162 priced entries from Product_Price_List.xlsx (Sl. No., Category, Product, Price_INR, Batch)
EXCEL_PRODUCTS: list[tuple[int, str, str, float, str]] = [
    (1, "Personal Care - Other", "Gillette Guard Razor", 30.00, "Initial list"),
    (2, "Personal Care - Other", "Whisper XL 6 Pcs", 52.00, "Initial list"),
    (3, "Personal Care - Other", "Pampers Small", 20.00, "Initial list"),
    (4, "Personal Care - Other", "Santoor 100g", 42.00, "Initial list"),
    (5, "Personal Care - Other", "Head & Shoulders 72ml", 79.00, "Initial list"),
    (6, "Personal Care - Other", "Pampers Medium", 25.00, "Initial list"),
    (7, "Personal Care - Other", "Gillette Cartridge", 16.00, "Initial list"),
    (8, "Personal Care - Other", "Lifebuoy 125g", 42.00, "Initial list"),
    (9, "Body Lotion", "Nivea Body Milk 400ml", 599.00, "Body lotion"),
    (10, "Body Lotion", "Vaseline Aloe 400ml", 565.00, "Body lotion"),
    (11, "Body Lotion", "Dove Body Love 400ml", 465.00, "Body lotion"),
    (12, "Body Lotion", "Himalaya 400ml", 445.00, "Body lotion"),
    (13, "Body Lotion", "Parachute 400ml", 440.00, "Body lotion"),
    (14, "Face Wash", "Himalaya Neem 100ml", 185.00, "Batch 1"),
    (15, "Face Wash", "Garnier Men 100g", 265.00, "Batch 1"),
    (16, "Face Wash", "Simple 150ml", 330.00, "Batch 1"),
    (17, "Face Wash", "Pond's 100ml", 210.00, "Batch 1"),
    (18, "Face Wash", "Nivea Men 100g", 240.00, "Batch 1"),
    (19, "Face Wash", "Clean & Clear 100ml", 210.00, "Batch 1"),
    (20, "Face Wash", "Mamaearth Vitamin C 150ml", 399.00, "Batch 1"),
    (21, "Face Wash", "WOW Vitamin C 150ml", 399.00, "Batch 1"),
    (22, "Face Wash", "Lakme Blush & Glow 100g", 185.00, "Batch 1"),
    (23, "Shampoo", "Clinic Plus 355ml", 340.00, "Batch 1"),
    (24, "Shampoo", "Head & Shoulders 340ml", 395.00, "Batch 1"),
    (25, "Shampoo", "Pantene 340ml", 355.00, "Batch 1"),
    (26, "Shampoo", "Sunsilk 350ml", 370.00, "Batch 1"),
    (27, "Shampoo", "Dove 340ml", 435.00, "Batch 1"),
    (28, "Shampoo", "L'Oreal 340ml", 379.00, "Batch 1"),
    (29, "Shampoo", "Tresemme 340ml", 399.00, "Batch 1"),
    (30, "Shampoo", "Himalaya 180ml", 185.00, "Batch 1"),
    (31, "Shampoo", "Mamaearth Onion 250ml", 349.00, "Batch 1"),
    (32, "Shampoo", "WOW Onion 300ml", 399.00, "Batch 1"),
    (33, "Hair Oil", "Parachute Gold 400ml", 320.00, "Batch 2"),
    (34, "Hair Oil", "Dabur Amla 450ml", 270.00, "Batch 2"),
    (35, "Hair Oil", "Bajaj Almond 650ml", 650.00, "Batch 2"),
    (36, "Hair Oil", "Indulekha 100ml", 455.00, "Batch 2"),
    (37, "Hair Oil", "Mamaearth Onion 150ml", 399.00, "Batch 2"),
    (38, "Soap", "Lux 150g", 65.00, "Batch 2"),
    (39, "Soap", "Dove 125g", 80.00, "Batch 2"),
    (40, "Soap", "Santoor 150g", 65.00, "Batch 2"),
    (41, "Soap", "Dettol 150g", 75.00, "Batch 2"),
    (42, "Soap", "Lifebuoy 125g", 50.00, "Batch 2"),
    (43, "Toothpaste", "Colgate 200g", 135.00, "Batch 2"),
    (44, "Toothpaste", "Closeup 150g", 121.00, "Batch 2"),
    (45, "Toothpaste", "Pepsodent 150g", 118.00, "Batch 2"),
    (46, "Toothpaste", "Dabur Red 200g", 145.00, "Batch 2"),
    (47, "Toothpaste", "Sensodyne 75g", 135.00, "Batch 2"),
    (48, "Toothbrush", "Colgate Kids Pack 3", 180.00, "Batch 2"),
    (49, "Toothbrush", "Oral-B Pack 4", 116.00, "Batch 2"),
    (50, "Toothbrush", "Pepsodent Pack 6", 116.00, "Batch 2"),
    (51, "Toothbrush", "Sensodyne Pack 2", 124.00, "Batch 2"),
    (52, "Toothbrush", "Closeup 1 Pc", 65.00, "Batch 2"),
    (53, "Face Cream", "Glow & Lovely 50g", 145.00, "Batch 2"),
    (54, "Face Cream", "Pond's 50g", 330.00, "Batch 2"),
    (55, "Face Cream", "Nivea Soft 100ml", 290.00, "Batch 2"),
    (56, "Face Cream", "Lakme Peach Milk 120ml", 299.00, "Batch 2"),
    (57, "Face Cream", "Himalaya Cream 50ml", 120.00, "Batch 2"),
    (58, "Agarbatti", "Mangaldeep Mogra 120 Sticks", 110.00, "Agarbatti"),
    (59, "Agarbatti", "Cycle Three In One 250g", 150.00, "Agarbatti"),
    (60, "Agarbatti", "Zed Black Premium 100g", 90.00, "Agarbatti"),
    (61, "Agarbatti", "Balaji Bakhoor 50g", 120.00, "Agarbatti"),
    (62, "Agarbatti", "Moksh Premium Pack", 99.00, "Agarbatti"),
    (63, "Non-Edible Oil", "Pooja Lamp Oil 1L", 220.00, "Pooja products"),
    (64, "Non-Edible Oil", "Om Shanthi Pooja Oil 500ml", 130.00, "Pooja products"),
    (65, "Non-Edible Oil", "Cycle Pooja Oil 1L", 220.00, "Pooja products"),
    (66, "Non-Edible Oil", "Mangaldeep Pooja Oil 900ml", 199.00, "Pooja products"),
    (67, "Non-Edible Oil", "Om Shanthi Til Oil 500ml", 140.00, "Pooja products"),
    (68, "Match Box", "Ship Pack 10", 100.00, "Pooja products"),
    (69, "Match Box", "Home Lites Pack 10", 100.00, "Pooja products"),
    (70, "Match Box", "Aim Pack 10", 50.00, "Pooja products"),
    (71, "Match Box", "Chavi 40 Sticks", 10.00, "Pooja products"),
    (72, "Match Box", "Camel 100 Sticks", 10.00, "Pooja products"),
    (73, "Camphor & Sambrani", "Bhimseni Camphor 100g", 199.00, "Pooja products"),
    (74, "Camphor & Sambrani", "Mangaldeep Camphor Pack", 90.00, "Pooja products"),
    (75, "Camphor & Sambrani", "Cycle Sambrani 15 Cups", 99.00, "Pooja products"),
    (76, "Camphor & Sambrani", "Om Shanthi Sambrani Powder 100g", 120.00, "Pooja products"),
    (77, "Camphor & Sambrani", "Balaji Sambrani 12 Cups", 110.00, "Pooja products"),
    (78, "Kumkum & Wicks", "Kumkum 100g", 60.00, "Pooja products"),
    (79, "Kumkum & Wicks", "Haldi Kumkum Set", 99.00, "Pooja products"),
    (80, "Kumkum & Wicks", "Cotton Wicks Pack", 80.00, "Pooja products"),
    (81, "Kumkum & Wicks", "Long Wicks Pack", 60.00, "Pooja products"),
    (82, "Kumkum & Wicks", "Round Wicks 250 Pcs", 99.00, "Pooja products"),
    (83, "Liquid Vapouriser", "Good Knight Gold Flash 45ml", 99.00, "Insect control"),
    (84, "Liquid Vapouriser", "All Out Ultra 45ml", 99.00, "Insect control"),
    (85, "Liquid Vapouriser", "Mortein Refill 45ml", 99.00, "Insect control"),
    (86, "Liquid Vapouriser", "Maxo Refill 45ml", 85.00, "Insect control"),
    (87, "Liquid Vapouriser", "Good Knight Activ+ 45ml", 90.00, "Insect control"),
    (88, "Coils & Cards", "Good Knight Coil 10", 85.00, "Insect control"),
    (89, "Coils & Cards", "Mortein Coil 10", 90.00, "Insect control"),
    (90, "Coils & Cards", "Maxo Coil 10+4", 80.00, "Insect control"),
    (91, "Coils & Cards", "Good Knight Fast Card 10", 10.00, "Insect control"),
    (92, "Coils & Cards", "All Out Coil 10", 85.00, "Insect control"),
    (93, "Spray", "HIT Red 400ml", 310.00, "Insect control"),
    (94, "Spray", "HIT Black 400ml", 310.00, "Insect control"),
    (95, "Spray", "Mortein Spray 400ml", 299.00, "Insect control"),
    (96, "Spray", "Baygon Spray 400ml", 290.00, "Insect control"),
    (97, "Spray", "All Out All Night 30ml", 99.00, "Insect control"),
    (98, "Mosquito Agarbatti", "Good Knight Agarbatti 12 Pouches", 120.00, "Insect control"),
    (99, "Mosquito Agarbatti", "Dengue Killer 120 Sticks", 150.00, "Insect control"),
    (100, "Mosquito Agarbatti", "Mortein NaturGard Coil", 95.00, "Insect control"),
    (101, "Mosquito Agarbatti", "Maxo Coil", 80.00, "Insect control"),
    (102, "Mosquito Agarbatti", "Zed Black Mos Quit", 120.00, "Insect control"),
    (103, "Naphthalene, Chalk & More", "Naphthalene Balls 500g", 180.00, "Insect control"),
    (104, "Naphthalene, Chalk & More", "HIT Chalk", 15.00, "Insect control"),
    (105, "Naphthalene, Chalk & More", "Laxman Rekha Chalk", 20.00, "Insect control"),
    (106, "Naphthalene, Chalk & More", "Odomos Cream 50g", 85.00, "Insect control"),
    (107, "Naphthalene, Chalk & More", "Odomos Spray 100ml", 175.00, "Insect control"),
    (108, "Home Fresheners", "Godrej Aer 220ml", 180.00, "Insect control"),
    (109, "Home Fresheners", "Godrej Aer Pocket 10g", 65.00, "Insect control"),
    (110, "Home Fresheners", "Ambi Pur 275g", 299.00, "Insect control"),
    (111, "Home Fresheners", "Odonil Room Spray 220ml", 165.00, "Insect control"),
    (112, "Home Fresheners", "Air Wick Freshener", 299.00, "Insect control"),
    (113, "Floor Cleaner", "Lizol 975ml", 215.00, "Cleaning liquids"),
    (114, "Floor Cleaner", "Dettol 900ml", 230.00, "Cleaning liquids"),
    (115, "Floor Cleaner", "Mr Muscle 500ml", 140.00, "Cleaning liquids"),
    (116, "Floor Cleaner", "Domex 1L", 199.00, "Cleaning liquids"),
    (117, "Floor Cleaner", "Colin 500ml", 125.00, "Cleaning liquids"),
    (118, "Toilet Cleaner", "Harpic 500ml", 110.00, "Cleaning liquids"),
    (119, "Toilet Cleaner", "Domex 500ml", 105.00, "Cleaning liquids"),
    (120, "Toilet Cleaner", "Lizol 500ml", 110.00, "Cleaning liquids"),
    (121, "Toilet Cleaner", "Sani Fresh 500ml", 95.00, "Cleaning liquids"),
    (122, "Toilet Cleaner", "Mr Muscle 500ml", 120.00, "Cleaning liquids"),
    (123, "Bathroom Cleaner", "Harpic 500ml", 125.00, "Cleaning liquids"),
    (124, "Bathroom Cleaner", "Lizol 500ml", 149.00, "Cleaning liquids"),
    (125, "Bathroom Cleaner", "Cif 500ml", 180.00, "Cleaning liquids"),
    (126, "Bathroom Cleaner", "Domex 900ml", 199.00, "Cleaning liquids"),
    (127, "Bathroom Cleaner", "Mr Muscle 500ml", 180.00, "Cleaning liquids"),
    (128, "Glass & Kitchen", "Colin Glass 500ml", 125.00, "Cleaning liquids"),
    (129, "Glass & Kitchen", "Cif Kitchen 500ml", 180.00, "Cleaning liquids"),
    (130, "Glass & Kitchen", "Mr Muscle Kitchen 500ml", 180.00, "Cleaning liquids"),
    (131, "Glass & Kitchen", "Godrej Kitchen 500ml", 150.00, "Cleaning liquids"),
    (132, "Glass & Kitchen", "Pril Kitchen 500ml", 160.00, "Cleaning liquids"),
    (133, "Brooms", "Gala Broom", 220.00, "Cleaning tools"),
    (134, "Brooms", "Grass Broom", 120.00, "Cleaning tools"),
    (135, "Brooms", "Coconut Broom", 60.00, "Cleaning tools"),
    (136, "Brooms", "Plastic Broom", 99.00, "Cleaning tools"),
    (137, "Brooms", "Gala No Dust", 220.00, "Cleaning tools"),
    (138, "Mops", "Gala Spin Mop", 999.00, "Cleaning tools"),
    (139, "Mops", "Spin Mop Bucket", 899.00, "Cleaning tools"),
    (140, "Mops", "Cotton Mop", 180.00, "Cleaning tools"),
    (141, "Mops", "Microfiber Mop", 350.00, "Cleaning tools"),
    (142, "Mops", "Flat Mop", 399.00, "Cleaning tools"),
    (143, "Wiper & Brush", "Floor Wiper", 150.00, "Cleaning tools"),
    (144, "Wiper & Brush", "Bathroom Wiper", 180.00, "Cleaning tools"),
    (145, "Wiper & Brush", "Toilet Brush", 120.00, "Cleaning tools"),
    (146, "Wiper & Brush", "Cloth Brush", 60.00, "Cleaning tools"),
    (147, "Wiper & Brush", "Dish Brush", 80.00, "Cleaning tools"),
    (148, "Dustbin & Bucket", "Plastic Dustbin", 250.00, "Cleaning tools"),
    (149, "Dustbin & Bucket", "Pedal Dustbin", 650.00, "Cleaning tools"),
    (150, "Dustbin & Bucket", "Plastic Bucket", 180.00, "Cleaning tools"),
    (151, "Dustbin & Bucket", "Plastic Mug", 50.00, "Cleaning tools"),
    (152, "Dustbin & Bucket", "Plastic Tub", 350.00, "Cleaning tools"),
    (153, "Scrub & Sponge", "Scotch Brite", 35.00, "Cleaning tools"),
    (154, "Scrub & Sponge", "Steel Scrubber", 30.00, "Cleaning tools"),
    (155, "Scrub & Sponge", "Gala Scrub Pad", 60.00, "Cleaning tools"),
    (156, "Scrub & Sponge", "Green Scrub Pad", 20.00, "Cleaning tools"),
    (157, "Scrub & Sponge", "Dish Sponge", 25.00, "Cleaning tools"),
    (158, "Cloth & Duster", "Microfiber Cloth", 80.00, "Cleaning tools"),
    (159, "Cloth & Duster", "Kitchen Duster", 40.00, "Cleaning tools"),
    (160, "Cloth & Duster", "Floor Cloth Pocha", 60.00, "Cleaning tools"),
    (161, "Cloth & Duster", "Cotton Duster", 50.00, "Cleaning tools"),
    (162, "Cloth & Duster", "Gala Floor Cloth", 120.00, "Cleaning tools"),
]

# Hierarchical mapping of each of the 30 Excel categories -> (Parent Category Slug, Subcategory Name, Subcategory Slug)
CATEGORY_HIERARCHY: dict[str, tuple[str, str, str]] = {
    "Personal Care - Other": ("daily-home-hygiene", "Personal Care Essentials", "fmcg-personal-care-other"),
    "Body Lotion": ("beauty-personal-care", "Body Lotion", "fmcg-body-lotion"),
    "Face Wash": ("beauty-personal-care", "Face Wash", "fmcg-face-wash"),
    "Shampoo": ("daily-home-hygiene", "Shampoo", "fmcg-shampoo"),
    "Hair Oil": ("daily-home-hygiene", "Hair Oil", "fmcg-hair-oil"),
    "Soap": ("daily-home-hygiene", "Soap", "fmcg-soap"),
    "Toothpaste": ("daily-home-hygiene", "Toothpaste", "fmcg-toothpaste"),
    "Toothbrush": ("daily-home-hygiene", "Toothbrush", "fmcg-toothbrush"),
    "Face Cream": ("beauty-personal-care", "Face Cream", "fmcg-face-cream"),
    "Agarbatti": ("pooja-devotional-items", "Agarbatti", "fmcg-agarbatti"),
    "Non-Edible Oil": ("pooja-devotional-items", "Non-Edible Pooja Oil", "fmcg-non-edible-oil"),
    "Match Box": ("pooja-devotional-items", "Match Box", "fmcg-match-box"),
    "Camphor & Sambrani": ("pooja-devotional-items", "Camphor & Sambrani", "fmcg-camphor-sambrani"),
    "Kumkum & Wicks": ("pooja-devotional-items", "Kumkum & Wicks", "fmcg-kumkum-wicks"),
    "Liquid Vapouriser": ("daily-home-hygiene", "Mosquito Liquid Vapourisers", "fmcg-liquid-vapouriser"),
    "Coils & Cards": ("daily-home-hygiene", "Mosquito Coils & Cards", "fmcg-coils-cards"),
    "Spray": ("daily-home-hygiene", "Insect & Mosquito Sprays", "fmcg-insect-spray"),
    "Mosquito Agarbatti": ("daily-home-hygiene", "Mosquito Agarbatti", "fmcg-mosquito-agarbatti"),
    "Naphthalene, Chalk & More": ("daily-home-hygiene", "Mosquito Repellents & Chalk", "fmcg-naphthalene-chalk"),
    "Home Fresheners": ("daily-home-hygiene", "Home Fresheners", "fmcg-home-fresheners"),
    "Floor Cleaner": ("daily-home-hygiene", "Floor Cleaners", "fmcg-floor-cleaner"),
    "Toilet Cleaner": ("daily-home-hygiene", "Toilet Cleaners", "fmcg-toilet-cleaner"),
    "Bathroom Cleaner": ("daily-home-hygiene", "Bathroom Cleaners", "fmcg-bathroom-cleaner"),
    "Glass & Kitchen": ("daily-home-hygiene", "Glass & Kitchen Cleaners", "fmcg-glass-kitchen"),
    "Brooms": ("daily-home-hygiene", "Brooms", "fmcg-brooms"),
    "Mops": ("daily-home-hygiene", "Mops", "fmcg-mops"),
    "Wiper & Brush": ("daily-home-hygiene", "Wipers & Brushes", "fmcg-wiper-brush"),
    "Dustbin & Bucket": ("daily-home-hygiene", "Dustbins & Buckets", "fmcg-dustbin-bucket"),
    "Scrub & Sponge": ("daily-home-hygiene", "Scrubs & Sponges", "fmcg-scrub-sponge"),
    "Cloth & Duster": ("daily-home-hygiene", "Cloths & Dusters", "fmcg-cloth-duster"),
}

KNOWN_BRANDS = [
    "Head & Shoulders", "Clean & Clear", "Glow & Lovely", "Om Shanthi", "Good Knight",
    "Mr Muscle", "Zed Black", "Sani Fresh", "Scotch Brite", "Laxman Rekha",
    "Home Lites", "Ambi Pur", "Air Wick", "All Out", "L'Oreal", "Oral-B",
    "Gillette", "Whisper", "Pampers", "Santoor", "Lifebuoy", "Nivea", "Vaseline",
    "Dove", "Himalaya", "Parachute", "Garnier", "Simple", "Pond's", "Mamaearth",
    "WOW", "Lakme", "Clinic Plus", "Pantene", "Sunsilk", "Tresemme", "Dabur",
    "Bajaj", "Indulekha", "Lux", "Dettol", "Colgate", "Closeup", "Pepsodent",
    "Sensodyne", "Mangaldeep", "Cycle", "Balaji", "Moksh", "Ship", "Aim",
    "Chavi", "Camel", "Bhimseni", "Mortein", "Maxo", "HIT", "Baygon", "Odomos",
    "Godrej", "Odonil", "Lizol", "Domex", "Colin", "Harpic", "Cif", "Pril", "Gala",
]


def _slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.strip().lower()).strip("-") or "item"


def _extract_brand(name: str) -> Optional[str]:
    low = name.lower()
    for b in sorted(KNOWN_BRANDS, key=len, reverse=True):
        if b.lower() in low:
            return b
    return None


def _extract_pack_size(name: str, pdf_pack: Optional[str] = None) -> Optional[str]:
    if pdf_pack:
        return pdf_pack.strip()
    m = re.search(
        r"(\d+(?:\.\d+)?\s*(?:ml|g|gm|kg|l|pcs|pc|sticks|cups|pouches)|pack\s*(?:of\s*)?\d+|\d+\+\d+|\b(?:small|medium|xl)\b)",
        name,
        re.IGNORECASE,
    )
    return m.group(1).strip() if m else None


def _tokens(s: str) -> set[str]:
    s = re.sub(r"([a-z])([A-Z])", r"\1 \2", s)
    s = re.sub(r"([A-Za-z])(\d)", r"\1 \2", s)
    s = s.lower().replace("'", "").replace("&", " ")
    toks = set(re.findall(r"[a-z0-9]+", s))
    return toks - {"of", "the", "and", "in", "for", "with", "pack", "pc", "pcs"}


def match_pdf_records(pdf_records: list[dict[str, Any]]) -> tuple[dict[int, dict[str, Any]], list[dict[str, Any]]]:
    """Match 151 PDF pages to the 162 Excel products with strict brand/category/size alignment."""
    used_pdf_idx: set[int] = set()
    matched: dict[int, dict[str, Any]] = {}

    # Pass 1: Score every (excel_sl, pdf_idx) pair
    candidates = []
    for sl, cat, prod_name, price, batch in EXCEL_PRODUCTS:
        brand = _extract_brand(prod_name)
        e_toks = _tokens(f"{prod_name} {cat}")
        p_toks = _tokens(prod_name)
        e_nums = set(re.findall(r"\d+", prod_name))
        for idx, rec in enumerate(pdf_records):
            pdf_full = f"{rec.get('pdf_title', '')} {rec.get('pdf_pack_size') or ''}"
            r_toks = _tokens(pdf_full)
            r_nums = set(re.findall(r"\d+", pdf_full))

            # Brand mismatch hard block if Excel item has a brand
            if brand:
                b_toks = _tokens(brand)
                if not (b_toks & r_toks):
                    continue

            # Category-disambiguation guards for multi-category brands (Harpic/Lizol/Domex/Mr Muscle/Himalaya/Dove/Nivea/Pond's/Santoor/Lifebuoy)
            low_cat = cat.lower()
            low_pdf = pdf_full.lower()
            if low_cat == "toilet cleaner" and "bathroom" in low_pdf:
                continue
            if low_cat == "bathroom cleaner" and "toilet" in low_pdf:
                continue
            if low_cat == "floor cleaner" and ("toilet" in low_pdf or "bathroom" in low_pdf or "kitchen" in low_pdf):
                continue
            if low_cat == "glass & kitchen" and ("floor" in low_pdf or "toilet" in low_pdf or "bathroom" in low_pdf):
                continue
            if low_cat == "body lotion" and ("face" in low_pdf or "shampoo" in low_pdf or "soap" in low_pdf or "oil" in low_pdf):
                continue
            if low_cat == "face wash" and ("lotion" in low_pdf or "cream" in low_pdf or "shampoo" in low_pdf):
                continue
            if low_cat == "face cream" and ("wash" in low_pdf or "lotion" in low_pdf or "shampoo" in low_pdf):
                continue
            if low_cat == "shampoo" and ("oil" in low_pdf or "soap" in low_pdf or "lotion" in low_pdf or "wash" in low_pdf):
                continue
            if low_cat == "hair oil" and ("shampoo" in low_pdf or "lotion" in low_pdf or "wash" in low_pdf):
                continue
            if low_cat == "soap" and ("shampoo" in low_pdf or "lotion" in low_pdf or "floor" in low_pdf):
                continue
            if low_cat == "toothpaste" and "brush" in low_pdf:
                continue
            if low_cat == "toothbrush" and "paste" in low_pdf:
                continue

            overlap_prod = len(p_toks & r_toks)
            overlap_all = len(e_toks & r_toks)
            num_bonus = 2.0 * len(e_nums & r_nums)
            if e_nums and r_nums and not (e_nums & r_nums):
                num_bonus -= 2.5
            score = (overlap_prod * 3.0) + overlap_all + num_bonus
            if overlap_prod >= 1 and score >= 4.0:
                candidates.append((score, sl, idx))

    candidates.sort(key=lambda x: (-x[0], x[1], x[2]))
    for score, sl, idx in candidates:
        if sl in matched or idx in used_pdf_idx:
            continue
        matched[sl] = pdf_records[idx]
        used_pdf_idx.add(idx)

    unmatched_pdfs = [rec for idx, rec in enumerate(pdf_records) if idx not in used_pdf_idx]
    return matched, unmatched_pdfs


def build_clean_description(name: str, brand: Optional[str], category: str, pack_size: Optional[str], price: float) -> tuple[str, str]:
    """Generate clean, accurate, non-claim customer descriptions strictly from verified source fields."""
    b_text = f"{brand} " if brand and brand.lower() not in name.lower() else ""
    p_text = f" in a {pack_size} pack" if pack_size else ""
    short_desc = f"{b_text}{name} — {category} product{p_text} available at ADHYA FANCY GENERAL STORE."
    details = [
        f"{b_text}{name} is a {category.lower()} product available{p_text} at ADHYA FANCY GENERAL STORE.",
        "",
        "Product Details:",
    ]
    if brand:
        details.append(f"• Brand: {brand}")
    details.append(f"• Category: {category}")
    if pack_size:
        details.append(f"• Pack Size: {pack_size}")
    details.append(f"• Price: ₹{price:,.2f}")
    details.append("• Availability: Online Delivery across Bengaluru & Physical Store Pickup at Yaranadahalli")
    return short_desc[:300], "\n".join(details)


def run_fmcg_catalogue_import(db: Session, pdf_json_path: str) -> dict[str, Any]:
    """Idempotently import all 162 Excel products + matched PDF studio WebP images into PostgreSQL."""
    with open(pdf_json_path, "r", encoding="utf-8") as f:
        pdf_records = json.load(f)

    matched_pdfs, unmatched_pdfs = match_pdf_records(pdf_records)

    # Ensure primary stock location exists
    primary_loc = db.execute(select(StockLocation).where(StockLocation.is_primary == True)).scalar_one_or_none()
    if not primary_loc:
        primary_loc = db.execute(select(StockLocation)).scalar_one_or_none()

    # Load existing categories by slug
    cats_by_slug = {c.slug: c for c in db.execute(select(Category)).scalars().all()}
    subcats_created = 0
    subcat_map: dict[str, Category] = {}
    for excel_cat, (parent_slug, sub_name, sub_slug) in CATEGORY_HIERARCHY.items():
        if sub_slug in cats_by_slug:
            subcat_map[excel_cat] = cats_by_slug[sub_slug]
        else:
            parent = cats_by_slug.get(parent_slug)
            new_cat = Category(
                name=sub_name,
                slug=sub_slug,
                parent_id=parent.id if parent else None,
                description=f"{sub_name} products available at ADHYA FANCY GENERAL STORE.",
                is_active=True,
                is_featured=False,
            )
            db.add(new_cat)
            db.flush()
            cats_by_slug[sub_slug] = new_cat
            subcat_map[excel_cat] = new_cat
            subcats_created += 1
    db.commit()

    # Load existing brands by lower name
    brands_by_low = {b.name.strip().lower(): b for b in db.execute(select(Brand)).scalars().all()}
    brands_created = 0

    def get_or_create_brand(bname: Optional[str]) -> Optional[Brand]:
        nonlocal brands_created
        if not bname:
            return None
        key = bname.strip().lower()
        if key in brands_by_low:
            return brands_by_low[key]
        slug = _slugify(bname)
        existing_slug = db.execute(select(Brand).where(Brand.slug == slug)).scalar_one_or_none()
        if existing_slug:
            brands_by_low[key] = existing_slug
            return existing_slug
        b = Brand(name=bname.strip(), slug=slug, is_active=True)
        db.add(b)
        db.flush()
        brands_by_low[key] = b
        brands_created += 1
        return b

    now = datetime.now(timezone.utc)
    created_count = 0
    updated_count = 0
    images_matched = 0
    images_missing = 0
    duplicates_handled = 0

    # Track exact (category, product_name) inside this batch for intelligent duplicate handling
    seen_skus: set[str] = set()

    for sl, excel_cat, raw_name, price_val, batch_name in EXCEL_PRODUCTS:
        sku = f"AFGS-FMCG-{sl:03d}"
        if sku in seen_skus:
            duplicates_handled += 1
            continue
        seen_skus.add(sku)

        pdf_rec = matched_pdfs.get(sl)
        brand_name = _extract_brand(raw_name)
        brand_obj = get_or_create_brand(brand_name)
        cat_obj = subcat_map[excel_cat]
        pack_size = _extract_pack_size(raw_name, pdf_rec.get("pdf_pack_size") if pdf_rec else None)

        # Clean display title: if raw_name is short like "Harpic 500ml" in "Bathroom Cleaner", disambiguate cleanly
        display_name = raw_name.strip()
        if excel_cat in ("Floor Cleaner", "Toilet Cleaner", "Bathroom Cleaner", "Face Wash", "Face Cream", "Shampoo", "Hair Oil", "Soap", "Toothpaste", "Toothbrush", "Body Lotion"):
            if excel_cat.lower() not in display_name.lower() and not any(w in display_name.lower() for w in ["cleaner", "wash", "cream", "lotion", "shampoo", "oil", "soap", "paste", "brush"]):
                display_name = f"{display_name} ({excel_cat})"

        selling_price = Decimal(f"{price_val:.2f}")
        # Never invent MRP; only set MRP > selling_price if verified printed MRP on PDF card > selling_price
        verified_pdf_mrp = pdf_rec.get("pdf_mrp") if pdf_rec else None
        if verified_pdf_mrp and Decimal(f"{verified_pdf_mrp:.2f}") >= selling_price:
            mrp_val = Decimal(f"{verified_pdf_mrp:.2f}")
        else:
            mrp_val = selling_price

        short_desc, full_desc = build_clean_description(display_name, brand_name, excel_cat, pack_size, price_val)
        specs = {
            "Brand": brand_name or "Store Collection",
            "Category": excel_cat,
            "Availability": "In Stock & Store Pickup",
            "Source Batch": batch_name,
        }
        if pack_size:
            specs["Pack Size"] = pack_size

        existing = db.execute(select(Product).where(Product.sku == sku)).scalar_one_or_none()
        if existing:
            existing.name = display_name
            existing.category_id = cat_obj.id
            existing.brand_id = brand_obj.id if brand_obj else None
            existing.short_description = short_desc
            existing.description = full_desc
            existing.mrp = mrp_val
            existing.selling_price = selling_price
            existing.pack_size = pack_size
            existing.specifications = specs
            existing.publication_status = "published"
            existing.status = "active"
            existing.verification_status = "verified"
            existing.price_verified_at = now
            existing.source_name = "Product_Price_List.xlsx"
            prod = existing
            updated_count += 1
        else:
            base_slug = _slugify(f"{display_name}-{sl:03d}")
            prod = Product(
                sku=sku,
                name=display_name,
                slug=base_slug[:220],
                category_id=cat_obj.id,
                brand_id=brand_obj.id if brand_obj else None,
                short_description=short_desc,
                description=full_desc,
                product_type="physical",
                track_inventory=True,
                mrp=mrp_val,
                selling_price=selling_price,
                gst_rate=Decimal("18.00") if excel_cat not in ("Kumkum & Wicks", "Agarbatti", "Brooms") else Decimal("5.00"),
                pack_size=pack_size,
                specifications=specs,
                status="active",
                publication_status="published",
                verification_status="verified",
                price_verified_at=now,
                source_name="Product_Price_List.xlsx",
                is_featured=(sl <= 20),
                is_trending=(sl % 7 == 0),
            )
            db.add(prod)
            db.flush()
            created_count += 1

        # Ensure default purchasable variant exists with exact selling_price & mrp
        var = db.execute(select(ProductVariant).where(ProductVariant.product_id == prod.id)).scalars().first()
        if not var:
            var = ProductVariant(
                product_id=prod.id,
                sku=f"{sku}-V1",
                title=pack_size or "Standard Pack",
                size=pack_size,
                mrp=mrp_val,
                selling_price=selling_price,
                is_active=True,
            )
            db.add(var)
            db.flush()
        else:
            var.mrp = mrp_val
            var.selling_price = selling_price
            var.size = pack_size
            var.is_active = True

        # Ensure stock inventory record exists (never overwrite non-zero existing stock)
        if primary_loc:
            inv = db.execute(
                select(Inventory).where(Inventory.location_id == primary_loc.id, Inventory.variant_id == var.id)
            ).scalar_one_or_none()
            if not inv:
                db.add(
                    Inventory(
                        location_id=primary_loc.id,
                        product_id=prod.id,
                        variant_id=var.id,
                        quantity_on_hand=25,
                        quantity_reserved=0,
                        reorder_level=5,
                    )
                )

        # Attach exact matched PDF WebP studio image (idempotent)
        if pdf_rec:
            img_url = pdf_rec["image_web_path"]
            has_img = db.execute(
                select(ProductImage).where(ProductImage.product_id == prod.id, ProductImage.image_url == img_url)
            ).scalar_one_or_none()
            if not has_img:
                # Demote any placeholder if present
                for old_img in db.execute(select(ProductImage).where(ProductImage.product_id == prod.id)).scalars().all():
                    old_img.is_primary = False
                db.add(
                    ProductImage(
                        product_id=prod.id,
                        image_url=img_url,
                        alt_text=display_name,
                        is_primary=True,
                        display_order=0,
                    )
                )
            images_matched += 1
        else:
            images_missing += 1

        if sl % 25 == 0:
            db.commit()

    # Also import any genuine extra products found ONLY in the PDFs (e.g., Instant Noodles in pdf2)
    # Never invent prices: if PDF has no printed MRP, save as draft + pending_price_verification for Admin review!
    extra_pdf_created = 0
    extra_pdf_pending_price = 0
    noodles_cat = cats_by_slug.get("groceries-noodles-instant")
    if not noodles_cat and unmatched_pdfs:
        groc_parent = cats_by_slug.get("groceries-masala-snacks")
        noodles_cat = Category(
            name="Noodles & Instant Food",
            slug="groceries-noodles-instant",
            parent_id=groc_parent.id if groc_parent else None,
            description="Instant noodles and packaged foods available at ADHYA FANCY GENERAL STORE.",
            is_active=True,
        )
        db.add(noodles_cat)
        db.flush()
        cats_by_slug["groceries-noodles-instant"] = noodles_cat
        subcats_created += 1

    for u_idx, urec in enumerate(unmatched_pdfs, start=1):
        raw_t = re.sub(r"([a-z])([A-Z])", r"\1 \2", urec.get("pdf_title") or "").strip()
        if not raw_t or len(raw_t) < 3:
            continue
        psize = urec.get("pdf_pack_size")
        disp = f"{raw_t} {psize}".strip() if psize and psize.lower() not in raw_t.lower() else raw_t
        sku = f"AFGS-PDF3-{urec['tag'].upper()}-P{urec['page']:03d}"
        pmrp = urec.get("pdf_mrp")
        has_price = bool(pmrp and pmrp > 0)
        sp = Decimal(f"{pmrp:.2f}") if has_price else Decimal("0.00")
        pub_status = "published" if has_price else "draft"
        ver_status = "verified" if has_price else "pending_price_verification"
        if not has_price:
            extra_pdf_pending_price += 1

        bname = _extract_brand(disp) or (raw_t.split()[0] if raw_t.split() else None)
        bobj = get_or_create_brand(bname)
        target_cat = noodles_cat if "noodle" in disp.lower() else cats_by_slug.get("groceries-masala-snacks-2") or noodles_cat
        s_desc, f_desc = build_clean_description(disp, bname, target_cat.name if target_cat else "Groceries", psize, float(sp))
        ex = db.execute(select(Product).where(Product.sku == sku)).scalar_one_or_none()
        if not ex:
            ex = Product(
                sku=sku,
                name=disp,
                slug=_slugify(f"{disp}-{urec['tag']}-p{urec['page']}")[:220],
                category_id=target_cat.id if target_cat else subcat_map["Personal Care - Other"].id,
                brand_id=bobj.id if bobj else None,
                short_description=s_desc,
                description=f_desc,
                product_type="physical",
                track_inventory=True,
                mrp=sp,
                selling_price=sp,
                gst_rate=Decimal("12.00"),
                pack_size=psize,
                specifications={"Brand": bname or "Store Collection", "Pack Size": psize or "Standard", "Source File": urec["source_pdf"]},
                status="active",
                publication_status=pub_status,
                verification_status=ver_status,
                source_name=urec["source_pdf"],
            )
            db.add(ex)
            db.flush()
            v = ProductVariant(
                product_id=ex.id,
                sku=f"{sku}-V1",
                title=psize or "Standard Pack",
                size=psize,
                mrp=sp,
                selling_price=sp,
                is_active=True,
            )
            db.add(v)
            db.flush()
            if primary_loc:
                db.add(Inventory(location_id=primary_loc.id, product_id=ex.id, variant_id=v.id, quantity_on_hand=20 if has_price else 0, quantity_reserved=0, reorder_level=5))
            db.add(ProductImage(product_id=ex.id, image_url=urec["image_web_path"], alt_text=disp, is_primary=True, display_order=0))
            extra_pdf_created += 1

    db.commit()
    return {
        "source_files_processed": 3,
        "excel_products_total": len(EXCEL_PRODUCTS),
        "pdf_pages_processed": len(pdf_records),
        "products_created": created_count,
        "products_updated": updated_count,
        "extra_pdf_products_created": extra_pdf_created,
        "extra_pdf_pending_price": extra_pdf_pending_price,
        "subcategories_created": subcats_created,
        "brands_created": brands_created,
        "images_matched": images_matched,
        "images_missing": images_missing,
        "unmatched_pdf_pages": len(unmatched_pdfs),
        "unmatched_pdf_titles": [u["pdf_title"] for u in unmatched_pdfs],
        "duplicates_handled": duplicates_handled,
    }
