from decimal import Decimal
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.auth import Permission, Role, RolePermission
from app.models.catalogue import Category
from app.models.delivery import DeliveryArea, ShippingZone
from app.models.inventory import StockLocation
from app.models.services import CustomizationTemplate, PrintingPriceRule, PrintingService
from app.models.settings import BusinessSetting

ROLE_DEFINITIONS = {
    "super_admin": ["*"],
    "store_owner": ["*"],
    "store_manager": [
        "dashboard:view", "products:manage", "categories:manage", "inventory:manage",
        "orders:manage", "customers:manage", "coupons:manage", "reports:view", "delivery:manage",
    ],
    "product_manager": ["dashboard:view", "products:manage", "categories:manage"],
    "inventory_manager": ["dashboard:view", "inventory:manage", "purchases:manage"],
    "purchase_manager": ["dashboard:view", "purchases:manage", "inventory:view"],
    "order_manager": ["dashboard:view", "orders:manage", "delivery:manage"],
    "printing_operator": ["dashboard:view", "printing:manage"],
    "customization_designer": ["dashboard:view", "customization:manage"],
    "delivery_manager": ["dashboard:view", "delivery:manage", "orders:view"],
    "delivery_staff": ["delivery:execute"],
    "customer_support": ["dashboard:view", "orders:view", "customers:view", "support:manage"],
    "accountant": ["dashboard:view", "reports:view", "orders:view", "purchases:view"],
}

ALL_PERMISSIONS = sorted({
    p for perms in ROLE_DEFINITIONS.values() for p in perms if p != "*"
})

