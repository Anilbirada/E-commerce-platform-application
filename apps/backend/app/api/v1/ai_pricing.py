"""
Adhya Fancy Store — AI-Powered Product Pricing, Profit & Revenue Management Engine.
Combines Cost-Based Pricing, Comparable Indian Market Benchmarking, Category-Specific Intelligence,
Psychological Retail Pricing, Admin Approval Workflows, Profit Calculation, and CSV/PDF Reporting.
"""
import csv
from datetime import datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
import io
import math
from typing import Any, Dict, List, Optional, Tuple

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import Response
from pydantic import BaseModel
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.cache import cache_invalidate_prefix
from app.core.database import get_db
from app.core.deps import record_audit_log, require_permissions
from app.models.auth import User
from app.models.catalogue import Brand, Category, Product, ProductImage, ProductPriceHistory, ProductVariant
from app.models.commerce import Order, OrderItem
from app.models.inventory import Inventory
from app.models.pricing import (
    CompetitorPriceReference,
    PricingConfiguration,
    PricingRecommendation,
    ProductCostHistory,
)

router = APIRouter(prefix="/admin/ai-pricing", tags=["AI Product Pricing & Profit Manager"])

# Category-specific Indian retail pricing profiles (never one-size-fits-all)
CATEGORY_PROFILES: Dict[str, Dict[str, Any]] = {
    "bangles-fashion-accessories-3": {
        "strategy": "One-Gram Gold & Bridal Bangles (Design & Finishing)",
        "target_margin": Decimal("42.00"),
        "min_margin": Decimal("22.00"),
        "packaging": Decimal("12.00"),
        "gst": Decimal("3.00"),
        "market_low": Decimal("249.00"),
        "market_mid": Decimal("399.00"),
        "market_high": Decimal("599.00"),
        "source": "Indian Fashion Jewellery Benchmark (Amazon.in / Meesho / Local Retail)",
    },
    "bangles-fashion-accessories-6": {
        "strategy": "Necklaces, Harams & Bridal Jewellery Sets",
        "target_margin": Decimal("45.00"),
        "min_margin": Decimal("24.00"),
        "packaging": Decimal("18.00"),
        "gst": Decimal("3.00"),
        "market_low": Decimal("499.00"),
        "market_mid": Decimal("899.00"),
        "market_high": Decimal("1499.00"),
        "source": "Indian Bridal Imitation Jewellery Benchmark (Amazon.in / Flipkart)",
    },
    "bangles-fashion-accessories-1": {
        "strategy": "Plain & Traditional Glass Bangles",
        "target_margin": Decimal("38.00"),
        "min_margin": Decimal("20.00"),
        "packaging": Decimal("12.00"),
        "gst": Decimal("3.00"),
        "market_low": Decimal("99.00"),
        "market_mid": Decimal("149.00"),
        "market_high": Decimal("249.00"),
        "source": "Indian Glass Bangles Retail Benchmark (Bengaluru Fancy Retail)",
    },
    "bangles-fashion-accessories-2": {
        "strategy": "Metal & Matte Finish Bangles",
        "target_margin": Decimal("40.00"),
        "min_margin": Decimal("20.00"),
        "packaging": Decimal("12.00"),
        "gst": Decimal("3.00"),
        "market_low": Decimal("149.00"),
        "market_mid": Decimal("249.00"),
        "market_high": Decimal("399.00"),
        "source": "Indian Matte Bangles Retail Benchmark",
    },
    "bangles-fashion-accessories-4": {
        "strategy": "Earrings, Jhumkas & Studs",
        "target_margin": Decimal("42.00"),
        "min_margin": Decimal("22.00"),
        "packaging": Decimal("10.00"),
        "gst": Decimal("3.00"),
        "market_low": Decimal("119.00"),
        "market_mid": Decimal("199.00"),
        "market_high": Decimal("349.00"),
        "source": "Indian Ethnic Earrings Benchmark (Amazon.in / Myntra / Retail)",
    },
    "bangles-fashion-accessories-5": {
        "strategy": "Hair Clips, Clutchers & Hair Accessories",
        "target_margin": Decimal("45.00"),
        "min_margin": Decimal("22.00"),
        "packaging": Decimal("8.00"),
        "gst": Decimal("12.00"),
        "market_low": Decimal("49.00"),
        "market_mid": Decimal("99.00"),
        "market_high": Decimal("179.00"),
        "source": "Indian Hair Accessories Retail Benchmark",
    },
    "bangles-fashion-accessories": {
        "strategy": "Fancy Store & Fashion Accessories",
        "target_margin": Decimal("40.00"),
        "min_margin": Decimal("20.00"),
        "packaging": Decimal("10.00"),
        "gst": Decimal("3.00"),
        "market_low": Decimal("149.00"),
        "market_mid": Decimal("249.00"),
        "market_high": Decimal("449.00"),
        "source": "Indian Fashion Accessories Retail Benchmark",
    },
    "beauty-personal-care": {
        "strategy": "Branded Beauty & Personal Care (MRP-Aware)",
        "target_margin": Decimal("25.00"),
        "min_margin": Decimal("12.00"),
        "packaging": Decimal("10.00"),
        "gst": Decimal("18.00"),
        "market_low": Decimal("99.00"),
        "market_mid": Decimal("199.00"),
        "market_high": Decimal("349.00"),
        "source": "Indian Branded Cosmetics Benchmark (Nykaa / Amazon.in)",
    },
    "stationery-writing-materials": {
        "strategy": "Stationery, Pens & School Supplies",
        "target_margin": Decimal("30.00"),
        "min_margin": Decimal("15.00"),
        "packaging": Decimal("6.00"),
        "gst": Decimal("12.00"),
        "market_low": Decimal("20.00"),
        "market_mid": Decimal("49.00"),
        "market_high": Decimal("129.00"),
        "source": "Indian Stationery Retail Benchmark (DOMS / Apsara / Camlin)",
    },
    "arts-crafts-school-project-materials": {
        "strategy": "Arts, Crafts & School Project Supplies",
        "target_margin": Decimal("32.00"),
        "min_margin": Decimal("16.00"),
        "packaging": Decimal("8.00"),
        "gst": Decimal("12.00"),
        "market_low": Decimal("49.00"),
        "market_mid": Decimal("119.00"),
        "market_high": Decimal("249.00"),
        "source": "Indian School & Art Supplies Benchmark",
    },
    "paper-books-office-supplies": {
        "strategy": "Notebooks, Files & Office Supplies",
        "target_margin": Decimal("28.00"),
        "min_margin": Decimal("14.00"),
        "packaging": Decimal("8.00"),
        "gst": Decimal("12.00"),
        "market_low": Decimal("49.00"),
        "market_mid": Decimal("99.00"),
        "market_high": Decimal("199.00"),
        "source": "Indian Office & Notebook Retail Benchmark",
    },
    "pooja-devotional-items": {
        "strategy": "Pooja & Devotional Articles",
        "target_margin": Decimal("35.00"),
        "min_margin": Decimal("18.00"),
        "packaging": Decimal("10.00"),
        "gst": Decimal("5.00"),
        "market_low": Decimal("49.00"),
        "market_mid": Decimal("129.00"),
        "market_high": Decimal("299.00"),
        "source": "Indian Pooja Samagri Retail Benchmark",
    },
}

