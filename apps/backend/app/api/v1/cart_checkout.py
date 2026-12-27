from datetime import datetime, timezone
from decimal import Decimal
import secrets
from typing import Optional
from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import select, update
from sqlalchemy.orm import Session, selectinload

from app.core.database import get_db
from app.core.delivery_service import validate_full_delivery_address
from app.core.deps import get_current_user, get_current_user_optional, require_permissions
from app.models.auth import User
from app.models.catalogue import Product, ProductVariant
from app.models.commerce import (
    Cart,
    CartItem,
    Coupon,
    CouponRedemption,
    Invoice,
    Order,
    OrderItem,
    OrderStatusHistory,
)
from app.models.customer import BusinessProfile
from app.models.delivery import (
    BengaluruLocality,
    BengaluruZone,
    DeliveryArea,
    DeliverySetting,
    PickupRecord,
    Shipment,
    ShippingZone,
)
from app.models.inventory import Inventory, StockLocation, StockMovement

router = APIRouter(tags=["Cart, Coupons & Checkout"])


def _get_or_create_cart(db: Session, user: Optional[User], guest_token: Optional[str]) -> Cart:
    if user:
        cart = db.execute(select(Cart).options(selectinload(Cart.items)).where(Cart.user_id == user.id)).scalar_one_or_none()
        if not cart:
            cart = Cart(user_id=user.id)
            db.add(cart)
            db.flush()
        return cart
    if not guest_token:
        guest_token = secrets.token_hex(16)
    cart = db.execute(select(Cart).options(selectinload(Cart.items)).where(Cart.guest_token == guest_token)).scalar_one_or_none()
    if not cart:
        cart = Cart(guest_token=guest_token)
        db.add(cart)
        db.flush()
    return cart