SIXTEEN_CATEGORIES = [
    ("Bangles and Fashion Accessories", "bangles-fashion-accessories", "sparkles", [
        "Plain Glass Bangles", "Metal & Matte Bangles", "One-Gram Gold & Bridal Bangles",
        "Earrings & Jhumkas", "Hair Clips, Clutchers & Bands", "Necklaces, Rings & Jewellery Sets",
    ]),
    ("Beauty and Personal Care", "beauty-personal-care", "heart", [
        "Nail Polish & Removers", "Lipstick, Kajal & Eyeliner", "Foundation & Compact",
        "Makeup Kits & Brushes", "Combs & Hair Brushes", "Hair Colour & Bindis",
    ]),
    ("Daily Home Needs and Personal Hygiene", "daily-home-hygiene", "home", [
        "Bath Soaps & Handwash", "Shampoo, Conditioner & Hair Oil", "Oral Care (Toothpaste & Brushes)",
        "Shaving & Grooming", "Detergents & Dishwashing", "Cleaners, Brushes & Clips",
    ]),
    ("Pooja and Devotional Items", "pooja-devotional-items", "flame", [
        "Agarbatti & Incense Sticks", "Camphor, Kumkum & Haldi", "Cotton Wicks, Diyas & Pooja Oil",
        "Festival & Devotional Kits",
    ]),
    ("Groceries, Masala and Snacks", "groceries-masala-snacks", "shopping-basket", [
        "Masala Powders & Spices", "Grocery Essentials", "Chocolates & Candies",
        "Biscuits, Chips & Packaged Snacks", "Toffees, Gum & Mints",
    ]),
    ("Stationery and Writing Materials", "stationery-writing-materials", "pen-tool", [
        "Ball & Gel Pens", "Pencils, Erasers & Sharpeners", "Markers, Sketch Pens & Highlighters",
        "Crayons & Coloured Pencils", "Pencil Boxes & Pouches",
    ]),
    ("Paper, Books and Office Supplies", "paper-books-office-supplies", "book-open", [
        "Notebooks, Long Books & Diaries", "Practical & Project Books", "A4, A3, Chart & Craft Paper",
        "Files, Folders & Staplers", "Geometry Boxes & Calculators", "Office & Exam Stationery",
    ]),
    ("Arts, Crafts and School Project Materials", "arts-crafts-school-projects", "palette", [
        "Drawing Books & Canvas Boards", "Watercolours, Acrylics & Brushes", "Origami, Foam & Thermocol",
        "Modelling Clay, Beads & Sequins", "Glue, Fevicol & Tapes", "DIY & School Project Kits",
    ]),
    ("Printing, Xerox and Document Services", "printing-xerox-document-services", "printer", [
        "B&W & Colour Photocopying", "A4 & A3 Document Printing", "Passport & Photo Printing",
        "Lamination, Spiral & Comb Binding", "Bulk School & Office Printing", "Inks, Toners & Cartridges",
    ]),
    ("Customized Gifts and Photo Printing", "customized-gifts-photo-printing", "gift", [
        "Customized T-Shirts & Hoodies", "Personalized Mugs & Bottles", "Custom Mobile Back Covers",
        "Photo Frames, Albums & Keychains", "Customized Diaries & Calendars", "Corporate & Return Gift Hampers",
    ]),
    ("Tailoring and Sewing Accessories", "tailoring-sewing-accessories", "scissors", [
        "Sewing & Embroidery Threads", "Needles & Machine Accessories", "Buttons, Zippers & Fasteners",
        "Elastic, Velcro & Tapes", "Laces, Borders & Ribbons", "Lining & Interlining Fabrics",
    ]),
    ("Mobile Accessories and Electronics", "mobile-accessories-electronics", "smartphone", [
        "Chargers, Adapters & Cables", "Earphones, Headphones & TWS", "Bluetooth Speakers & Neckbands",
        "Tempered Glass & Back Covers", "Power Banks, Memory & Pen Drives", "Smart Bulbs & Wi-Fi Cameras",
    ]),
    ("Household and Utility Products", "household-utility-products", "lightbulb", [
        "LED Bulbs, Torches & Batteries", "Extension Boards & Adapters", "Kitchen Utility & Storage",
        "Water Bottles & Lunch Boxes", "Umbrellas, Hangers & Locks",
    ]),
    ("Children's Toys and Educational Products", "childrens-toys-educational", "gamepad-2", [
        "Soft Toys & Dolls", "Toy Cars & Building Blocks", "Board Games & Puzzles",
        "Educational & Activity Kits", "Birthday Return Gifts",
    ]),
    ("Gift Wrapping and Celebration Products", "gift-wrapping-celebration", "party-popper", [
        "Gift Boxes & Wrapping Papers", "Ribbons, Bows & Greeting Cards", "Birthday & Party Decorations",
        "Festival Gift Hampers",
    ]),
    ("Festival and Traditional Products", "festival-traditional-products", "star", [
        "Diwali Decorations, Diyas & Lights", "Rangoli Colours & Stencils", "Rakhi & Festive Accessories",
        "Wedding & Traditional Pooja Kits", "Christmas & Seasonal Collections",
    ]),
]


