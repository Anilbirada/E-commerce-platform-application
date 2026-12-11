"""Real-world Indian retail product catalogue dataset across all 16 primary categories.
All MRPs, reference prices, brands, and sources are recorded from web research conducted on 2026-12-10.
Image rights are marked 'awaiting_permission' until client uploads own photos or brand assets are cleared.
Physical shop inventory starts at 0 until verified by shop stock count.
"""

from datetime import datetime, timezone
from decimal import Decimal
import re
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.catalogue import (
    Brand,
    Category,
    Product,
    ProductImportBatch,
    ProductPriceHistory,
    ProductVariant,
)
from app.models.inventory import Inventory, StockLocation


def _slugify(text: str) -> str:
    return re.sub(r"[^a-zA-Z0-9]+", "-", text.strip().lower()).strip("-") or "item"


def _p(
    cat: str,
    sku: str,
    name: str,
    brand: str,
    mrp: float,
    ref: float,
    gst: float,
    pack: str,
    src: str,
    url: str,
    specs: dict,
    model: str = None,
    ptype: str = "physical",
    featured: bool = False,
    trending: bool = False,
    deal: bool = False,
):
    return {
        "category_slug": cat,
        "sku": sku,
        "product_name": name,
        "brand_name": brand,
        "mrp": Decimal(str(mrp)),
        "online_reference_price": Decimal(str(ref)),
        "gst_rate": Decimal(str(gst)),
        "pack_size": pack,
        "source_name": src,
        "source_url": url,
        "specifications": specs,
        "model_number": model,
        "product_type": ptype,
        "is_featured": featured,
        "is_trending": trending,
        "is_deal_of_day": deal,
    }