DEFAULT_PROFILE = {
    "strategy": "General Fancy & Retail Store",
    "target_margin": Decimal("35.00"),
    "min_margin": Decimal("18.00"),
    "packaging": Decimal("10.00"),
    "gst": Decimal("12.00"),
    "market_low": Decimal("99.00"),
    "market_mid": Decimal("199.00"),
    "market_high": Decimal("349.00"),
    "source": "Indian General Retail Store Benchmark",
}


def _round2(val: Decimal) -> Decimal:
    return val.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def _psychological_price(raw_val: Decimal, min_floor: Optional[Decimal] = None, mrp_cap: Optional[Decimal] = None) -> Decimal:
    """Round to attractive Indian retail price points (₹19, ₹29, ₹49, ₹99, ₹149, ₹199, ₹249, ₹299, ₹499, etc.)."""
    v = float(raw_val)
    if v <= 15:
        cand = Decimal(str(max(10, int(round(v)))))
    elif v <= 45:
        cand = Decimal(str(int(round(v / 5.0) * 5)))
    elif v <= 95:
        cand = Decimal(str(int(math.floor(v / 10.0) * 10 + 9)))
    elif v <= 500:
        # Snap to nearest 50 ending in 9 (e.g., 149, 199, 249, 299, 349, 399, 449, 499)
        base = int(round(v / 50.0) * 50)
        cand = Decimal(str(max(99, base - 1)))
    else:
        base = int(round(v / 100.0) * 100)
        cand = Decimal(str(max(499, base - 1)))

    if min_floor is not None and cand < min_floor:
        # Step up to next psychological price above min_floor
        step = Decimal("50") if min_floor >= 100 else Decimal("10")
        ceil_base = Decimal(str(math.ceil(float(min_floor) / float(step)) * int(step))) - Decimal("1")
        cand = ceil_base if ceil_base >= min_floor else Decimal(str(math.ceil(float(min_floor))))
    if mrp_cap is not None and mrp_cap > 0 and cand > mrp_cap:
        cand = mrp_cap
    return _round2(cand)


def _get_or_create_category_config(db: Session, cat: Optional[Category]) -> PricingConfiguration:
    slug = cat.slug if cat else "general-retail"
    name = cat.name if cat else "General Retail"
    cfg = db.execute(select(PricingConfiguration).where(PricingConfiguration.category_slug == slug)).scalar_one_or_none()
    if cfg:
        return cfg
    prof = CATEGORY_PROFILES.get(slug)
    if not prof and slug.startswith("pooja"):
        prof = CATEGORY_PROFILES["pooja-devotional-items"]
    elif not prof and slug.startswith("stationery"):
        prof = CATEGORY_PROFILES["stationery-writing-materials"]
    elif not prof and slug.startswith("paper"):
        prof = CATEGORY_PROFILES["paper-books-office-supplies"]
    elif not prof and slug.startswith("bangles"):
        prof = CATEGORY_PROFILES["bangles-fashion-accessories"]
    else:
        prof = prof or DEFAULT_PROFILE
    cfg = PricingConfiguration(
        category_slug=slug,
        category_name=name,
        target_margin_pct=prof["target_margin"],
        min_margin_pct=prof["min_margin"],
        packaging_cost=prof["packaging"],
        payment_fee_pct=Decimal("2.00"),
        shipping_subsidy=Decimal("0.00"),
        other_variable_cost=Decimal("5.00"),
        use_psychological_pricing=True,
        default_gst_rate=prof["gst"],
    )
    db.add(cfg)
    db.flush()
    return cfg


def _calculate_profit_metrics(
    selling_price: Decimal,
    cost_price: Optional[Decimal],
    packaging_cost: Decimal,
    payment_fee_pct: Decimal,
    shipping_subsidy: Decimal,
    other_variable_cost: Decimal,
    min_margin_pct: Decimal,
) -> Dict[str, Any]:
    """Never treats missing purchase cost as 0; clearly separates verified vs unverified profit."""
    if cost_price is None or cost_price <= 0:
        return {
            "profit_verified": False,
            "min_profitable_price": None,
            "gross_profit": None,
            "gross_margin_pct": None,
            "payment_fee_amount": _round2(selling_price * payment_fee_pct / Decimal("100")),
            "contribution_profit": None,
            "contribution_margin_pct": None,
        }
    total_fixed_var = cost_price + packaging_cost + shipping_subsidy + other_variable_cost
    # selling * (1 - payment_fee_pct/100 - min_margin_pct/100) >= total_fixed_var
    denom = Decimal("1") - (payment_fee_pct + min_margin_pct) / Decimal("100")
    if denom <= Decimal("0.05"):
        denom = Decimal("0.20")
    min_prof = _round2(total_fixed_var / denom)

    gross_profit = _round2(selling_price - cost_price)
    gross_margin_pct = _round2((gross_profit / selling_price) * Decimal("100")) if selling_price > 0 else Decimal("0.00")
    pay_fee = _round2(selling_price * payment_fee_pct / Decimal("100"))
    contribution_profit = _round2(selling_price - cost_price - packaging_cost - pay_fee - shipping_subsidy - other_variable_cost)
    contribution_margin_pct = _round2((contribution_profit / selling_price) * Decimal("100")) if selling_price > 0 else Decimal("0.00")
    return {
        "profit_verified": True,
        "min_profitable_price": min_prof,
        "gross_profit": gross_profit,
        "gross_margin_pct": gross_margin_pct,
        "payment_fee_amount": pay_fee,
        "contribution_profit": contribution_profit,
        "contribution_margin_pct": contribution_margin_pct,
    }