def _calculate_cart_totals(db: Session, cart: Cart, user: Optional[User], pin_code: Optional[str] = None, fulfilment_type: str = "home_delivery") -> dict:
    is_approved_b2b = False
    if user:
        if getattr(user, "customer_type", "individual") in ("wholesale", "business"):
            is_approved_b2b = True
        else:
            bp = db.execute(select(BusinessProfile).where(BusinessProfile.user_id == user.id, BusinessProfile.is_approved == True)).scalar_one_or_none()
            is_approved_b2b = bp is not None

    active_items = []
    saved_items = []
    price_changes = []
    subtotal = Decimal("0.00")
    tax_total = Decimal("0.00")

    for ci in cart.items:
        prod = db.get(Product, ci.product_id)
        var = db.get(ProductVariant, ci.variant_id)
        if not prod or not var or prod.status != "active":
            continue
        unit_price = var.selling_price
        if is_approved_b2b and var.wholesale_price and ci.quantity >= prod.wholesale_min_qty:
            unit_price = var.wholesale_price

        prev_price = ci.added_unit_price
        price_changed = bool(prev_price is not None and prev_price != unit_price)
        if price_changed and not ci.saved_for_later:
            price_changes.append({
                "cart_item_id": ci.id,
                "product_id": prod.id,
                "product_name": prod.name,
                "previous_unit_price": float(prev_price),
                "current_unit_price": float(unit_price),
            })

        line_sub = unit_price * ci.quantity
        line_tax = (line_sub * prod.gst_rate / Decimal("100.00")).quantize(Decimal("0.01"))
        entry = {
            "id": ci.id,
            "product_id": prod.id,
            "variant_id": var.id,
            "product_name": prod.name,
            "slug": prod.slug,
            "sku": var.sku,
            "variant_title": var.title,
            "image_url": prod.images[0].image_url if prod.images else None,
            "quantity": ci.quantity,
            "unit_price": float(unit_price),
            "previous_unit_price": float(prev_price) if prev_price is not None else float(unit_price),
            "price_changed": price_changed,
            "gst_rate": float(prod.gst_rate),
            "tax_amount": float(line_tax),
            "line_total": float(line_sub),
            "saved_for_later": ci.saved_for_later,
        }
        if ci.saved_for_later:
            saved_items.append(entry)
        else:
            active_items.append(entry)
            subtotal += line_sub
            tax_total += line_tax

    discount = Decimal("0.00")
    coupon_info = None
    if cart.coupon_code and subtotal > 0:
        coupon = db.execute(select(Coupon).where(Coupon.code == cart.coupon_code.upper(), Coupon.is_active == True)).scalar_one_or_none()
        now = datetime.now(timezone.utc)
        if coupon and subtotal >= coupon.min_order_value:
            valid_time = True
            if coupon.expires_at:
                exp = coupon.expires_at if coupon.expires_at.tzinfo else coupon.expires_at.replace(tzinfo=timezone.utc)
                if exp < now:
                    valid_time = False
            if coupon.usage_limit is not None and coupon.times_used >= coupon.usage_limit:
                valid_time = False
            if valid_time:
                if coupon.discount_type == "percentage":
                    discount = (subtotal * coupon.discount_value / Decimal("100.00")).quantize(Decimal("0.01"))
                    if coupon.max_discount_amount and discount > coupon.max_discount_amount:
                        discount = coupon.max_discount_amount
                else:
                    discount = min(subtotal, coupon.discount_value)
                coupon_info = {"code": coupon.code, "discount_amount": float(discount)}

    ds = db.execute(select(DeliverySetting)).scalar_one_or_none()
    min_order_val = ds.minimum_order_value if ds else Decimal("500.00")
    min_enabled = ds.home_delivery_minimum_enabled if ds else True
    free_enabled = ds.free_delivery_enabled if ds else True
    configured_charge = ds.delivery_charge if ds else Decimal("0.00")
    store_pickup_enabled = ds.store_pickup_enabled if ds else True

    # Eligible merchandise subtotal = subtotal after product/coupon discounts, before GST & delivery
    eligible_subtotal = max(Decimal("0.00"), subtotal - discount)
    home_delivery_eligible = (not min_enabled) or (eligible_subtotal >= min_order_val)
    remaining_for_home_delivery = max(Decimal("0.00"), min_order_val - eligible_subtotal) if min_enabled else Decimal("0.00")

    delivery_charge = Decimal("0.00")
    if fulfilment_type == "home_delivery" and eligible_subtotal > 0:
        if home_delivery_eligible:
            delivery_charge = Decimal("0.00") if free_enabled else configured_charge
        else:
            delivery_charge = Decimal("0.00")

    total = max(Decimal("0.00"), subtotal - discount + tax_total + delivery_charge)
    return {
        "cart_id": cart.id,
        "guest_token": cart.guest_token,
        "items": active_items,
        "saved_for_later": saved_items,
        "price_changes": price_changes,
        "has_price_changes": len(price_changes) > 0,
        "coupon": coupon_info,
        "subtotal": float(subtotal),
        "discount_amount": float(discount),
        "eligible_subtotal": float(eligible_subtotal),
        "tax_amount": float(tax_total),
        "delivery_charge": float(delivery_charge),
        "total_amount": float(total),
        "delivery_policy": {
            "minimum_order_value": float(min_order_val),
            "home_delivery_minimum_enabled": min_enabled,
            "home_delivery_eligible": home_delivery_eligible,
            "remaining_amount": float(remaining_for_home_delivery),
            "free_delivery_qualified": home_delivery_eligible and free_enabled and eligible_subtotal > 0,
            "store_pickup_enabled": store_pickup_enabled,
        },
    }


class CartItemAdd(BaseModel):
    product_id: int
    variant_id: Optional[int] = None
    quantity: int = Field(default=1, ge=1, le=1000)


class CartItemUpdate(BaseModel):
    quantity: Optional[int] = Field(default=None, ge=1, le=1000)
    saved_for_later: Optional[bool] = None


@router.get("/cart")
def get_cart(
    x_guest_token: Optional[str] = Header(default=None),
    user: Optional[User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db),
):
    cart = _get_or_create_cart(db, user, x_guest_token)
    db.commit()
    return _calculate_cart_totals(db, cart, user)


@router.post("/cart/acknowledge-price-changes")
def acknowledge_cart_price_changes(
    x_guest_token: Optional[str] = Header(default=None),
    user: Optional[User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db),
):
    cart = _get_or_create_cart(db, user, x_guest_token)
    for ci in cart.items:
        var = db.get(ProductVariant, ci.variant_id)
        if var:
            ci.added_unit_price = var.selling_price
    db.commit()
    db.refresh(cart)
    return _calculate_cart_totals(db, cart, user)