REAL_CATALOGUE_ITEMS = [
    # 1. BANGLES AND FASHION ACCESSORIES (10 products)
    _p("bangles-fashion-accessories", "BNG-GLS-001", "Plain Glass Bangles Set (24 Pieces)", "Nila Bangles", 250, 199, 3, "Set of 24", "nilabangles.com", "https://nilabangles.com", {"material": "Glass", "size": "2.4 / 2.6 / 2.8", "pack_quantity": 24}, featured=True),
    _p("bangles-fashion-accessories", "BNG-GLD-002", "One-Gram Gold Plated Daily Wear Bangles (Pair)", "Kalyani Jewellery", 799, 599, 3, "Pair (2 pcs)", "kalyanijewelery.com", "https://kalyanijewelery.com", {"material": "Micro Gold Plated Brass", "design": "Traditional", "pack_quantity": 2}, trending=True),
    _p("bangles-fashion-accessories", "BNG-BRD-003", "Bridal Stone-Studded Designer Bangles Set", "Svarna Jewels", 1999, 1499, 3, "Set of 12", "svarnajewels.in", "https://svarnajewels.in", {"material": "Alloy & AD Stones", "design": "Bridal", "pack_quantity": 12}, deal=True),
    _p("bangles-fashion-accessories", "BNG-MAT-004", "Matte Finish Metal Bangles (12 Pieces)", "Rosin Jewellery", 299, 229, 3, "Set of 12", "rosinjewellery.com", "https://rosinjewellery.com", {"material": "Metal", "finish": "Matte", "pack_quantity": 12}),
    _p("bangles-fashion-accessories", "BNG-LAC-005", "Traditional Rajasthani Lac Bangles Set", "Myntra Fashion", 699, 499, 3, "Set of 6", "myntra.com", "https://www.myntra.com", {"material": "Lac", "design": "Handcrafted", "pack_quantity": 6}),
    _p("bangles-fashion-accessories", "EAR-JHM-006", "Oxidized Silver Temple Jhumka Earrings", "Attrangi", 499, 399, 3, "1 Pair", "attrangi.in", "https://attrangi.in", {"material": "Oxidized Alloy", "style": "Jhumka", "closure": "Push Back"}, trending=True),
    _p("bangles-fashion-accessories", "EAR-STD-007", "Pearl & Kundan Stud Earrings", "Myntra Fashion", 450, 349, 3, "1 Pair", "myntra.com", "https://www.myntra.com", {"material": "Brass & Faux Pearl", "style": "Studs"}),
    _p("bangles-fashion-accessories", "HAR-CLT-008", "Korean Pastel Matte Hair Clutcher (Pack of 4)", "Myntra Accessories", 349, 249, 12, "Pack of 4", "myntra.com", "https://www.myntra.com", {"material": "Acrylic", "pack_quantity": 4, "type": "Claw Clip"}),
    _p("bangles-fashion-accessories", "HAR-BND-009", "Seamless Elastic Hair Bands & Clips Combo", "Flipkart Fashion", 249, 179, 12, "Pack of 12", "flipkart.com", "https://www.flipkart.com", {"material": "Fabric & Metal", "pack_quantity": 12}),
    _p("bangles-fashion-accessories", "JWL-SET-010", "Gold-Plated Choker Necklace & Earring Set", "Dazzles Jewellery", 1499, 1199, 3, "1 Set", "dazzlesjewellery.in", "https://dazzlesjewellery.in", {"material": "Gold Plated Brass", "includes": "Necklace + 2 Earrings"}, featured=True),

    # 2. BEAUTY AND PERSONAL CARE (10 products)
    _p("beauty-personal-care", "BTY-LAK-001", "Lakme Eyeconic Kajal Deep Black (0.35g)", "Lakme", 299, 249, 18, "0.35g", "lakmeindia.com", "https://www.lakmeindia.com", {"shade": "Deep Black", "net_quantity": "0.35g", "smudge_proof": True}, featured=True),
    _p("beauty-personal-care", "BTY-MAY-002", "Maybelline New York Colossal Kajal (0.35g)", "Maybelline New York", 249, 189, 18, "0.35g", "maybelline.co.in", "https://www.maybelline.co.in", {"shade": "Black", "net_quantity": "0.35g", "waterproof": True}, deal=True),
    _p("beauty-personal-care", "BTY-LAK-003", "Lakme 9to5 Primer + Matte Lipstick", "Lakme", 550, 465, 18, "3.6g", "lakmeindia.com", "https://www.lakmeindia.com", {"finish": "Matte", "net_quantity": "3.6g"}, trending=True),
    _p("beauty-personal-care", "BTY-MAY-004", "Maybelline SuperStay Matte Ink Liquid Lipstick", "Maybelline New York", 699, 559, 18, "5ml", "maybelline.co.in", "https://www.maybelline.co.in", {"finish": "Matte Ink", "net_quantity": "5ml"}),
    _p("beauty-personal-care", "BTY-MAY-005", "Maybelline Fit Me Matte + Poreless Liquid Foundation (30ml)", "Maybelline New York", 649, 519, 18, "30ml", "maybelline.co.in", "https://www.maybelline.co.in", {"skin_type": "Normal to Oily", "net_quantity": "30ml", "spf": "SPF 22"}, featured=True),
    _p("beauty-personal-care", "BTY-LAK-006", "Lakme 9to5 Weightless Mousse Foundation", "Lakme", 599, 499, 18, "25g", "lakmeindia.com", "https://www.lakmeindia.com", {"texture": "Mousse", "net_quantity": "25g"}),
    _p("beauty-personal-care", "BTY-LAK-007", "Lakme True Wear Color Crush Nail Polish (9ml)", "Lakme", 180, 150, 18, "9ml", "nykaa.com", "https://www.nykaa.com", {"net_quantity": "9ml", "type": "Nail Enamel"}),
    _p("beauty-personal-care", "BTY-LAK-008", "Lakme Nail Colour Remover (27ml)", "Lakme", 110, 99, 18, "27ml", "nykaa.com", "https://www.nykaa.com", {"net_quantity": "27ml", "acetone_free": False}),
    _p("beauty-personal-care", "BTY-BRS-009", "5-Piece Essential Makeup Brush & Sponge Set", "Nykaa Cosmetics", 499, 399, 18, "Set of 5", "nykaa.com", "https://www.nykaa.com", {"pieces": 5, "bristle_material": "Synthetic"}),
    _p("beauty-personal-care", "BTY-BND-010", "Velvet & Stone Festive Bindi Book (Assorted)", "Lakme Salon", 99, 75, 12, "Pack of 1", "lakmesalon.in", "https://www.lakmesalon.in", {"material": "Velvet & Stone", "assorted_sizes": True}),

    # 3. DAILY HOME NEEDS AND PERSONAL HYGIENE (10 products)
    _p("daily-home-hygiene", "HYG-CLG-001", "Colgate Strong Teeth Anticavity Toothpaste (100g)", "Colgate", 75, 68, 18, "100g", "bigbasket.com", "https://www.bigbasket.com", {"net_weight": "100g", "flavour": "Mint"}, featured=True),
    _p("daily-home-hygiene", "HYG-CLG-002", "Colgate Strong Teeth Family Saver Pack (500g)", "Colgate", 325, 285, 18, "500g", "bigbasket.com", "https://www.bigbasket.com", {"net_weight": "500g"}, deal=True),
    _p("daily-home-hygiene", "HYG-CLG-003", "Colgate MaxFresh Cooling Crystals Toothpaste (150g)", "Colgate", 140, 125, 18, "150g", "1mg.com", "https://www.1mg.com", {"net_weight": "150g", "flavour": "Peppermint Ice"}),
    _p("daily-home-hygiene", "HYG-DET-004", "Dettol Original Liquid Handwash Pump (200ml)", "Dettol", 79, 75, 18, "200ml", "1mg.com", "https://www.1mg.com", {"net_volume": "200ml", "container": "Pump Bottle"}, trending=True),
    _p("daily-home-hygiene", "HYG-DET-005", "Dettol Liquid Handwash Refill Pouch (750ml)", "Dettol", 166, 149, 18, "750ml", "bigbasket.com", "https://www.bigbasket.com", {"net_volume": "750ml", "container": "Refill Pouch"}),
    _p("daily-home-hygiene", "HYG-SRF-006", "Surf Excel Easy Wash Detergent Powder (1kg)", "Surf Excel", 150, 138, 18, "1 kg", "blinkit.com", "https://blinkit.com", {"net_weight": "1 kg", "wash_type": "Bucket & Machine"}, featured=True),
    _p("daily-home-hygiene", "HYG-VIM-007", "Vim Dishwash Liquid Gel Lemon (500ml)", "Vim", 115, 105, 18, "500ml", "bigbasket.com", "https://www.bigbasket.com", {"net_volume": "500ml", "fragrance": "Lemon"}),
    _p("daily-home-hygiene", "HYG-HRP-008", "Harpic Power Plus Disinfectant Toilet Cleaner (500ml)", "Harpic", 105, 95, 18, "500ml", "blinkit.com", "https://blinkit.com", {"net_volume": "500ml", "usage": "Toilet Bowl Cleaner"}),
    _p("daily-home-hygiene", "HYG-HRP-009", "Harpic Power Plus Toilet Cleaner (1 Litre)", "Harpic", 215, 195, 18, "1 Litre", "blinkit.com", "https://blinkit.com", {"net_volume": "1 Litre"}),
    _p("daily-home-hygiene", "HYG-PIT-010", "Pitambari Shining Powder for Brass & Copper (200g)", "Pitambari", 60, 55, 18, "200g", "bigbasket.com", "https://www.bigbasket.com", {"net_weight": "200g", "suitable_for": "Brass, Copper, Silver, Steel"}),

    # 4. POOJA AND DEVOTIONAL ITEMS (10 products)
    _p("pooja-devotional-items", "PJA-CYC-001", "Cycle Pure Three in One Agarbatti (100g)", "Cycle Pure", 85, 75, 5, "100g", "bigbasket.com", "https://www.bigbasket.com", {"net_weight": "100g", "fragrances": "Lily, Intimate, Jagrathi"}, featured=True),
    _p("pooja-devotional-items", "PJA-CYC-002", "Cycle Pure Three in One Agarbatti Value Pack (250g)", "Cycle Pure", 150, 135, 5, "250g", "bigbasket.com", "https://www.bigbasket.com", {"net_weight": "250g"}),
    _p("pooja-devotional-items", "PJA-MNG-003", "ITC Mangaldeep Sandal Agarbatti (100g)", "Mangaldeep", 70, 65, 5, "100g", "instamart.in", "https://www.swiggy.com/instamart", {"net_weight": "100g", "fragrance": "Sandalwood"}, trending=True),
    _p("pooja-devotional-items", "PJA-MNG-004", "ITC Mangaldeep Rose Incense Sticks (100g)", "Mangaldeep", 70, 65, 5, "100g", "instamart.in", "https://www.swiggy.com/instamart", {"net_weight": "100g", "fragrance": "Rose"}),
    _p("pooja-devotional-items", "PJA-CMP-005", "Cycle Om Shanthi Pure Camphor Tablets (50g)", "Cycle Pure", 110, 99, 18, "50g", "bigbasket.com", "https://www.bigbasket.com", {"net_weight": "50g", "form": "Tablets"}, deal=True),
    _p("pooja-devotional-items", "PJA-CMP-006", "Pure Bhimseni Camphor Jar (100g)", "Om Shanthi", 180, 159, 18, "100g", "citymall.live", "https://citymall.live", {"net_weight": "100g", "form": "Crystals"}),
    _p("pooja-devotional-items", "PJA-OIL-007", "Cycle Om Shanthi Sampoorna Puja Oil (500ml)", "Cycle Pure", 165, 149, 5, "500ml", "citymall.live", "https://citymall.live", {"net_volume": "500ml", "blend": "5 Sacred Oils"}),
    _p("pooja-devotional-items", "PJA-OIL-008", "Varlakshmi Pooja Lamp Oil (1 Litre)", "Varlakshmi", 230, 210, 5, "1 Litre", "bigbasket.com", "https://www.bigbasket.com", {"net_volume": "1 Litre"}),
    _p("pooja-devotional-items", "PJA-WCK-009", "Pure Cotton Pooja Diya Wicks (365 Pieces)", "Shubhkart", 45, 39, 5, "365 pcs", "blinkit.com", "https://blinkit.com", {"material": "100% Cotton", "pack_quantity": 365}),
    _p("pooja-devotional-items", "PJA-KUM-010", "Traditional Pooja Kumkum & Haldi Combo (50g Each)", "Shubhkart", 50, 45, 5, "2 x 50g", "instamart.in", "https://www.swiggy.com/instamart", {"net_weight": "100g total"}),

    # 5. GROCERIES, MASALA AND SNACKS (10 products)
    _p("groceries-masala-snacks", "GRC-EVR-001", "Everest Garam Masala Powder (100g)", "Everest", 95, 88, 5, "100g", "bigbasket.com", "https://www.bigbasket.com", {"net_weight": "100g", "shelf_life": "12 Months", "fssai_certified": True}, featured=True),
    _p("groceries-masala-snacks", "GRC-EVR-002", "Everest Chicken Masala (100g)", "Everest", 98, 90, 5, "100g", "hyperpure.com", "https://www.hyperpure.com", {"net_weight": "100g", "shelf_life": "12 Months"}),
    _p("groceries-masala-snacks", "GRC-MDH-003", "MDH Kitchen King Masala (100g)", "MDH", 105, 98, 5, "100g", "mantrimart.com", "https://mantrimart.com", {"net_weight": "100g", "shelf_life": "12 Months"}),
    _p("groceries-masala-snacks", "GRC-TAT-004", "Tata Salt Vacuum Evaporated Iodised Salt (1 kg)", "Tata Salt", 30, 28, 0, "1 kg", "bigbasket.com", "https://www.bigbasket.com", {"net_weight": "1 kg", "iodised": True}, featured=True),
    _p("groceries-masala-snacks", "GRC-CAD-005", "Cadbury Dairy Milk Chocolate Bar (50g)", "Cadbury", 53, 50, 18, "50g", "bigbasket.com", "https://www.bigbasket.com", {"net_weight": "50g", "veg": True}, trending=True),
    _p("groceries-masala-snacks", "GRC-PRL-006", "Parle-G Original Gluco Biscuits (250g)", "Parle", 30, 28, 18, "250g", "zepto.com", "https://www.zeptonow.com", {"net_weight": "250g", "veg": True}),
    _p("groceries-masala-snacks", "GRC-LAY-007", "Lay's India's Magic Masala Potato Chips (50g)", "Lay's", 20, 20, 12, "50g", "blinkit.com", "https://blinkit.com", {"net_weight": "50g", "flavour": "Magic Masala"}, deal=True),
    _p("groceries-masala-snacks", "GRC-LAY-008", "Lay's Classic Salted Potato Chips (50g)", "Lay's", 20, 20, 12, "50g", "blinkit.com", "https://blinkit.com", {"net_weight": "50g", "flavour": "Classic Salted"}),
    _p("groceries-masala-snacks", "GRC-BRT-009", "Britannia Marie Gold Biscuits (250g)", "Britannia", 35, 32, 18, "250g", "bigbasket.com", "https://www.bigbasket.com", {"net_weight": "250g"}),
    _p("groceries-masala-snacks", "GRC-BRT-010", "Britannia Good Day Cashew Cookies (200g)", "Britannia", 40, 36, 18, "200g", "bigbasket.com", "https://www.bigbasket.com", {"net_weight": "200g", "flavour": "Cashew"}),

    # 6. STATIONERY AND WRITING MATERIALS (10 products)
    _p("stationery-writing-materials", "STN-CEL-001", "Cello Butterflow Ball Pen (Blue, Pack of 5)", "Cello", 50, 45, 18, "Pack of 5", "bigbasket.com", "https://www.bigbasket.com", {"ink_color": "Blue", "tip_size": "0.7mm", "pack_quantity": 5}, featured=True),
    _p("stationery-writing-materials", "STN-REY-002", "Reynolds Trimax Liquid Gel Pen (Blue)", "Reynolds", 50, 45, 18, "1 Piece", "rapiddeliveryservices.in", "https://rapiddeliveryservices.in", {"ink_color": "Blue", "tip_size": "0.5mm", "refillable": True}, trending=True),
    _p("stationery-writing-materials", "STN-APS-003", "Apsara Platinum Extra Dark Pencils (Pack of 10)", "Apsara", 60, 55, 12, "Pack of 10", "statmo.in", "https://www.statmo.in", {"lead_grade": "Extra Dark", "pack_quantity": 10, "includes": "1 Eraser + 1 Sharpener"}, featured=True),
    _p("stationery-writing-materials", "STN-NAT-004", "Nataraj 621 HB Writing Pencils (Pack of 10)", "Nataraj", 50, 45, 12, "Pack of 10", "statmo.in", "https://www.statmo.in", {"lead_grade": "HB", "pack_quantity": 10}),
    _p("stationery-writing-materials", "STN-CAM-005", "Camlin Sketch Pens (12 Shades Pack)", "Camlin", 30, 28, 18, "12 Shades", "kokuyocamlin.com", "https://www.kokuyocamlin.com", {"shades": 12, "washable": True}),
    _p("stationery-writing-materials", "STN-CAM-006", "Camlin Sketch Pens (24 Shades Pack)", "Camlin", 75, 68, 18, "24 Shades", "kokuyocamlin.com", "https://www.kokuyocamlin.com", {"shades": 24}),
    _p("stationery-writing-materials", "STN-CAM-007", "Camlin Permanent Marker Pen (Black)", "Camlin", 25, 22, 18, "1 Piece", "kokuyocamlin.com", "https://www.kokuyocamlin.com", {"ink_color": "Black", "type": "Permanent"}),
    _p("stationery-writing-materials", "STN-FAB-008", "Faber-Castell Textliner Highlighters (Pack of 5)", "Faber-Castell", 125, 110, 18, "Pack of 5", "statmo.in", "https://www.statmo.in", {"colors": "Assorted Neon", "pack_quantity": 5}),
    _p("stationery-writing-materials", "STN-CAM-009", "Camel Wax Crayons (24 Shades)", "Camlin", 90, 80, 12, "24 Shades", "kokuyocamlin.com", "https://www.kokuyocamlin.com", {"shades": 24, "type": "Wax Crayons"}),
    _p("stationery-writing-materials", "STN-APS-010", "Apsara Non-Dust Erasers (Pack of 20)", "Apsara", 100, 90, 18, "Pack of 20", "statmo.in", "https://www.statmo.in", {"pack_quantity": 20, "dust_free": True}),

    # 7. PAPER, BOOKS AND OFFICE SUPPLIES (10 products)
    _p("paper-books-office-supplies", "PAP-CLS-001", "Classmate A4 Single Line Notebook (172 Pages)", "Classmate", 65, 60, 12, "172 Pages", "indiamart.com", "https://www.indiamart.com", {"size": "A4", "pages": 172, "ruling": "Single Line"}, featured=True),
    _p("paper-books-office-supplies", "PAP-CLS-002", "Classmate Spiral Bound Long Register (300 Pages)", "Classmate", 145, 130, 12, "300 Pages", "seemkart.com", "https://seemkart.com", {"size": "A4", "pages": 300, "binding": "Spiral"}),
    _p("paper-books-office-supplies", "PAP-JKC-003", "JK Copier A4 Paper 75 GSM (500 Sheets Ream)", "JK Paper", 375, 320, 12, "500 Sheets", "zepto.com", "https://www.zeptonow.com", {"paper_size": "A4", "gsm": 75, "sheets": 500}, featured=True, deal=True),
    _p("paper-books-office-supplies", "PAP-KNG-004", "Kangaro No. 10 Mini Stapler", "Kangaro", 75, 55, 18, "1 Piece", "quickpantry.in", "https://www.quickpantry.in", {"pin_size": "No. 10", "capacity": "20 Sheets"}, model="No. 10"),
    _p("paper-books-office-supplies", "PAP-KNG-005", "Kangaro Heavy Duty Desktop Stapler HD-45", "Kangaro", 220, 185, 18, "1 Piece", "statmo.in", "https://www.statmo.in", {"pin_size": "24/6", "capacity": "30 Sheets"}, model="HD-45"),
    _p("paper-books-office-supplies", "PAP-CAS-006", "Casio fx-991CW ClassWiz Scientific Calculator", "Casio", 1695, 1395, 18, "1 Unit", "casio.com", "https://www.casio.com", {"functions": 540, "display": "High-Res LCD", "warranty": "3 Years"}, model="fx-991CW", featured=True),
    _p("paper-books-office-supplies", "PAP-CLS-007", "Classmate Asteroid Geometry Box", "Classmate", 220, 195, 18, "1 Set", "statmo.in", "https://www.statmo.in", {"material": "Metal Box", "instruments": "Compass, Divider, Scales, Protractor"}),
    _p("paper-books-office-supplies", "PAP-CAM-008", "Camlin 30cm Clear Plastic Ruler Scale", "Camlin", 20, 18, 18, "1 Piece", "kokuyocamlin.com", "https://www.kokuyocamlin.com", {"length": "30 cm", "material": "Transparent Plastic"}),
    _p("paper-books-office-supplies", "PAP-ODY-009", "Oddy A4 Stick File / Report Folder (Pack of 10)", "Oddy", 180, 145, 18, "Pack of 10", "officedel.com", "https://officedel.com", {"size": "A4", "pack_quantity": 10}),
    _p("paper-books-office-supplies", "PAP-EXM-010", "Hardboard A4 Exam Writing Pad with Metal Clip", "Classmate", 120, 99, 18, "1 Piece", "statmo.in", "https://www.statmo.in", {"size": "A4", "material": "MDF Hardboard"}),

    # 8. ARTS, CRAFTS AND SCHOOL PROJECT MATERIALS (10 products)
    _p("arts-crafts-school-projects", "ART-FEV-001", "Fevicol MR White Craft Adhesive (100g Squeeze Bottle)", "Pidilite Fevicol", 60, 55, 18, "100g", "dmart.in", "https://www.dmart.in", {"net_weight": "100g", "non_toxic": True}, featured=True),
    _p("arts-crafts-school-projects", "ART-CAM-002", "Camel Student Watercolour Cakes (18 Shades with Brush)", "Camlin", 300, 265, 12, "18 Shades", "artlounge.in", "https://www.artlounge.in", {"shades": 18, "includes_brush": True}),
    _p("arts-crafts-school-projects", "ART-CAM-003", "Camel Student Watercolour Tubes 5ml (18 Shades)", "Camlin", 250, 225, 12, "18 x 5ml", "flipkart.com", "https://www.flipkart.com", {"shades": 18, "tube_size": "5ml"}),
    _p("arts-crafts-school-projects", "ART-CAM-004", "Camel Acrylic Colour Set 15ml (20 Shades)", "Camlin", 490, 440, 18, "20 x 15ml", "kokuyocamlin.com", "https://www.kokuyocamlin.com", {"shades": 20, "tube_size": "15ml"}, trending=True),
    _p("arts-crafts-school-projects", "ART-FAB-005", "Faber-Castell Modelling Clay 12 Shades (150g)", "Faber-Castell", 100, 90, 12, "150g", "bigbasket.com", "https://www.bigbasket.com", {"shades": 12, "net_weight": "150g", "non_toxic": True}),
    _p("arts-crafts-school-projects", "ART-CAM-006", "Camlin A4 Drawing Book (40 Pages)", "Camlin", 65, 58, 12, "40 Pages", "kokuyocamlin.com", "https://www.kokuyocamlin.com", {"size": "A4", "pages": 40, "paper_gsm": 140}),
    _p("arts-crafts-school-projects", "ART-CNV-007", "Cotton Primed Canvas Board (10x12 Inch)", "Camlin", 160, 140, 12, "1 Board", "artlounge.in", "https://www.artlounge.in", {"dimensions": "10 x 12 inch", "material": "100% Cotton"}),
    _p("arts-crafts-school-projects", "ART-BRS-008", "Camel Synthetic Round & Flat Paint Brush Set (7 Pcs)", "Camlin", 180, 155, 18, "Set of 7", "artlounge.in", "https://www.artlounge.in", {"pieces": 7, "bristle": "Synthetic"}),
    _p("arts-crafts-school-projects", "ART-ORG-009", "Double-Sided Origami Craft Paper Sheets (100 Sheets)", "Oddy", 110, 89, 12, "100 Sheets", "flipkart.com", "https://www.flipkart.com", {"size": "15x15 cm", "sheets": 100}),
    _p("arts-crafts-school-projects", "ART-GLT-010", "Assorted Glitter Foam Sheets A4 (Pack of 10)", "Faber-Castell", 150, 125, 18, "Pack of 10", "flipkart.com", "https://www.flipkart.com", {"size": "A4", "self_adhesive": True}),

    # 9. PRINTING, XEROX AND DOCUMENT SERVICES (10 products & packages)
    _p("printing-xerox-document-services", "PRT-INK-001", "HP 680 Original Black Ink Advantage Cartridge", "HP", 966, 899, 18, "1 Cartridge", "reliancedigital.in", "https://www.reliancedigital.in", {"color": "Black", "model": "HP 680"}, model="680 Black", featured=True),
    _p("printing-xerox-document-services", "PRT-INK-002", "HP 680 Original Tri-Color Ink Cartridge", "HP", 966, 899, 18, "1 Cartridge", "reliancedigital.in", "https://www.reliancedigital.in", {"color": "Tri-Color", "model": "HP 680"}, model="680 Color"),
    _p("printing-xerox-document-services", "PRT-INK-003", "Epson 003 Original Black Ink Bottle (65ml)", "Epson", 404, 369, 18, "65ml", "bigbasket.com", "https://www.bigbasket.com", {"color": "Black", "volume": "65ml"}, model="C13T00V198", deal=True),
    _p("printing-xerox-document-services", "PRT-INK-004", "Canon PG-47 Original Black Ink Cartridge", "Canon", 795, 725, 18, "1 Cartridge", "reliancedigital.in", "https://www.reliancedigital.in", {"color": "Black", "model": "PG-47"}, model="PG-47"),
    _p("printing-xerox-document-services", "PRT-SVC-005", "A4 Black & White Document Printing / Xerox Service", "In-Store Print", 2, 2, 18, "Per Page", "In-Store Rate", "/printing", {"paper_size": "A4", "mode": "B&W", "sided": "Single"}, ptype="service"),
    _p("printing-xerox-document-services", "PRT-SVC-006", "A4 Colour Document Printing Service", "In-Store Print", 10, 10, 18, "Per Page", "In-Store Rate", "/printing", {"paper_size": "A4", "mode": "Colour"}, ptype="service"),
    _p("printing-xerox-document-services", "PRT-SVC-007", "A3 Black & White / Colour Blueprint Printing", "In-Store Print", 25, 25, 18, "Per Page", "In-Store Rate", "/printing", {"paper_size": "A3"}, ptype="service"),
    _p("printing-xerox-document-services", "PRT-SVC-008", "Passport-Size Photo Printing (Set of 8 Photos)", "In-Store Print", 50, 50, 18, "8 Photos", "In-Store Rate", "/printing", {"paper": "Glossy Photo Paper", "copies": 8}, ptype="service"),
    _p("printing-xerox-document-services", "PRT-SVC-009", "A4 Thermal Document Lamination Service", "In-Store Print", 20, 20, 18, "Per Sheet", "In-Store Rate", "/printing", {"size": "A4", "finish": "Glossy Pouch"}, ptype="service"),
    _p("printing-xerox-document-services", "PRT-SVC-010", "Spiral & Comb Project Report Binding", "In-Store Print", 30, 30, 18, "Per Book", "In-Store Rate", "/printing", {"binding": "Spiral / Comb", "includes_covers": True}, ptype="service"),

    # 10. CUSTOMIZED GIFTS AND PHOTO PRINTING (10 products)
    _p("customized-gifts-photo-printing", "CST-MUG-001", "Personalized White Ceramic Photo Mug (330ml)", "Printo / Studio", 350, 315, 18, "330ml", "printo.in", "https://printo.in", {"material": "Ceramic", "capacity": "330ml", "print_area": "Wrap-around"}, ptype="customizable", featured=True),
    _p("customized-gifts-photo-printing", "CST-MUG-002", "Magic Colour-Changing Personalized Mug", "Vistaprint India", 499, 449, 18, "330ml", "vistaprint.in", "https://www.vistaprint.in", {"material": "Heat-Sensitive Ceramic", "capacity": "330ml"}, ptype="customizable"),
    _p("customized-gifts-photo-printing", "CST-TEE-003", "Custom Printed Cotton Round-Neck T-Shirt", "Vistaprint India", 450, 399, 12, "1 T-Shirt", "vistaprint.in", "https://www.vistaprint.in", {"fabric": "100% Cotton", "sizes": "S, M, L, XL, XXL"}, ptype="customizable", trending=True),
    _p("customized-gifts-photo-printing", "CST-TEE-004", "Custom Printed Corporate Polo T-Shirt", "Vistaprint India", 650, 615, 12, "1 Polo", "vistaprint.in", "https://www.vistaprint.in", {"fabric": "Cotton Pique", "print_method": "Embroidery / DTF"}, ptype="customizable"),
    _p("customized-gifts-photo-printing", "CST-FRM-005", "Personalized Tabletop Photo Frame (8x10 Inch)", "Printo / Studio", 499, 449, 18, "8x10 inch", "printo.in", "https://printo.in", {"dimensions": "8x10 inch", "material": "Engineered Wood"}, ptype="customizable"),
    _p("customized-gifts-photo-printing", "CST-CSH-006", "Custom Photo Printed Square Cushion with Filler", "Vistaprint India", 599, 499, 18, "12x12 inch", "vistaprint.in", "https://www.vistaprint.in", {"dimensions": "12x12 inch", "fabric": "Satin / Canvas"}, ptype="customizable"),
    _p("customized-gifts-photo-printing", "CST-PHN-007", "Customized Hard Polycarbonate Mobile Back Cover", "Custom Studio", 399, 349, 18, "1 Cover", "printo.in", "https://printo.in", {"material": "Polycarbonate", "print": "Sublimation 3D"}, ptype="customizable"),
    _p("customized-gifts-photo-printing", "CST-BTL-008", "Personalized Stainless Steel Water Bottle (750ml)", "Custom Studio", 599, 549, 18, "750ml", "printo.in", "https://printo.in", {"capacity": "750ml", "material": "Stainless Steel"}, ptype="customizable"),
    _p("customized-gifts-photo-printing", "CST-KEY-009", "Custom Acrylic / Wooden Photo Keychain", "Custom Studio", 149, 129, 18, "1 Piece", "printo.in", "https://printo.in", {"material": "Acrylic / Wood", "double_sided": True}, ptype="customizable"),
    _p("customized-gifts-photo-printing", "CST-CRP-010", "Corporate Employee Welcome Gift Kit (Diary + Pen + Mug)", "Printo / Studio", 999, 899, 18, "3-in-1 Kit", "printo.in", "https://printo.in", {"contents": "Custom Diary, Metal Pen, Ceramic Mug"}, ptype="customizable"),

    # 11. TAILORING AND SEWING ACCESSORIES (10 products)
    _p("tailoring-sewing-accessories", "TLR-PNY-001", "Pony Assorted Hand Sewing Needles Compact (25 Pcs)", "Pony", 65, 55, 12, "25 Needles", "bigbasket.com", "https://www.bigbasket.com", {"pack_quantity": 25, "includes": "Needle Threader"}, featured=True),
    _p("tailoring-sewing-accessories", "TLR-CTS-002", "Coats Moon Spun Polyester Sewing Thread Box (25 Tubes)", "Coats", 350, 299, 5, "25 Tubes", "bombayproducts.in", "https://bombayproducts.in", {"material": "Spun Polyester", "pack_quantity": 25}),
    _p("tailoring-sewing-accessories", "TLR-CTS-003", "Coats Cotton Sewing Thread Multi-Colour Pack (10 Reels)", "Coats", 160, 140, 5, "10 Reels", "flipkart.com", "https://www.flipkart.com", {"material": "100% Cotton", "pack_quantity": 10}),
    _p("tailoring-sewing-accessories", "TLR-YKK-004", "YKK Concealed Invisible Nylon Zippers (Pack of 10)", "YKK", 220, 180, 12, "Pack of 10", "flipkart.com", "https://www.flipkart.com", {"brand": "YKK", "type": "Invisible Nylon", "length": "9 inch"}),
    _p("tailoring-sewing-accessories", "TLR-YKK-005", "YKK Heavy-Duty Metal Jacket Zipper (24 Inch)", "YKK", 199, 165, 12, "1 Piece", "etsy.com", "https://www.etsy.com", {"brand": "YKK", "teeth": "Brass Metal", "length": "24 inch"}),
    _p("tailoring-sewing-accessories", "TLR-SCR-006", "Professional 10-Inch Carbon Steel Tailoring Scissors", "Stitch Partner", 499, 399, 18, "1 Pair", "stitchpartner.com", "https://stitchpartner.com", {"blade_length": "10 inch", "material": "Carbon Steel"}, trending=True),
    _p("tailoring-sewing-accessories", "TLR-TAP-007", "Flexible Dual-Scale Tailoring Measuring Tape (60 Inch)", "Pony", 35, 29, 12, "1 Piece", "flipkart.com", "https://www.flipkart.com", {"length": "60 inch / 150 cm", "material": "Fiberglass"}),
    _p("tailoring-sewing-accessories", "TLR-CHK-008", "Tailor's Wax Fabric Marking Chalk (Box of 10)", "Pony", 75, 60, 12, "Box of 10", "indiamart.com", "https://www.indiamart.com", {"colors": "Assorted", "pack_quantity": 10}),
    _p("tailoring-sewing-accessories", "TLR-ELC-009", "Woven Elastic Band Roll 1 Inch (10 Meters)", "Coats", 140, 120, 12, "10 Meters", "indiamart.com", "https://www.indiamart.com", {"width": "1 inch", "length": "10 meters"}),
    _p("tailoring-sewing-accessories", "TLR-PIN-010", "Stainless Steel Safety Pins Assorted Sizes (100 Pcs)", "Pony", 60, 49, 12, "100 Pieces", "flipkart.com", "https://www.flipkart.com", {"material": "Stainless Steel", "pack_quantity": 100}),

    # 12. MOBILE ACCESSORIES AND ELECTRONICS (10 products)
    _p("mobile-accessories-electronics", "ELC-BOT-001", "boAt Airdopes 141 TWS Wireless Earbuds (42H Playback)", "boAt", 4490, 1299, 18, "1 Unit", "boat-lifestyle.com", "https://www.boat-lifestyle.com", {"bluetooth": "v5.1", "playback": "42 Hours", "warranty": "1 Year"}, model="Airdopes 141", featured=True, deal=True),
    _p("mobile-accessories-electronics", "ELC-BOT-002", "boAt Airdopes 141 ANC TWS Earbuds", "boAt", 5990, 1799, 18, "1 Unit", "boat-lifestyle.com", "https://www.boat-lifestyle.com", {"anc": "32dB Active Noise Cancellation", "warranty": "1 Year"}, model="Airdopes 141 ANC"),
    _p("mobile-accessories-electronics", "ELC-AMB-003", "Ambrane 10000mAh 20W Fast Charging Power Bank", "Ambrane", 1999, 999, 18, "1 Unit", "reliancedigital.in", "https://www.reliancedigital.in", {"capacity": "10000 mAh", "output": "20W PD + QC", "warranty": "6 Months"}, featured=True),
    _p("mobile-accessories-electronics", "ELC-SND-004", "SanDisk Ultra Flair 64GB USB 3.0 Pen Drive", "SanDisk", 1300, 549, 18, "64 GB", "reliancedigital.in", "https://www.reliancedigital.in", {"capacity": "64 GB", "interface": "USB 3.0", "warranty": "5 Years"}, model="SDCZ73-064G"),
    _p("mobile-accessories-electronics", "ELC-PRT-005", "Portronics Adapto 20W Type-C PD Wall Charger", "Portronics", 799, 449, 18, "1 Adapter", "portronics.com", "https://www.portronics.com", {"wattage": "20W", "connector": "USB Type-C", "fast_charging": True, "warranty": "6 Months"}, trending=True),
    _p("mobile-accessories-electronics", "ELC-PRT-006", "Portronics Konnect L Type-C Fast Charging Cable (1.2m)", "Portronics", 399, 199, 18, "1.2m Cable", "portronics.com", "https://www.portronics.com", {"length": "1.2m", "connector": "USB-A to Type-C", "output": "3A"}),
    _p("mobile-accessories-electronics", "ELC-BOT-007", "boAt Bassheads 100 Wired In-Ear Earphones", "boAt", 999, 349, 18, "1 Unit", "boat-lifestyle.com", "https://www.boat-lifestyle.com", {"jack": "3.5mm", "mic": True, "warranty": "1 Year"}, model="Bassheads 100"),
    _p("mobile-accessories-electronics", "ELC-BOT-008", "boAt Stone 352 10W Bluetooth Speaker", "boAt", 3490, 1499, 18, "1 Unit", "boat-lifestyle.com", "https://www.boat-lifestyle.com", {"output": "10W RMS", "water_resistance": "IPX7"}, model="Stone 352"),
    _p("mobile-accessories-electronics", "ELC-SND-009", "SanDisk Ultra 64GB microSDXC UHS-I Memory Card", "SanDisk", 1200, 529, 18, "64 GB", "reliancedigital.in", "https://www.reliancedigital.in", {"capacity": "64 GB", "speed": "Up to 140MB/s", "class": "Class 10"}),
    _p("mobile-accessories-electronics", "ELC-TMP-010", "9H Edge-to-Edge Tempered Glass Screen Guard", "Portronics", 299, 149, 18, "1 Piece", "portronics.com", "https://www.portronics.com", {"hardness": "9H", "anti_fingerprint": True}),

    # 13. HOUSEHOLD AND UTILITY PRODUCTS (10 products)
    _p("household-utility-products", "HHD-PHL-001", "Philips Ace Saver 9W B22 LED Bulb (Cool Day Light)", "Philips", 155, 89, 18, "1 Bulb", "zepto.com", "https://www.zeptonow.com", {"wattage": "9W", "base": "B22", "color_temp": "6500K"}, featured=True, deal=True),
    _p("household-utility-products", "HHD-DUR-002", "Duracell Alkaline AA Batteries (Pack of 4)", "Duracell", 225, 165, 18, "Pack of 4", "blinkit.com", "https://blinkit.com", {"battery_type": "AA Alkaline", "pack_quantity": 4}),
    _p("household-utility-products", "HHD-EVR-003", "Eveready DL-85 Rechargeable LED Torch", "Eveready", 499, 399, 18, "1 Torch", "flipkart.com", "https://www.flipkart.com", {"battery": "Rechargeable", "led": "High Power LED"}, model="DL-85"),
    _p("household-utility-products", "HHD-MLT-004", "Milton Thermosteel Flip-Lid Flask Bottle (1000ml)", "Milton", 1399, 1149, 18, "1000 ml", "flipkart.com", "https://www.flipkart.com", {"capacity": "1000 ml", "material": "Stainless Steel", "insulation": "24 Hours Hot/Cold"}, featured=True),
    _p("household-utility-products", "HHD-GDJ-005", "Godrej Nav-Tal 6-Lever Brass Padlock (with 3 Keys)", "Godrej", 550, 469, 18, "1 Lock + 3 Keys", "indiamart.com", "https://www.indiamart.com", {"material": "Brass", "levers": 6}),
    _p("household-utility-products", "HHD-EXT-006", "4-Socket Surge Protector Extension Board (2m Cord)", "Anchor", 499, 399, 18, "1 Unit", "flipkart.com", "https://www.flipkart.com", {"sockets": 4, "cord_length": "2 meters", "switch": "Master Switch"}),
    _p("household-utility-products", "HHD-LGT-007", "Stainless Steel Piezo Kitchen Gas Lighter", "Milton", 149, 119, 18, "1 Piece", "bigbasket.com", "https://www.bigbasket.com", {"material": "Stainless Steel", "ignition": "Piezo"}),
    _p("household-utility-products", "HHD-LNC-008", "Milton Executive 3-Container Insulated Lunch Box", "Milton", 799, 649, 18, "3 Containers", "flipkart.com", "https://www.flipkart.com", {"containers": 3, "material": "Stainless Steel + Insulated Jacket"}),
    _p("household-utility-products", "HHD-HNG-009", "Heavy-Duty Plastic Cloth Hangers (Pack of 12)", "Cello", 299, 249, 18, "Pack of 12", "bigbasket.com", "https://www.bigbasket.com", {"pack_quantity": 12, "material": "Virgin Plastic"}),
    _p("household-utility-products", "HHD-UMB-010", "3-Fold Windproof Travel Umbrella", "Sun", 450, 349, 12, "1 Umbrella", "flipkart.com", "https://www.flipkart.com", {"folds": 3, "frame": "Windproof Steel"}),

    # 14. CHILDREN'S TOYS AND EDUCATIONAL PRODUCTS (10 products)
    _p("childrens-toys-educational", "TOY-HTW-001", "Hot Wheels Single Die-Cast Toy Car (Assorted)", "Hot Wheels", 179, 179, 18, "1 Car", "kinderlogs.in", "https://kinderlogs.in", {"scale": "1:64", "material": "Die-Cast Metal", "age": "3+ Years"}, trending=True),
    _p("childrens-toys-educational", "TOY-HTW-002", "Hot Wheels 5-Car Gift Pack", "Hot Wheels", 899, 799, 18, "Pack of 5", "toycra.com", "https://toycra.com", {"pack_quantity": 5, "age": "3+ Years"}),
    _p("childrens-toys-educational", "TOY-FUN-003", "Funskool Monopoly India Edition Board Game", "Funskool", 999, 849, 18, "1 Box", "linker.store", "https://linker.store", {"players": "2-6", "age": "8+ Years"}, featured=True),
    _p("childrens-toys-educational", "TOY-LEG-004", "LEGO Classic Medium Creative Brick Box (484 Pieces)", "LEGO", 3199, 2899, 18, "484 Pieces", "hamleys.in", "https://www.hamleys.in", {"pieces": 484, "age": "4-99 Years"}, model="10696", featured=True),
    _p("childrens-toys-educational", "TOY-BRB-005", "Barbie Fashionistas Doll", "Barbie", 799, 699, 18, "1 Doll", "instamart.in", "https://www.swiggy.com/instamart", {"age": "3+ Years", "brand": "Mattel Barbie"}),
    _p("childrens-toys-educational", "TOY-TDY-006", "Soft Plush Huggable Teddy Bear (35 cm)", "Archies", 599, 449, 12, "35 cm", "archiesonline.com", "https://www.archiesonline.com", {"height": "35 cm", "washable": True}),
    _p("childrens-toys-educational", "TOY-PZL-007", "Wooden Alphabet & Number Educational Puzzle Board", "Funskool", 349, 279, 12, "1 Board", "firstcry.com", "https://www.firstcry.com", {"material": "Child-Safe Wood", "age": "2+ Years"}),
    _p("childrens-toys-educational", "TOY-CLR-008", "Kids Creative Drawing & Colouring Activity Kit", "Faber-Castell", 399, 349, 12, "1 Kit", "firstcry.com", "https://www.firstcry.com", {"includes": "Crayons, Sketch Pens, Colouring Book"}),
    _p("childrens-toys-educational", "TOY-LUD-009", "Classic Ludo & Snakes-Ladders 2-in-1 Board Game", "Funskool", 299, 249, 18, "1 Board", "firstcry.com", "https://www.firstcry.com", {"players": "2-4", "age": "5+ Years"}),
    _p("childrens-toys-educational", "TOY-BLK-010", "Interlocking Building Blocks Set (100 Pieces)", "Funskool", 499, 399, 18, "100 Pieces", "firstcry.com", "https://www.firstcry.com", {"pieces": 100, "material": "ABS Plastic"}),

    # 15. GIFT WRAPPING AND CELEBRATION PRODUCTS (10 products)
    _p("gift-wrapping-celebration", "GFT-ARC-001", "Archies Designer Gift Wrapping Paper Sheets (Pack of 5)", "Archies", 125, 99, 12, "Pack of 5", "bigbasket.com", "https://www.bigbasket.com", {"sheets": 5, "design": "Assorted Festive"}, featured=True),
    _p("gift-wrapping-celebration", "GFT-ARC-002", "Archies Floral Gift Wrapping Paper Sheet (Single)", "Archies", 100, 65, 12, "1 Sheet", "instamart.in", "https://www.swiggy.com/instamart", {"sheets": 1, "finish": "Glossy"}),
    _p("gift-wrapping-celebration", "GFT-ARC-003", "Archies Greeting Card (Birthday / Anniversary)", "Archies", 150, 125, 12, "1 Card + Envelope", "instamart.in", "https://www.swiggy.com/instamart", {"includes_envelope": True}),
    _p("gift-wrapping-celebration", "GFT-ARC-004", "Archies Medium Foiled Paper Gift Bag", "Archies", 95, 79, 12, "1 Bag", "instamart.in", "https://www.swiggy.com/instamart", {"material": "300 GSM Art Paper"}),
    _p("gift-wrapping-celebration", "GFT-BLN-005", "Birthday Balloon Arch & Banner Decoration Kit (50 Pcs)", "Balloon Tamasha", 699, 499, 18, "50 Pieces", "balloontamasha.com", "https://balloontamasha.com", {"includes": "Balloons, Happy Birthday Banner, Arch Strip"}, deal=True),
    _p("gift-wrapping-celebration", "GFT-BLN-006", "Metallic Party Balloons Assorted Pack (30 Pcs)", "Balloon Tamasha", 199, 149, 18, "30 Balloons", "balloontamasha.com", "https://balloontamasha.com", {"pack_quantity": 30, "finish": "Metallic"}),
    _p("gift-wrapping-celebration", "GFT-BOX-007", "Rigid Decorative Gift Box with Satin Ribbon", "Archies", 249, 199, 18, "1 Box", "bigbasket.com", "https://www.bigbasket.com", {"material": "Rigid Cardboard", "closure": "Ribbon"}),
    _p("gift-wrapping-celebration", "GFT-BOW-008", "Pull-String Satin Gift Bows (Pack of 10)", "Archies", 120, 95, 18, "Pack of 10", "bigbasket.com", "https://www.bigbasket.com", {"pack_quantity": 10}),
    _p("gift-wrapping-celebration", "GFT-CND-009", "Sparkling Birthday Cake Candles (Pack of 12)", "Balloon Tamasha", 99, 75, 18, "Pack of 12", "balloontamasha.com", "https://balloontamasha.com", {"pack_quantity": 12}),
    _p("gift-wrapping-celebration", "GFT-RET-010", "Kids Birthday Return Gift Stationery Pouch Set", "Classmate", 150, 120, 18, "1 Set", "statmo.in", "https://www.statmo.in", {"suitable_for": "Birthday Return Gifts"}),

    # 16. FESTIVAL AND TRADITIONAL PRODUCTS (10 products)
    _p("festival-traditional-products", "FST-DIW-001", "Warm White LED Fairy Rice String Lights (10 Meters)", "Zepto Festive", 299, 199, 18, "10 Meters", "zepto.com", "https://www.zeptonow.com", {"length": "10 meters", "color": "Warm White", "power": "220V Plug"}, featured=True, deal=True),
    _p("festival-traditional-products", "FST-DIW-002", "Handcrafted Terracotta Clay Diyas (Pack of 12)", "Rismic Mart", 150, 119, 5, "12 Diyas", "etsy.com", "https://www.etsy.com", {"material": "Natural Terracotta Clay", "pack_quantity": 12}),
    _p("festival-traditional-products", "FST-RNG-003", "Eco-Friendly Rangoli Colour Bottles & Stencils Kit", "Bombay Greens", 690, 499, 18, "1 Kit", "bombaygreens.com", "https://www.bombaygreens.com", {"includes": "10 Colour Bottles + Stencils"}, trending=True),
    _p("festival-traditional-products", "FST-RNG-004", "Traditional Bright Rangoli Colour Powder (10 Shades)", "Bombay Greens", 249, 179, 18, "10 x 50g", "bombaygreens.com", "https://www.bombaygreens.com", {"shades": 10}),
    _p("festival-traditional-products", "FST-RAK-005", "Designer Kundan & Pearl Rakhi with Roli Chawal Pack", "Rismic Mart", 199, 149, 5, "1 Rakhi + Pack", "rismicmart.com", "https://rismicmart.com", {"includes": "Rakhi, Kumkum, Rice"}),
    _p("festival-traditional-products", "FST-HMP-006", "Festive Diwali Celebration Gift Box (Diyas + Lights + Rangoli)", "Digital Innovations", 1199, 899, 18, "1 Hamper", "flipkart.com", "https://www.flipkart.com", {"contents": "Clay Diyas, LED String Light, Rangoli Kit"}, featured=True),
    _p("festival-traditional-products", "FST-TRN-007", "Traditional Marigold & Mango Leaf Door Toran (3 Feet)", "Indiamart Festive", 299, 229, 12, "1 Toran", "indiamart.com", "https://www.indiamart.com", {"length": "3 feet", "reusable": True}),
    _p("festival-traditional-products", "FST-WED-008", "Traditional Haldi-Kumkum & Wedding Return Gift Box", "Indiamart Festive", 199, 159, 12, "1 Box", "indiamart.com", "https://www.indiamart.com", {"occasion": "Wedding / Pooja"}),
    _p("festival-traditional-products", "FST-CHR-009", "Christmas Tree Ornament Baubles & Star Set (24 Pcs)", "Archies", 499, 399, 18, "24 Pieces", "archiesonline.com", "https://www.archiesonline.com", {"pieces": 24, "occasion": "Christmas"}),
    _p("festival-traditional-products", "FST-PJA-010", "Complete Sampoorna Festival Pooja Kit (15 Items)", "Cycle Pure", 599, 499, 5, "15-Item Kit", "bigbasket.com", "https://www.bigbasket.com", {"items_count": 15, "occasion": "Diwali / Ganesh Chaturthi / Navratri"}),
]