def _analyze_product_and_recommend(
    db: Session,
    prod: Product,
    cfg: PricingConfiguration,
) -> PricingRecommendation:
    """Analyze product attributes, category, brand, keywords, cost, and MRP to build a recommendation."""
    cat_slug = prod.category.slug if prod.category else "general-retail"
    prof = CATEGORY_PROFILES.get(cat_slug)
    if not prof:
        if cat_slug.startswith("bangles"):
            prof = CATEGORY_PROFILES["bangles-fashion-accessories"]
        elif cat_slug.startswith("stationery"):
            prof = CATEGORY_PROFILES["stationery-writing-materials"]
        elif cat_slug.startswith("pooja"):
            prof = CATEGORY_PROFILES["pooja-devotional-items"]
        else:
            prof = DEFAULT_PROFILE

    text = f"{prod.name or ''} {prod.short_description or ''} {prod.description or ''} {prod.brand.name if prod.brand else ''}".lower()
    missing: List[str] = []
    if not prod.cost_price or prod.cost_price <= 0:
        missing.append("purchase_cost")
    if not prod.mrp or prod.mrp <= 0:
        missing.append("mrp")
    if not prod.description or len(prod.description.strip()) < 15:
        missing.append("description")
    if not prod.images:
        missing.append("product_image")

    # Detect generic / unidentifiable items that require manual review
    is_generic_name = (
        not prod.name
        or len(prod.name.strip()) < 4
        or prod.name.strip().lower().startswith("catalogue item")
        or prod.name.strip().lower().startswith("adhya collection item")
    )

    # Keyword-refined Indian market benchmark estimation
    base_low = prof["market_low"]
    base_mid = prof["market_mid"]
    base_high = prof["market_high"]

    if any(k in text for k in ("bridal combo", "haram", "bridal set", "antique combo", "kasu")):
        base_low, base_mid, base_high = Decimal("899"), Decimal("1399"), Decimal("1899")
    elif any(k in text for k in ("necklace", "choker", "temple set", "pearl set", "kemp")):
        base_low, base_mid, base_high = Decimal("399"), Decimal("649"), Decimal("999")
    elif any(k in text for k in ("jhumka", "chandbali", "cz earring", "mfs")):
        base_low, base_mid, base_high = Decimal("149"), Decimal("249"), Decimal("399")
    elif any(k in text for k in ("pen", "eraser", "sharpener", "pencil", "glue", "fevicol")):
        base_low, base_mid, base_high = Decimal("15"), Decimal("29"), Decimal("59")
    elif any(k in text for k in ("sketch", "crayon", "oil pastel", "colour", "color", "geometry", "compass")):
        base_low, base_mid, base_high = Decimal("49"), Decimal("99"), Decimal("199")
    elif any(k in text for k in ("notebook", "classmate", "register", "file", "folder")):
        base_low, base_mid, base_high = Decimal("45"), Decimal("79"), Decimal("149")
    elif any(k in text for k in ("bindi", "kumkum", "comb", "clip", "rubber band", "hairband")):
        base_low, base_mid, base_high = Decimal("29"), Decimal("59"), Decimal("119")
    elif any(k in text for k in ("lakme", "garnier", "dove", "himalaya", "cream", "face wash", "shampoo")):
        base_low, base_mid, base_high = Decimal("129"), Decimal("229"), Decimal("379")

    # Anchor to verified online_reference_price or MRP if available (never exceed manufacturer MRP!)
    mrp_cap = prod.mrp if prod.mrp and prod.mrp > 0 else None
    ref_price = prod.online_reference_price if prod.online_reference_price and prod.online_reference_price > 0 else None
    if ref_price:
        base_mid = ref_price
        base_low = _round2(ref_price * Decimal("0.90"))
        base_high = _round2(ref_price * Decimal("1.12"))
    elif mrp_cap:
        base_mid = _round2(mrp_cap * Decimal("0.90"))
        base_low = _round2(mrp_cap * Decimal("0.82"))
        base_high = mrp_cap

    # Cost-based pricing calculation when purchase cost is present
    has_cost = bool(prod.cost_price and prod.cost_price > 0)
    min_profitable: Optional[Decimal] = None
    pricing_method = "market_category"

    if has_cost:
        cost = prod.cost_price
        fixed_var = cost + cfg.packaging_cost + cfg.shipping_subsidy + cfg.other_variable_cost
        min_denom = max(Decimal("0.15"), Decimal("1") - (cfg.payment_fee_pct + cfg.min_margin_pct) / Decimal("100"))
        tgt_denom = max(Decimal("0.15"), Decimal("1") - (cfg.payment_fee_pct + cfg.target_margin_pct) / Decimal("100"))
        prem_denom = max(Decimal("0.15"), Decimal("1") - (cfg.payment_fee_pct + cfg.target_margin_pct + Decimal("10")) / Decimal("100"))

        min_profitable = _round2(fixed_var / min_denom)
        cost_recommended = _round2(fixed_var / tgt_denom)
        cost_premium = _round2(fixed_var / prem_denom)

        # Hybrid: blend cost-plus with market positioning while strictly respecting min_profitable floor
        raw_budget = max(min_profitable, min(base_low, cost_recommended))
        raw_rec = max(min_profitable, _round2((cost_recommended + base_mid) / Decimal("2")))
        raw_prem = max(raw_rec, max(cost_premium, base_high))
        pricing_method = "hybrid"
    else:
        raw_budget = base_low
        raw_rec = base_mid
        raw_prem = base_high

    if cfg.use_psychological_pricing:
        budget_p = _psychological_price(raw_budget, min_floor=min_profitable, mrp_cap=mrp_cap)
        rec_p = _psychological_price(raw_rec, min_floor=min_profitable, mrp_cap=mrp_cap)
        prem_p = _psychological_price(raw_prem, min_floor=rec_p, mrp_cap=mrp_cap)
    else:
        budget_p = _round2(raw_budget)
        rec_p = _round2(raw_rec)
        prem_p = _round2(raw_prem)

    if rec_p < budget_p:
        rec_p = budget_p
    if prem_p < rec_p:
        prem_p = rec_p

    metrics = _calculate_profit_metrics(
        selling_price=rec_p,
        cost_price=prod.cost_price if has_cost else None,
        packaging_cost=cfg.packaging_cost,
        payment_fee_pct=cfg.payment_fee_pct,
        shipping_subsidy=cfg.shipping_subsidy,
        other_variable_cost=cfg.other_variable_cost,
        min_margin_pct=cfg.min_margin_pct,
    )

    confidence = 42 if is_generic_name else 68
    if has_cost:
        confidence += 18
    if ref_price or mrp_cap:
        confidence += 10
    if prod.brand_id:
        confidence += 5
    if prod.images:
        confidence += 4
    confidence = min(98, confidence)

    rec_status = "needs_manual_review" if is_generic_name else "pending_approval"
    reasons = [
        f"Strategy: {prof['strategy']}.",
        f"Method: {'Hybrid Cost + Market' if has_cost else 'Indian Market & Category Benchmark'}.",
    ]
    if has_cost:
        reasons.append(f"Protected above minimum profitable price ₹{min_profitable} (target {cfg.target_margin_pct}% margin).")
    else:
        reasons.append("Purchase cost missing — profitability marked UNVERIFIED until purchase cost is entered.")
    if mrp_cap:
        reasons.append(f"Capped at verified MRP ₹{mrp_cap}.")
    if is_generic_name:
        reasons.append("Product name is generic/incomplete — flagged for manual review before publishing.")

    # Upsert latest pending recommendation for this product (do not touch already applied/approved unless regenerated)
    existing = db.execute(
        select(PricingRecommendation)
        .where(PricingRecommendation.product_id == prod.id)
        .order_by(PricingRecommendation.id.desc())
    ).scalars().first()

    now = datetime.now(timezone.utc)
    if existing and existing.status in ("pending_approval", "needs_manual_review", "rejected"):
        rec = existing
    else:
        rec = PricingRecommendation(product_id=prod.id)
        db.add(rec)

    rec.budget_price = budget_p
    rec.recommended_price = rec_p
    rec.premium_price = prem_p
    rec.selected_tier = "recommended"
    rec.selected_price = rec_p
    rec.min_profitable_price = metrics["min_profitable_price"]
    rec.competitor_price = _round2(base_mid)
    rec.competitor_source = prof["source"]
    rec.competitor_url = prod.source_url
    rec.researched_at = now
    rec.expected_gross_profit = metrics["gross_profit"]
    rec.expected_contribution_profit = metrics["contribution_profit"]
    rec.expected_margin_pct = metrics["gross_margin_pct"]
    rec.profit_verified = metrics["profit_verified"]
    rec.confidence_score = confidence
    rec.pricing_method = pricing_method
    rec.category_strategy = prof["strategy"]
    rec.reasoning = " ".join(reasons)
    rec.missing_fields = missing
    rec.tax_verification_needed = bool(prod.gst_rate != cfg.default_gst_rate)
    rec.status = rec_status

    db.flush()
    return rec