@router.post("/cart/items")
def add_to_cart(
    payload: CartItemAdd,
    x_guest_token: Optional[str] = Header(default=None),
    user: Optional[User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db),
):
    prod = db.get(Product, payload.product_id)
    if not prod or prod.status != "active" or prod.publication_status != "published":
        raise HTTPException(status_code=404, detail="Product not found or not available for purchase.")
    variant_id = payload.variant_id
    if not variant_id:
        var = db.execute(select(ProductVariant).where(ProductVariant.product_id == prod.id, ProductVariant.is_active == True)).scalar_one_or_none()
        if not var:
            raise HTTPException(status_code=400, detail="No active variant found.")
        variant_id = var.id
    else:
        var = db.get(ProductVariant, variant_id)
        if not var:
            raise HTTPException(status_code=404, detail="Variant not found.")

    # BUG-001: Never allow purchasing unpriced products (selling_price <= 0)
    if (var.selling_price is None or var.selling_price <= 0) or (prod.selling_price is None or prod.selling_price <= 0):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"'{prod.name}' does not have a verified selling price yet and cannot be added to cart.",
        )

    cart = _get_or_create_cart(db, user, x_guest_token)
    existing = db.execute(
        select(CartItem).where(CartItem.cart_id == cart.id, CartItem.variant_id == variant_id, CartItem.saved_for_later == False)
    ).scalar_one_or_none()
    requested_qty = (existing.quantity if existing else 0) + payload.quantity

    # Enforce stock availability when a tracked inventory record exists (BUG-001 & BUG-018)
    if prod.track_inventory:
        inv = db.execute(
            select(Inventory).where(Inventory.variant_id == variant_id)
        ).scalars().first()
        if inv is not None and inv.quantity_available < requested_qty:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Only {inv.quantity_available} unit(s) available in stock for '{prod.name}'.",
            )

    if existing:
        existing.quantity = requested_qty
        existing.added_unit_price = var.selling_price
    else:
        db.add(CartItem(cart_id=cart.id, product_id=prod.id, variant_id=variant_id, quantity=payload.quantity, added_unit_price=var.selling_price))
    db.commit()
    db.refresh(cart)
    return _calculate_cart_totals(db, cart, user)


@router.patch("/cart/items/{item_id}")
def update_cart_item(
    item_id: int,
    payload: CartItemUpdate,
    x_guest_token: Optional[str] = Header(default=None),
    user: Optional[User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db),
):
    cart = _get_or_create_cart(db, user, x_guest_token)
    item = db.execute(select(CartItem).where(CartItem.id == item_id, CartItem.cart_id == cart.id)).scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=404, detail="Cart item not found.")
    if payload.quantity is not None:
        prod = db.get(Product, item.product_id)
        if prod and prod.track_inventory:
            inv = db.execute(select(Inventory).where(Inventory.variant_id == item.variant_id)).scalars().first()
            if inv is not None and inv.quantity_available < payload.quantity:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Only {inv.quantity_available} unit(s) available in stock for '{prod.name}'.",
                )
        item.quantity = payload.quantity
    if payload.saved_for_later is not None:
        item.saved_for_later = payload.saved_for_later
    db.commit()
    db.refresh(cart)
    return _calculate_cart_totals(db, cart, user)


@router.delete("/cart/items/{item_id}")
def remove_cart_item(
    item_id: int,
    x_guest_token: Optional[str] = Header(default=None),
    user: Optional[User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db),
):
    cart = _get_or_create_cart(db, user, x_guest_token)
    item = db.execute(select(CartItem).where(CartItem.id == item_id, CartItem.cart_id == cart.id)).scalar_one_or_none()
    if item:
        db.delete(item)
        db.commit()
    db.refresh(cart)
    return _calculate_cart_totals(db, cart, user)