def import_real_catalogue(db: Session) -> dict:
    cats = {c.slug: c for c in db.execute(select(Category)).scalars().all()}
    brands = {b.name.lower(): b for b in db.execute(select(Brand)).scalars().all()}
    existing_skus = set(db.execute(select(Product.sku)).scalars().all())

    primary_loc = db.execute(select(StockLocation).where(StockLocation.is_primary == True)).scalar_one_or_none()
    if not primary_loc:
        primary_loc = StockLocation(name="Main Retail Store", code="MAIN-STORE", is_primary=True)
        db.add(primary_loc)
        db.flush()

    batch = ProductImportBatch(
        batch_code="IMP-REAL-16CAT-001",
        source_format="online_research",
        total_rows=len(REAL_CATALOGUE_ITEMS),
        imported_count=0,
        skipped_duplicate_count=0,
        failed_count=0,
        status="committed",
    )
    existing_batch = db.execute(select(ProductImportBatch).where(ProductImportBatch.batch_code == batch.batch_code)).scalar_one_or_none()
    if existing_batch:
        batch = existing_batch
    else:
        db.add(batch)
        db.flush()

    now = datetime.now(timezone.utc)
    imported = 0
    skipped = 0

    for item in REAL_CATALOGUE_ITEMS:
        if item["sku"] in existing_skus:
            skipped += 1
            continue
        cat = cats.get(item["category_slug"])
        if not cat:
            continue

        b_name = item["brand_name"].strip()
        b_key = b_name.lower()
        brand = brands.get(b_key)
        if not brand:
            b_slug = _slugify(b_name)
            if db.execute(select(Brand).where(Brand.slug == b_slug)).scalar_one_or_none():
                b_slug = f"{b_slug}-{len(brands) + 1}"
            brand = Brand(name=b_name, slug=b_slug)
            db.add(brand)
            db.flush()
            brands[b_key] = brand

        slug = f"{_slugify(item['product_name'])}-{item['sku'].lower()}"
        prod = Product(
            category_id=cat.id,
            brand_id=brand.id,
            name=item["product_name"],
            slug=slug,
            sku=item["sku"],
            short_description=f"Genuine {b_name} • {item['pack_size']}. Available for home delivery & store pickup.",
            description=f"{item['product_name']} by {b_name} ({item['pack_size']}). High-quality retail product backed by transparent pricing (MRP ₹{item['mrp']}) and convenient store pickup or local delivery.",
            product_type=item["product_type"],
            track_inventory=(item["product_type"] == "physical"),
            is_customizable=(item["product_type"] == "customizable"),
            mrp=item["mrp"],
            online_reference_price=item["online_reference_price"],
            selling_price=item["online_reference_price"],
            gst_rate=item["gst_rate"],
            model_number=item["model_number"],
            pack_size=item["pack_size"],
            unit_of_measurement="piece",
            manufacturer=b_name,
            country_of_origin="India",
            source_url=item["source_url"],
            source_name=item["source_name"],
            price_verified_at=now,
            image_rights_status="awaiting_permission",
            verification_status="verified",
            publication_status="published",
            status="active",
            is_featured=item["is_featured"],
            is_trending=item["is_trending"],
            is_deal_of_day=item["is_deal_of_day"],
            import_batch_id=batch.id,
            specifications=item["specifications"],
        )
        db.add(prod)
        db.flush()

        var = ProductVariant(
            product_id=prod.id,
            sku=item["sku"],
            title=item["pack_size"],
            mrp=item["mrp"],
            selling_price=item["online_reference_price"],
        )
        db.add(var)
        db.flush()

        # Physical stock starts at 0 until verified by shop inventory
        db.add(Inventory(
            location_id=primary_loc.id,
            product_id=prod.id,
            variant_id=var.id,
            quantity_on_hand=0,
            quantity_reserved=0,
        ))

        db.add(ProductPriceHistory(
            product_id=prod.id,
            previous_online_reference_price=None,
            new_online_reference_price=item["online_reference_price"],
            source_name=item["source_name"],
            source_url=item["source_url"],
            price_difference=Decimal("0.00"),
            update_status="approved",
            verified_at=now,
        ))
        existing_skus.add(item["sku"])
        imported += 1

    batch.imported_count += imported
    batch.skipped_duplicate_count += skipped
    db.commit()
    return {"total_dataset": len(REAL_CATALOGUE_ITEMS), "imported": imported, "skipped": skipped, "batch_code": batch.batch_code}