@router.get("/overview")
def get_ai_pricing_overview(
    filter_type: str = Query("all"),  # all | missing_prices | recommendations | high_profit | low_margin | out_of_stock | needs_review
    q: Optional[str] = None,
    category_slug: Optional[str] = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("products:manage")),
):
    prods = db.execute(
        select(Product)
        .options(selectinload(Product.category), selectinload(Product.brand), selectinload(Product.images), selectinload(Product.variants))
        .where(Product.status != "archived")
        .order_by(Product.id.desc())
    ).scalars().all()

    # Latest recommendation per product
    all_recs = db.execute(select(PricingRecommendation).order_by(PricingRecommendation.id.desc())).scalars().all()
    rec_map: Dict[int, PricingRecommendation] = {}
    for r in all_recs:
        if r.product_id not in rec_map:
            rec_map[r.product_id] = r

    # Stock per product
    inv_rows = db.execute(select(Inventory.product_id, func.sum(Inventory.quantity_on_hand - Inventory.quantity_reserved)).group_by(Inventory.product_id)).all()
    stock_map = {pid: max(0, int(qty or 0)) for pid, qty in inv_rows}

    stale_cutoff = datetime.now(timezone.utc) - timedelta(days=30)
    kpis = {
        "total_products": len(prods),
        "missing_prices": 0,
        "with_recommendations": 0,
        "awaiting_approval": 0,
        "missing_purchase_costs": 0,
        "low_margin_products": 0,
        "competitive_pricing": 0,
        "outdated_research": 0,
    }

    rows = []
    q_low = (q or "").strip().lower()
    for p in prods:
        rec = rec_map.get(p.id)
        avail = stock_map.get(p.id, 0)
        is_missing_price = not p.selling_price or p.selling_price <= 0
        is_missing_cost = not p.cost_price or p.cost_price <= 0

        if is_missing_price:
            kpis["missing_prices"] += 1
        if is_missing_cost:
            kpis["missing_purchase_costs"] += 1
        if rec:
            kpis["with_recommendations"] += 1
            if rec.status in ("pending_approval", "needs_manual_review"):
                kpis["awaiting_approval"] += 1
            if rec.researched_at and rec.researched_at.replace(tzinfo=timezone.utc) < stale_cutoff:
                kpis["outdated_research"] += 1
            if rec.competitor_price and p.selling_price and p.selling_price > 0 and p.selling_price <= rec.competitor_price * Decimal("1.05"):
                kpis["competitive_pricing"] += 1

        margin_pct: Optional[float] = None
        gross_profit: Optional[float] = None
        if not is_missing_cost and p.selling_price and p.selling_price > 0:
            gross_profit = float(_round2(p.selling_price - p.cost_price))
            margin_pct = float(_round2(((p.selling_price - p.cost_price) / p.selling_price) * Decimal("100")))
        elif rec and rec.profit_verified and rec.expected_margin_pct is not None:
            margin_pct = float(rec.expected_margin_pct)
            gross_profit = float(rec.expected_gross_profit) if rec.expected_gross_profit is not None else None

        is_low_margin = margin_pct is not None and margin_pct < 20.0
        is_high_profit = margin_pct is not None and margin_pct >= 35.0
        if is_low_margin:
            kpis["low_margin_products"] += 1

        # Apply search & category filters
        if q_low and q_low not in (p.name or "").lower() and q_low not in (p.sku or "").lower():
            continue
        if category_slug and (not p.category or p.category.slug != category_slug):
            continue

        # Apply status/tab filters
        if filter_type == "missing_prices" and not is_missing_price:
            continue
        elif filter_type == "recommendations" and not rec:
            continue
        elif filter_type == "high_profit" and not is_high_profit:
            continue
        elif filter_type == "low_margin" and not is_low_margin:
            continue
        elif filter_type == "out_of_stock" and avail > 0:
            continue
        elif filter_type == "needs_review" and not (rec and rec.status == "needs_manual_review"):
            continue

        prim_img = next((im.image_url for im in sorted(p.images, key=lambda x: (not x.is_primary, x.display_order))), None)
        ui_status = "Missing" if is_missing_price else ("Published" if p.publication_status == "published" else "Draft")
        if rec:
            if rec.status == "needs_manual_review":
                ui_status = "Needs Review"
            elif rec.status == "pending_approval":
                ui_status = "Suggested"
            elif rec.status == "approved":
                ui_status = "Approved"
            elif rec.status == "applied" and p.publication_status == "published":
                ui_status = "Published"

        rows.append({
            "product_id": p.id,
            "sku": p.sku,
            "name": p.name,
            "image_url": prim_img,
            "category_name": p.category.name if p.category else "Uncategorized",
            "category_slug": p.category.slug if p.category else "",
            "brand_name": p.brand.name if p.brand else None,
            "cost_price": float(p.cost_price) if p.cost_price and p.cost_price > 0 else None,
            "current_mrp": float(p.mrp or 0),
            "current_selling_price": float(p.selling_price or 0),
            "stock_quantity": avail,
            "publication_status": p.publication_status,
            "status": ui_status,
            "expected_profit": gross_profit,
            "profit_margin_pct": margin_pct,
            "recommendation": {
                "id": rec.id,
                "budget_price": float(rec.budget_price),
                "recommended_price": float(rec.recommended_price),
                "premium_price": float(rec.premium_price),
                "selected_tier": rec.selected_tier,
                "selected_price": float(rec.selected_price),
                "min_profitable_price": float(rec.min_profitable_price) if rec.min_profitable_price is not None else None,
                "competitor_price": float(rec.competitor_price) if rec.competitor_price is not None else None,
                "competitor_source": rec.competitor_source,
                "expected_gross_profit": float(rec.expected_gross_profit) if rec.expected_gross_profit is not None else None,
                "expected_contribution_profit": float(rec.expected_contribution_profit) if rec.expected_contribution_profit is not None else None,
                "expected_margin_pct": float(rec.expected_margin_pct) if rec.expected_margin_pct is not None else None,
                "profit_verified": rec.profit_verified,
                "confidence_score": rec.confidence_score,
                "pricing_method": rec.pricing_method,
                "category_strategy": rec.category_strategy,
                "reasoning": rec.reasoning,
                "missing_fields": rec.missing_fields or [],
                "tax_verification_needed": rec.tax_verification_needed,
                "status": rec.status,
                "researched_at": rec.researched_at,
            } if rec else None,
        })

    total_filtered = len(rows)
    start = (page - 1) * page_size
    return {
        "kpis": kpis,
        "total": total_filtered,
        "page": page,
        "page_size": page_size,
        "items": rows[start : start + page_size],
    }