@router.post("/cart/merge")
def merge_guest_cart(
    x_guest_token: str = Header(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    guest_cart = db.execute(select(Cart).options(selectinload(Cart.items)).where(Cart.guest_token == x_guest_token)).scalar_one_or_none()
    user_cart = _get_or_create_cart(db, user, None)
    if guest_cart:
        for gi in guest_cart.items:
            existing = db.execute(
                select(CartItem).where(CartItem.cart_id == user_cart.id, CartItem.variant_id == gi.variant_id)
            ).scalar_one_or_none()
            if existing:
                existing.quantity += gi.quantity
            else:
                db.add(CartItem(cart_id=user_cart.id, product_id=gi.product_id, variant_id=gi.variant_id, quantity=gi.quantity, saved_for_later=gi.saved_for_later))
        db.delete(guest_cart)
    db.commit()
    db.refresh(user_cart)
    return _calculate_cart_totals(db, user_cart, user)


class CouponApply(BaseModel):
    code: str


@router.post("/cart/coupon")
def apply_coupon(
    payload: CouponApply,
    x_guest_token: Optional[str] = Header(default=None),
    user: Optional[User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db),
):
    code = payload.code.strip().upper()
    coupon = db.execute(select(Coupon).where(Coupon.code == code, Coupon.is_active == True)).scalar_one_or_none()
    if not coupon:
        raise HTTPException(status_code=404, detail="Invalid or inactive coupon code.")
    cart = _get_or_create_cart(db, user, x_guest_token)
    cart.coupon_code = code
    db.commit()
    db.refresh(cart)
    return _calculate_cart_totals(db, cart, user)


# ---------- Coupons Admin ----------

class CouponCreate(BaseModel):
    code: str
    description: Optional[str] = None
    discount_type: str = Field(pattern="^(percentage|fixed)$")
    discount_value: Decimal
    min_order_value: Decimal = Decimal("0.00")
    max_discount_amount: Optional[Decimal] = None
    usage_limit: Optional[int] = None


@router.get("/coupons")
def list_coupons(db: Session = Depends(get_db), _: User = Depends(require_permissions("coupons:manage"))):
    rows = db.execute(select(Coupon).order_by(Coupon.id.desc())).scalars().all()
    return {
        "coupons": [
            {
                "id": c.id,
                "code": c.code,
                "discount_type": c.discount_type,
                "discount_value": float(c.discount_value),
                "min_order_value": float(c.min_order_value),
                "times_used": c.times_used,
                "is_active": c.is_active,
            }
            for c in rows
        ]
    }


@router.post("/coupons", status_code=status.HTTP_201_CREATED)
def create_coupon(
    payload: CouponCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_permissions("coupons:manage")),
):
    code = payload.code.strip().upper()
    if db.execute(select(Coupon).where(Coupon.code == code)).scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Coupon code already exists.")
    c = Coupon(**{**payload.model_dump(), "code": code})
    db.add(c)
    db.commit()
    db.refresh(c)
    return {"id": c.id, "code": c.code}


# ---------- Checkout ----------

class CheckoutRequest(BaseModel):
    idempotency_key: str = Field(min_length=8, max_length=128)
    fulfilment_type: str = Field(default="home_delivery", pattern="^(home_delivery|store_pickup)$")
    payment_method: str = Field(default="cod", pattern="^(cod|razorpay|upi_qr|cashfree|upi|card|netbanking|wallet)$")
    shipping_address: dict = Field(default_factory=dict)
    billing_address: dict = Field(default_factory=dict)
    guest_email: Optional[str] = None
    guest_phone: Optional[str] = None
    customer_notes: Optional[str] = None
    po_reference: Optional[str] = None


@router.post("/checkout", status_code=status.HTTP_201_CREATED)
def place_order(
    payload: CheckoutRequest,
    x_guest_token: Optional[str] = Header(default=None),
    user: Optional[User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db),
):
    # Idempotency check
    existing_order = db.execute(select(Order).where(Order.idempotency_key == payload.idempotency_key)).scalar_one_or_none()
    if existing_order:
        return {
            "order_id": existing_order.id,
            "order_number": existing_order.order_number,
            "total_amount": float(existing_order.total_amount),
            "order_status": existing_order.order_status,
            "payment_status": existing_order.payment_status,
            "idempotent_replay": True,
        }

    if not user and not (payload.guest_email or payload.guest_phone):
        raise HTTPException(status_code=400, detail="Guest email or phone is required for guest checkout.")

    cart = _get_or_create_cart(db, user, x_guest_token)
    active_items = [ci for ci in cart.items if not ci.saved_for_later]
    if not active_items:
        raise HTTPException(status_code=400, detail="Your cart is empty.")

    totals = _calculate_cart_totals(db, cart, user, fulfilment_type=payload.fulfilment_type)

    # Feature 3: Strict backend enforcement of ₹500 minimum order value for Home Delivery
    policy = totals["delivery_policy"]
    if payload.fulfilment_type == "home_delivery" and policy["home_delivery_minimum_enabled"] and not policy["home_delivery_eligible"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Minimum order value for home delivery is ₹{int(policy['minimum_order_value'])}. "
                f"You need to add products worth ₹{policy['remaining_amount']:.2f} to qualify for free home delivery, or choose Store Pickup."
            ),
        )

    # Authoritative Centralized Bengaluru & PIN-Code Validation on Checkout
    shipping_snap = dict(payload.shipping_address or {})
    if payload.fulfilment_type == "home_delivery":
        pin = str(shipping_snap.get("pin_code") or shipping_snap.get("pincode") or "").strip()
        city = str(shipping_snap.get("city") or "Bengaluru").strip()
        loc_id = int(shipping_snap["locality_id"]) if shipping_snap.get("locality_id") else None
        zone_id = int(shipping_snap["zone_id"]) if shipping_snap.get("zone_id") else None
        if loc_id is not None or pin:
            val = validate_full_delivery_address(
                db,
                city=city,
                pin_code=pin or (db.get(BengaluruLocality, loc_id).pincode if loc_id and db.get(BengaluruLocality, loc_id) else ""),
                zone_id=zone_id,
                locality_id=loc_id,
                order_amount=float(totals["eligible_subtotal"]),
            )
            if not val["valid"]:
                raise HTTPException(status_code=400, detail=val["error"])
            if val.get("zone_id"):
                shipping_snap["zone_id"] = val["zone_id"]
                shipping_snap["zone_name"] = val.get("zone_name")
            if val.get("locality_id"):
                shipping_snap["locality_id"] = val["locality_id"]
                shipping_snap["locality_name"] = val.get("locality_name")
            if val.get("post_office_name"):
                shipping_snap["post_office_name"] = val["post_office_name"]
            shipping_snap["pin_code"] = val.get("pin_code") or pin

    # Transactional inventory reservation with row-level lock
    primary_loc = db.execute(
        select(StockLocation).where(StockLocation.is_primary == True).with_for_update()
    ).scalar_one_or_none()
    if not primary_loc:
        raise HTTPException(status_code=500, detail="No primary stock location configured.")

    order_items_to_create = []
    for ci in active_items:
        prod = db.get(Product, ci.product_id)
        var = db.get(ProductVariant, ci.variant_id)
        if not prod or not var or prod.status != "active":
            raise HTTPException(status_code=400, detail="One or more items are no longer available.")

        if prod.track_inventory:
            inv = db.execute(
                select(Inventory)
                .where(Inventory.location_id == primary_loc.id, Inventory.variant_id == var.id)
                .with_for_update()
            ).scalar_one_or_none()
            if inv is not None:
                upd = db.execute(
                    update(Inventory)
                    .where(
                        Inventory.id == inv.id,
                        (Inventory.quantity_on_hand - Inventory.quantity_reserved) >= ci.quantity,
                    )
                    .values(quantity_reserved=Inventory.quantity_reserved + ci.quantity)
                )
                if upd.rowcount == 0:
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail=f"Insufficient stock for '{prod.name}'. Only {inv.quantity_available} unit(s) available.",
                    )
                db.refresh(inv)
            else:
                inv = Inventory(
                    location_id=primary_loc.id,
                    product_id=prod.id,
                    variant_id=var.id,
                    quantity_on_hand=0,
                    quantity_reserved=ci.quantity,
                )
                db.add(inv)
                db.flush()
            db.add(StockMovement(
                inventory_id=inv.id,
                movement_type="reserve",
                quantity_delta=-ci.quantity,
                balance_after=inv.quantity_available,
                reference_type="checkout_reserve",
                note=f"Reserved for checkout {payload.idempotency_key[:12]}",
                actor_user_id=user.id if user else None,
            ))

        # Server-side price lookup
        unit_price = var.selling_price
        line_sub = unit_price * ci.quantity
        line_tax = (line_sub * prod.gst_rate / Decimal("100.00")).quantize(Decimal("0.01"))
        order_items_to_create.append(
            OrderItem(
                product_id=prod.id,
                variant_id=var.id,
                product_name=prod.name,
                sku=var.sku,
                variant_label=var.title,
                quantity=ci.quantity,
                unit_price=unit_price,
                gst_rate=prod.gst_rate,
                tax_amount=line_tax,
                line_total=line_sub,
            )
        )

    order = Order(
        order_number=f"ORD-{secrets.token_hex(4).upper()}",
        idempotency_key=payload.idempotency_key,
        user_id=user.id if user else None,
        guest_email=payload.guest_email,
        guest_phone=payload.guest_phone,
        order_type="b2b" if payload.po_reference else "b2c",
        fulfilment_type=payload.fulfilment_type,
        order_status="confirmed" if payload.payment_method == "cod" else "pending",
        payment_status="pending",
        payment_method=payload.payment_method,
        subtotal=Decimal(str(totals["subtotal"])),
        discount_amount=Decimal(str(totals["discount_amount"])),
        tax_amount=Decimal(str(totals["tax_amount"])),
        delivery_charge=Decimal(str(totals["delivery_charge"])),
        total_amount=Decimal(str(totals["total_amount"])),
        coupon_code=cart.coupon_code,
        shipping_address_snapshot=shipping_snap,
        billing_address_snapshot=payload.billing_address or shipping_snap,
        customer_notes=payload.customer_notes,
        po_reference=payload.po_reference,
    )
    db.add(order)
    db.flush()
    order.order_number = f"RSR-{order.id:06d}"

    for oi in order_items_to_create:
        oi.order_id = order.id
        db.add(oi)

    db.add(OrderStatusHistory(
        order_id=order.id,
        status=order.order_status,
        note="Order placed",
        actor_user_id=user.id if user else None,
    ))

    if payload.fulfilment_type == "store_pickup":
        db.add(PickupRecord(order_id=order.id, pickup_code=secrets.token_hex(3).upper()))
    else:
        db.add(Shipment(order_id=order.id, status="pending"))

    if cart.coupon_code and totals["discount_amount"] > 0:
        coupon = db.execute(select(Coupon).where(Coupon.code == cart.coupon_code)).scalar_one_or_none()
        if coupon:
            coupon.times_used += 1
            db.add(CouponRedemption(
                coupon_id=coupon.id,
                user_id=user.id if user else None,
                order_id=order.id,
                discount_applied=Decimal(str(totals["discount_amount"])),
            ))

    # Clear active cart items
    for ci in active_items:
        db.delete(ci)
    cart.coupon_code = None

    # Create Invoice record
    db.add(Invoice(
        order_id=order.id,
        invoice_number=f"INV-{order.id:06d}",
        taxable_amount=order.subtotal - order.discount_amount,
        cgst_amount=(order.tax_amount / Decimal("2.00")).quantize(Decimal("0.01")),
        sgst_amount=(order.tax_amount / Decimal("2.00")).quantize(Decimal("0.01")),
        total_amount=order.total_amount,
    ))

    db.commit()

    # Trigger real-time Customer & Admin notifications (in-app + SSE + Email) after order is safely committed
    try:
        from app.core.notifications import format_payment_status_label, trigger_order_placed_notifications
        db.refresh(order)
        trigger_order_placed_notifications(db, order, user)
        pay_label = format_payment_status_label(order)
    except Exception:
        pay_label = "Pending – Cash on Delivery" if order.payment_method == "cod" else "Pending"

    return {
        "order_id": order.id,
        "order_number": order.order_number,
        "total_amount": float(order.total_amount),
        "subtotal": float(order.subtotal),
        "delivery_charge": float(order.delivery_charge),
        "order_status": order.order_status,
        "payment_status": order.payment_status,
        "payment_status_label": pay_label,
        "payment_method": order.payment_method,
        "fulfilment_type": order.fulfilment_type,
        "created_at": order.created_at.isoformat() if order.created_at else None,
        "shipping_address": order.shipping_address_snapshot or {},
        "items": [
            {
                "product_name": it.product_name,
                "sku": it.sku,
                "quantity": it.quantity,
                "unit_price": float(it.unit_price),
                "line_total": float(it.line_total),
            }
            for it in order_items_to_create
        ],
    }