def seed_initial_data(db: Session) -> None:
    # 1. Business settings (authoritative client details; configurable from Admin Portal)
    biz = db.execute(select(BusinessSetting)).scalar_one_or_none()
    if not biz:
        db.add(BusinessSetting())
    else:
        if not biz.upi_qr_image_url:
            biz.upi_qr_image_url = "/images/adhya-upi-qr.jpg"
        if not getattr(biz, "google_maps_url", None):
            biz.google_maps_url = "https://maps.app.goo.gl/nonzWPNJ9Aa7GV9m7"
        if biz.legal_business_name == "[TO BE PROVIDED]" or biz.business_email == "[TO BE PROVIDED]":
            biz.legal_business_name = "ADHYA FANCY GENERAL STORE"
            biz.store_display_name = "ADHYA FANCY GENERAL STORE"
            biz.owner_name = "ADHYA FANCY GENERAL STORE"
            biz.contact_number = "7676997703, 6361076303"
            biz.whatsapp_number = "7676997703"
            biz.business_email = "Adhyafancygeneralstore@gmail.com"
            biz.physical_address = "#108, Pillappa Building, Near Saphalamma Kattemaraya Temple, Yaranadahalli, Karnataka – 560105"
            biz.state = "Karnataka"
            biz.district = "Bengaluru Urban"
            biz.city = "Yaranadahalli"
            biz.pin_code = "560105"

    # 2. Permissions & 13 Roles
    perm_map = {}
    for code in ALL_PERMISSIONS:
        perm = db.execute(select(Permission).where(Permission.code == code)).scalar_one_or_none()
        if not perm:
            perm = Permission(code=code, description=code.replace(":", " ").title())
            db.add(perm)
            db.flush()
        perm_map[code] = perm

    for role_name, role_perms in ROLE_DEFINITIONS.items():
        role = db.execute(select(Role).where(Role.name == role_name)).scalar_one_or_none()
        if not role:
            role = Role(name=role_name, description=role_name.replace("_", " ").title())
            db.add(role)
            db.flush()
        target_perms = ALL_PERMISSIONS if "*" in role_perms else role_perms
        existing = {
            rp.permission_id
            for rp in db.execute(select(RolePermission).where(RolePermission.role_id == role.id)).scalars().all()
        }
        for p_code in target_perms:
            p = perm_map[p_code]
            if p.id not in existing:
                db.add(RolePermission(role_id=role.id, permission_id=p.id))

    # 3. Primary Stock Location
    if not db.execute(select(StockLocation).where(StockLocation.code == "MAIN-STORE")).scalar_one_or_none():
        db.add(StockLocation(name="Main Retail Store", code="MAIN-STORE", is_primary=True, is_active=True))

    # 4. Default Shipping Zone & Local Store PIN Code (560105 - Yaranadahalli)
    zone = db.execute(select(ShippingZone)).scalar_one_or_none()
    if not zone:
        zone = ShippingZone(
            name="Local & Regional Delivery",
            base_charge=Decimal("40.00"),
            free_shipping_above=Decimal("499.00"),
            estimated_days_min=1,
            estimated_days_max=3,
        )
        db.add(zone)
        db.flush()
    if not db.execute(select(DeliveryArea).where(DeliveryArea.pin_code == "560105")).scalar_one_or_none():
        db.add(DeliveryArea(
            zone_id=zone.id,
            pin_code="560105",
            area_name="Yaranadahalli",
            city="Bengaluru",
            cod_available=True,
            express_available=True,
            is_serviceable=True,
        ))

    # 5. All 16 Primary Categories & Subcategories
    for idx, (cat_name, cat_slug, icon_name, subcats) in enumerate(SIXTEEN_CATEGORIES, start=1):
        parent = db.execute(select(Category).where(Category.slug == cat_slug)).scalar_one_or_none()
        if not parent:
            parent = Category(
                name=cat_name,
                slug=cat_slug,
                icon_name=icon_name,
                display_order=idx,
                is_active=True,
                is_featured=(idx <= 8),
                description=f"Explore {cat_name} at our store.",
            )
            db.add(parent)
            db.flush()
        for sub_idx, sub_name in enumerate(subcats, start=1):
            sub_slug = f"{cat_slug}-{sub_idx}"
            if not db.execute(select(Category).where(Category.slug == sub_slug)).scalar_one_or_none():
                db.add(Category(
                    parent_id=parent.id,
                    name=sub_name,
                    slug=sub_slug,
                    display_order=sub_idx,
                    is_active=True,
                ))

    # 6. Printing Services & Configurable Price Rules
    if not db.execute(select(PrintingService)).first():
        db.add_all([
            PrintingService(name="Black & White Xerox / Printing", slug="bw-printing", description="Crisp A4/A3 B&W document printing & photocopying"),
            PrintingService(name="Colour Document & Photo Printing", slug="color-printing", description="Vibrant colour prints, certificates & passport photos"),
            PrintingService(name="Binding & Lamination", slug="binding-lamination", description="Spiral binding, comb binding & thermal lamination"),
        ])

    if not db.execute(select(PrintingPriceRule)).first():
        db.add_all([
            PrintingPriceRule(service_name="B&W Single-Side Printing / Xerox", color_mode="bw", paper_size="A4", sided="single", pricing_basis="per_page", price_per_page=Decimal("2.00"), binding_price=Decimal("30.00"), lamination_price_per_page=Decimal("60.00")),
            PrintingPriceRule(service_name="B&W Both-Side Printing / Xerox", color_mode="bw", paper_size="A4", sided="double", pricing_basis="per_page", price_per_page=Decimal("4.00"), binding_price=Decimal("30.00"), lamination_price_per_page=Decimal("60.00")),
            PrintingPriceRule(service_name="Colour Single-Side Printing / Xerox", color_mode="color", paper_size="A4", sided="single", pricing_basis="per_page", price_per_page=Decimal("10.00"), binding_price=Decimal("30.00"), lamination_price_per_page=Decimal("60.00")),
            PrintingPriceRule(service_name="Colour Both-Side Printing / Xerox", color_mode="color", paper_size="A4", sided="double", pricing_basis="per_page", price_per_page=Decimal("20.00"), binding_price=Decimal("30.00"), lamination_price_per_page=Decimal("60.00")),
            PrintingPriceRule(service_name="B&W A3 Printing", color_mode="bw", paper_size="A3", sided="single", pricing_basis="per_page", price_per_page=Decimal("5.00"), binding_price=Decimal("40.00"), lamination_price_per_page=Decimal("80.00")),
            PrintingPriceRule(service_name="Colour A3 Printing", color_mode="color", paper_size="A3", sided="single", pricing_basis="per_page", price_per_page=Decimal("25.00"), binding_price=Decimal("40.00"), lamination_price_per_page=Decimal("80.00")),
            PrintingPriceRule(service_name="A4 Sheet Lamination", color_mode="lamination", paper_size="A4", sided="single", pricing_basis="per_sheet", price_per_page=Decimal("60.00"), binding_price=Decimal("0.00"), lamination_price_per_page=Decimal("60.00")),
            PrintingPriceRule(service_name="Small Aadhaar Card Lamination", color_mode="lamination", paper_size="Aadhaar", sided="single", pricing_basis="per_item", price_per_page=Decimal("30.00"), binding_price=Decimal("0.00"), lamination_price_per_page=Decimal("30.00")),
        ])

    # 7. Customization Studio Templates
    if not db.execute(select(CustomizationTemplate)).first():
        db.add_all([
            CustomizationTemplate(
                product_type="tshirt",
                name="Classic Cotton Round-Neck T-Shirt",
                base_price=Decimal("499.00"),
                available_colors=["#FFFFFF", "#172033", "#2463EB", "#DC2626"],
                available_sizes=["S", "M", "L", "XL", "XXL"],
                canvas_config={"width": 400, "height": 480, "print_area": {"x": 110, "y": 110, "w": 180, "h": 220}},
            ),
            CustomizationTemplate(
                product_type="mug",
                name="Ceramic Photo Mug (330 ml)",
                base_price=Decimal("299.00"),
                available_colors=["#FFFFFF", "#172033", "#2463EB"],
                available_sizes=["330ml"],
                canvas_config={"width": 400, "height": 320, "print_area": {"x": 80, "y": 60, "w": 240, "h": 180}},
            ),
            CustomizationTemplate(
                product_type="phone_case",
                name="Custom Printed Mobile Back Cover",
                base_price=Decimal("450.00"),
                available_colors=["#FFFFFF", "#172033", "#Transparent"],
                available_sizes=["Standard"],
                canvas_config={"width": 260, "height": 480, "print_area": {"x": 30, "y": 40, "w": 200, "h": 400}},
            ),
            CustomizationTemplate(
                product_type="magic_case",
                name="Magic Case (Heat-Reveal Custom Case)",
                base_price=Decimal("750.00"),
                available_colors=["#172033", "#7C3AED", "#2463EB"],
                available_sizes=["Standard"],
                canvas_config={"width": 260, "height": 480, "print_area": {"x": 30, "y": 40, "w": 200, "h": 400}},
            ),
            CustomizationTemplate(
                product_type="frame",
                name="Personalized Wooden Photo Frame",
                base_price=Decimal("449.00"),
                available_colors=["#172033", "#78350F", "#FFFFFF"],
                available_sizes=["8x10 in", "12x18 in"],
                canvas_config={"width": 400, "height": 480, "print_area": {"x": 40, "y": 40, "w": 320, "h": 400}},
            ),
        ])

    db.commit()

    from app.core.bengaluru_data import seed_bengaluru_zones_and_delivery_settings
    seed_bengaluru_zones_and_delivery_settings(db)