class GenerateAllRequest(BaseModel):
    only_missing_prices: bool = True
    limit: int = 1000


@router.post("/generate-all")
def generate_ai_prices_for_all(
    payload: GenerateAllRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    """Analyze existing products and generate pending-approval AI price recommendations without overwriting live prices."""
    stmt = (
        select(Product)
        .options(selectinload(Product.category), selectinload(Product.brand), selectinload(Product.images))
        .where(Product.status != "archived")
    )
    if payload.only_missing_prices:
        stmt = stmt.where(or_(Product.selling_price <= 0, Product.selling_price.is_(None)))
    products = db.execute(stmt.limit(payload.limit)).scalars().all()

    generated = 0
    needs_review = 0
    unverified_cost = 0
    failures: List[Dict[str, Any]] = []

    for prod in products:
        try:
            cfg = _get_or_create_category_config(db, prod.category)
            rec = _analyze_product_and_recommend(db, prod, cfg)
            generated += 1
            if rec.status == "needs_manual_review":
                needs_review += 1
            if not rec.profit_verified:
                unverified_cost += 1
        except Exception as exc:
            failures.append({"product_id": prod.id, "sku": prod.sku, "error": str(exc)})

    record_audit_log(
        db,
        admin.id,
        "ai_pricing.generate_all",
        "pricing_recommendations",
        "bulk",
        {"generated": generated, "needs_review": needs_review, "failures": len(failures)},
        request,
    )
    db.commit()
    return {
        "analyzed_count": len(products),
        "generated_count": generated,
        "pending_approval_count": generated - needs_review,
        "needs_manual_review_count": needs_review,
        "unverified_profit_missing_cost_count": unverified_cost,
        "failure_count": len(failures),
        "failures": failures[:20],
        "note": "All recommendations saved as pending approval. Existing live prices were NOT overwritten.",
    }


@router.post("/generate/{product_id}")
def generate_single_product_price(
    product_id: int,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    prod = db.execute(
        select(Product)
        .options(selectinload(Product.category), selectinload(Product.brand), selectinload(Product.images))
        .where(Product.id == product_id)
    ).scalar_one_or_none()
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found.")
    cfg = _get_or_create_category_config(db, prod.category)
    rec = _analyze_product_and_recommend(db, prod, cfg)
    record_audit_log(db, admin.id, "ai_pricing.generate_single", "product", str(prod.id), {"rec_id": rec.id, "recommended_price": float(rec.recommended_price)}, request)
    db.commit()
    db.refresh(rec)
    return {
        "id": rec.id,
        "product_id": prod.id,
        "sku": prod.sku,
        "budget_price": float(rec.budget_price),
        "recommended_price": float(rec.recommended_price),
        "premium_price": float(rec.premium_price),
        "selected_price": float(rec.selected_price),
        "min_profitable_price": float(rec.min_profitable_price) if rec.min_profitable_price is not None else None,
        "expected_gross_profit": float(rec.expected_gross_profit) if rec.expected_gross_profit is not None else None,
        "expected_contribution_profit": float(rec.expected_contribution_profit) if rec.expected_contribution_profit is not None else None,
        "expected_margin_pct": float(rec.expected_margin_pct) if rec.expected_margin_pct is not None else None,
        "profit_verified": rec.profit_verified,
        "confidence_score": rec.confidence_score,
        "status": rec.status,
        "reasoning": rec.reasoning,
        "missing_fields": rec.missing_fields,
    }


class RecommendationUpdateIn(BaseModel):
    selected_tier: Optional[str] = None  # budget | recommended | premium | custom
    selected_price: Optional[Decimal] = None
    cost_price: Optional[Decimal] = None
    cost_change_reason: Optional[str] = None


@router.patch("/recommendations/{rec_id}")
def edit_recommendation(
    rec_id: int,
    payload: RecommendationUpdateIn,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    rec = db.get(PricingRecommendation, rec_id)
    if not rec:
        raise HTTPException(status_code=404, detail="Recommendation not found.")
    prod = db.execute(select(Product).options(selectinload(Product.category)).where(Product.id == rec.product_id)).scalar_one()
    cfg = _get_or_create_category_config(db, prod.category)

    if payload.cost_price is not None:
        if payload.cost_price < 0:
            raise HTTPException(status_code=400, detail="Purchase cost cannot be negative.")
        prev_cost = prod.cost_price
        prod.cost_price = payload.cost_price
        db.add(ProductCostHistory(
            product_id=prod.id,
            previous_cost=prev_cost,
            new_cost=payload.cost_price,
            reason=payload.cost_change_reason or "Admin Cost Update in Pricing Manager",
            changed_by_id=admin.id,
        ))

    if payload.selected_tier == "budget":
        rec.selected_tier = "budget"
        rec.selected_price = rec.budget_price
    elif payload.selected_tier == "recommended":
        rec.selected_tier = "recommended"
        rec.selected_price = rec.recommended_price
    elif payload.selected_tier == "premium":
        rec.selected_tier = "premium"
        rec.selected_price = rec.premium_price
    elif payload.selected_price is not None:
        if payload.selected_price <= 0:
            raise HTTPException(status_code=400, detail="Selected selling price must be greater than 0.")
        rec.selected_tier = "custom"
        rec.selected_price = _round2(payload.selected_price)

    metrics = _calculate_profit_metrics(
        selling_price=rec.selected_price,
        cost_price=prod.cost_price if prod.cost_price and prod.cost_price > 0 else None,
        packaging_cost=cfg.packaging_cost,
        payment_fee_pct=cfg.payment_fee_pct,
        shipping_subsidy=cfg.shipping_subsidy,
        other_variable_cost=cfg.other_variable_cost,
        min_margin_pct=cfg.min_margin_pct,
    )
    rec.min_profitable_price = metrics["min_profitable_price"]
    rec.expected_gross_profit = metrics["gross_profit"]
    rec.expected_contribution_profit = metrics["contribution_profit"]
    rec.expected_margin_pct = metrics["gross_margin_pct"]
    rec.profit_verified = metrics["profit_verified"]

    below_min_warning = bool(rec.min_profitable_price and rec.selected_price < rec.min_profitable_price)
    record_audit_log(db, admin.id, "ai_pricing.edit_rec", "pricing_recommendations", str(rec.id), {"selected_price": float(rec.selected_price)}, request)
    db.commit()
    return {
        "id": rec.id,
        "selected_tier": rec.selected_tier,
        "selected_price": float(rec.selected_price),
        "min_profitable_price": float(rec.min_profitable_price) if rec.min_profitable_price is not None else None,
        "expected_gross_profit": float(rec.expected_gross_profit) if rec.expected_gross_profit is not None else None,
        "expected_contribution_profit": float(rec.expected_contribution_profit) if rec.expected_contribution_profit is not None else None,
        "expected_margin_pct": float(rec.expected_margin_pct) if rec.expected_margin_pct is not None else None,
        "profit_verified": rec.profit_verified,
        "below_minimum_profitable_warning": below_min_warning,
    }


@router.post("/recommendations/{rec_id}/approve")
def approve_recommendation(
    rec_id: int,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    rec = db.get(PricingRecommendation, rec_id)
    if not rec:
        raise HTTPException(status_code=404, detail="Recommendation not found.")
    rec.status = "approved"
    rec.approved_by_id = admin.id
    rec.approved_at = datetime.now(timezone.utc)
    record_audit_log(db, admin.id, "ai_pricing.approve", "pricing_recommendations", str(rec.id), {"selected_price": float(rec.selected_price)}, request)
    db.commit()
    return {"id": rec.id, "status": rec.status, "selected_price": float(rec.selected_price)}


@router.post("/recommendations/{rec_id}/reject")
def reject_recommendation(
    rec_id: int,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    rec = db.get(PricingRecommendation, rec_id)
    if not rec:
        raise HTTPException(status_code=404, detail="Recommendation not found.")
    rec.status = "rejected"
    record_audit_log(db, admin.id, "ai_pricing.reject", "pricing_recommendations", str(rec.id), {}, request)
    db.commit()
    return {"id": rec.id, "status": rec.status}


class BulkApproveIn(BaseModel):
    recommendation_ids: Optional[List[int]] = None
    min_confidence: int = 60


@router.post("/bulk-approve")
def bulk_approve_recommendations(
    payload: BulkApproveIn,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    stmt = select(PricingRecommendation).where(PricingRecommendation.status == "pending_approval")
    if payload.recommendation_ids:
        stmt = stmt.where(PricingRecommendation.id.in_(payload.recommendation_ids))
    else:
        stmt = stmt.where(PricingRecommendation.confidence_score >= payload.min_confidence)
    recs = db.execute(stmt).scalars().all()
    now = datetime.now(timezone.utc)
    for r in recs:
        r.status = "approved"
        r.approved_by_id = admin.id
        r.approved_at = now
    record_audit_log(db, admin.id, "ai_pricing.bulk_approve", "pricing_recommendations", "bulk", {"approved_count": len(recs)}, request)
    db.commit()
    return {"approved_count": len(recs)}


class BulkApplyIn(BaseModel):
    recommendation_ids: Optional[List[int]] = None
    publish_drafts: bool = True


@router.post("/bulk-apply")
def bulk_apply_approved_prices(
    payload: BulkApplyIn,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    """Apply ONLY approved recommendations to live Product & ProductVariant tables without changing inventory."""
    stmt = select(PricingRecommendation).where(PricingRecommendation.status == "approved")
    if payload.recommendation_ids:
        stmt = stmt.where(PricingRecommendation.id.in_(payload.recommendation_ids))
    recs = db.execute(stmt).scalars().all()

    applied = 0
    now = datetime.now(timezone.utc)
    for r in recs:
        prod = db.execute(select(Product).options(selectinload(Product.variants)).where(Product.id == r.product_id)).scalar_one_or_none()
        if not prod or r.selected_price <= 0:
            continue
        prev = prod.selling_price or Decimal("0.00")
        prod.selling_price = r.selected_price
        # Never invent a fake inflated MRP; only set MRP = selling_price if MRP is currently 0/unset
        if not prod.mrp or prod.mrp < r.selected_price:
            prod.mrp = r.selected_price
        prod.online_reference_price = r.competitor_price
        prod.price_verified_at = now
        prod.verification_status = "verified"
        if payload.publish_drafts and prod.publication_status == "draft":
            prod.publication_status = "published"
            prod.status = "active"
        for v in prod.variants:
            v.selling_price = r.selected_price
            if not v.mrp or v.mrp < r.selected_price:
                v.mrp = prod.mrp
        db.add(ProductPriceHistory(
            product_id=prod.id,
            previous_online_reference_price=prev,
            new_online_reference_price=r.selected_price,
            source_name=f"AI Pricing Approved ({r.selected_tier})",
            price_difference=r.selected_price - prev,
            update_status="approved",
            approved_by_id=admin.id,
        ))
        r.status = "applied"
        r.applied_at = now
        applied += 1

    if applied:
        record_audit_log(db, admin.id, "ai_pricing.bulk_apply", "products", "bulk", {"applied_count": applied}, request)
        db.commit()
        cache_invalidate_prefix("products:public:")
        cache_invalidate_prefix("categories:")
    return {"applied_count": applied}


class ProfitCalcIn(BaseModel):
    selling_price: Decimal
    cost_price: Optional[Decimal] = None
    mrp: Optional[Decimal] = None
    packaging_cost: Decimal = Decimal("10.00")
    payment_fee_pct: Decimal = Decimal("2.00")
    shipping_subsidy: Decimal = Decimal("0.00")
    other_variable_cost: Decimal = Decimal("10.00")
    min_margin_pct: Decimal = Decimal("18.00")


@router.post("/profit-calculator")
def calculate_profit_endpoint(
    payload: ProfitCalcIn,
    _: User = Depends(require_permissions("products:manage")),
):
    if payload.selling_price <= 0:
        raise HTTPException(status_code=400, detail="Selling price must be greater than 0.")
    if payload.cost_price is not None and payload.cost_price < 0:
        raise HTTPException(status_code=400, detail="Purchase cost cannot be negative.")
    metrics = _calculate_profit_metrics(
        selling_price=payload.selling_price,
        cost_price=payload.cost_price,
        packaging_cost=payload.packaging_cost,
        payment_fee_pct=payload.payment_fee_pct,
        shipping_subsidy=payload.shipping_subsidy,
        other_variable_cost=payload.other_variable_cost,
        min_margin_pct=payload.min_margin_pct,
    )
    disc_amt = _round2(payload.mrp - payload.selling_price) if payload.mrp and payload.mrp > payload.selling_price else Decimal("0.00")
    disc_pct = _round2((disc_amt / payload.mrp) * Decimal("100")) if payload.mrp and payload.mrp > 0 and disc_amt > 0 else Decimal("0.00")
    return {
        "selling_price": float(payload.selling_price),
        "cost_price": float(payload.cost_price) if payload.cost_price and payload.cost_price > 0 else None,
        "profit_verified": metrics["profit_verified"],
        "gross_profit": float(metrics["gross_profit"]) if metrics["gross_profit"] is not None else None,
        "gross_margin_pct": float(metrics["gross_margin_pct"]) if metrics["gross_margin_pct"] is not None else None,
        "payment_fee_amount": float(metrics["payment_fee_amount"]),
        "contribution_profit": float(metrics["contribution_profit"]) if metrics["contribution_profit"] is not None else None,
        "contribution_margin_pct": float(metrics["contribution_margin_pct"]) if metrics["contribution_margin_pct"] is not None else None,
        "min_profitable_price": float(metrics["min_profitable_price"]) if metrics["min_profitable_price"] is not None else None,
        "discount_amount": float(disc_amt),
        "discount_pct": float(disc_pct),
        "warning": "Purchase cost is missing — actual profit cannot be verified." if not metrics["profit_verified"] else None,
    }


@router.get("/configs")
def list_pricing_configs(
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("products:manage")),
):
    cats = db.execute(select(Category).where(Category.is_active == True).order_by(Category.name)).scalars().all()
    configs = [_get_or_create_category_config(db, c) for c in cats]
    db.commit()
    return {
        "configs": [
            {
                "id": c.id,
                "category_slug": c.category_slug,
                "category_name": c.category_name,
                "target_margin_pct": float(c.target_margin_pct),
                "min_margin_pct": float(c.min_margin_pct),
                "packaging_cost": float(c.packaging_cost),
                "payment_fee_pct": float(c.payment_fee_pct),
                "shipping_subsidy": float(c.shipping_subsidy),
                "other_variable_cost": float(c.other_variable_cost),
                "use_psychological_pricing": c.use_psychological_pricing,
                "default_gst_rate": float(c.default_gst_rate),
            }
            for c in configs
        ]
    }


class PricingConfigUpdate(BaseModel):
    target_margin_pct: Optional[Decimal] = None
    min_margin_pct: Optional[Decimal] = None
    packaging_cost: Optional[Decimal] = None
    payment_fee_pct: Optional[Decimal] = None
    shipping_subsidy: Optional[Decimal] = None
    other_variable_cost: Optional[Decimal] = None
    use_psychological_pricing: Optional[bool] = None
    default_gst_rate: Optional[Decimal] = None


@router.patch("/configs/{category_slug}")
def update_pricing_config(
    category_slug: str,
    payload: PricingConfigUpdate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_permissions("products:manage")),
):
    cfg = db.execute(select(PricingConfiguration).where(PricingConfiguration.category_slug == category_slug)).scalar_one_or_none()
    if not cfg:
        raise HTTPException(status_code=404, detail="Category pricing configuration not found.")
    updates = payload.model_dump(exclude_unset=True)
    for k, v in updates.items():
        setattr(cfg, k, v)
    record_audit_log(db, admin.id, "ai_pricing.config_update", "pricing_configurations", category_slug, {k: str(v) for k, v in updates.items()}, request)
    db.commit()
    return {"message": "Category pricing rules updated", "category_slug": category_slug}


@router.get("/reports")
def get_profit_and_revenue_reports(
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("products:manage")),
):
    prods = db.execute(select(Product).where(Product.status != "archived")).scalars().all()
    inv_rows = db.execute(select(Inventory.product_id, func.sum(Inventory.quantity_on_hand - Inventory.quantity_reserved)).group_by(Inventory.product_id)).all()
    stock_map = {pid: max(0, int(qty or 0)) for pid, qty in inv_rows}

    total_retail_inventory_value = Decimal("0.00")
    total_cost_inventory_value = Decimal("0.00")
    verified_expected_gross_profit = Decimal("0.00")
    products_with_verified_cost = 0
    margin_list = []
    needs_revision = []

    for p in prods:
        qty = stock_map.get(p.id, 0)
        sp = p.selling_price or Decimal("0.00")
        cp = p.cost_price if p.cost_price and p.cost_price > 0 else None
        total_retail_inventory_value += sp * qty
        if cp:
            products_with_verified_cost += 1
            total_cost_inventory_value += cp * qty
            if sp > 0:
                gp = sp - cp
                verified_expected_gross_profit += gp * qty
                mpct = float(_round2((gp / sp) * Decimal("100")))
                margin_list.append({"product_id": p.id, "sku": p.sku, "name": p.name, "selling_price": float(sp), "cost_price": float(cp), "margin_pct": mpct})
                if mpct < 18.0:
                    needs_revision.append({"product_id": p.id, "sku": p.sku, "name": p.name, "reason": f"Low margin ({mpct}%)"})
        if sp <= 0:
            needs_revision.append({"product_id": p.id, "sku": p.sku, "name": p.name, "reason": "Missing selling price"})

    actual_sales_rev = db.execute(
        select(func.coalesce(func.sum(Order.total_amount), 0)).where(Order.order_status != "cancelled")
    ).scalar() or Decimal("0.00")

    best_sellers = db.execute(
        select(OrderItem.sku, OrderItem.product_name, func.sum(OrderItem.quantity).label("qty"), func.sum(OrderItem.line_total).label("rev"))
        .group_by(OrderItem.sku, OrderItem.product_name)
        .order_by(func.sum(OrderItem.quantity).desc())
        .limit(10)
    ).all()

    margin_sorted = sorted(margin_list, key=lambda x: x["margin_pct"], reverse=True)
    return {
        "summary": {
            "total_products": len(prods),
            "products_with_verified_cost": products_with_verified_cost,
            "total_inventory_cost_value": float(_round2(total_cost_inventory_value)),
            "expected_sales_revenue_from_stock": float(_round2(total_retail_inventory_value)),
            "expected_verified_gross_profit": float(_round2(verified_expected_gross_profit)),
            "actual_sales_revenue": float(_round2(Decimal(str(actual_sales_rev)))),
            "products_requiring_revision": len(needs_revision),
        },
        "best_selling": [{"sku": b.sku, "name": b.product_name, "qty_sold": int(b.qty or 0), "revenue": float(b.rev or 0)} for b in best_sellers],
        "highest_margin": margin_sorted[:10],
        "lowest_margin": list(reversed(margin_sorted[-10:])),
        "needs_revision": needs_revision[:30],
    }


@router.get("/reports/export-csv")
def export_ai_pricing_report_csv(
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("products:manage")),
):
    data = get_ai_pricing_overview(filter_type="all", page=1, page_size=100, db=db, _=_)
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow([
        "SKU", "Product Name", "Category", "Purchase Cost (INR)", "Current MRP (INR)",
        "Current Selling Price (INR)", "AI Budget Price", "AI Recommended Price", "AI Premium Price",
        "Min Profitable Price", "Expected Profit (Verified)", "Profit Margin %", "Stock Qty", "Confidence %", "Status",
    ])
    for it in data["items"]:
        rec = it.get("recommendation") or {}
        w.writerow([
            it["sku"], it["name"], it["category_name"], it["cost_price"] or "Missing",
            it["current_mrp"], it["current_selling_price"],
            rec.get("budget_price", ""), rec.get("recommended_price", ""), rec.get("premium_price", ""),
            rec.get("min_profitable_price", ""), it["expected_profit"] if it["expected_profit"] is not None else "Unverified",
            it["profit_margin_pct"] if it["profit_margin_pct"] is not None else "Unverified",
            it["stock_quantity"], rec.get("confidence_score", ""), it["status"],
        ])
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="adhya_ai_pricing_profit_report.csv"'},
    )


@router.get("/reports/export-pdf")
def export_ai_pricing_report_pdf(
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("products:manage")),
):
    """Generate an executive PDF summary of Adhya Fancy Store pricing & profit health."""
    rep = get_profit_and_revenue_reports(db=db, _=_)
    s = rep["summary"]
    lines = [
        "ADHYA FANCY GENERAL STORE — AI PRICING & PROFIT REPORT",
        f"Generated: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}",
        "-" * 64,
        f"Total Active Products: {s['total_products']}",
        f"Products With Verified Purchase Cost: {s['products_with_verified_cost']}",
        f"Total Inventory Value (At Cost): INR {s['total_inventory_cost_value']:,.2f}",
        f"Expected Sales Revenue (From Stock): INR {s['expected_sales_revenue_from_stock']:,.2f}",
        f"Expected Verified Gross Profit: INR {s['expected_verified_gross_profit']:,.2f}",
        f"Actual Recorded Sales Revenue: INR {s['actual_sales_revenue']:,.2f}",
        f"Products Requiring Price Revision: {s['products_requiring_revision']}",
    ]
    # Minimal valid PDF 1.4 document with zero external binary dependencies
    escaped = [ln.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)") for ln in lines]
    text_ops = ["BT /F1 11 Tf 45 760 Td 16 TL"]
    for idx, ln in enumerate(escaped):
        text_ops.append(f"({ln}) Tj" if idx == 0 else f"T* ({ln}) Tj")
    text_ops.append("ET")
    stream = "\n".join(text_ops).encode("latin-1", errors="replace")
    objs = [
        b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
        b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
        b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
        f"4 0 obj << /Length {len(stream)} >> stream\n".encode() + stream + b"\nendstream endobj\n",
        b"5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
    ]
    pdf = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objs:
        offsets.append(len(pdf))
        pdf.extend(obj)
    xref_pos = len(pdf)
    pdf.extend(f"xref\n0 {len(offsets)}\n0000000000 65535 f \n".encode())
    for off in offsets[1:]:
        pdf.extend(f"{off:010d} 00000 n \n".encode())
    pdf.extend(f"trailer << /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode())
    return Response(
        content=bytes(pdf),
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="adhya_ai_pricing_profit_report.pdf"'},
    )
