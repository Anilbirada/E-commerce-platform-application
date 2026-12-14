import { NextRequest, NextResponse } from "next/server";
import { buildCookieOptions } from "@/lib/authRegistry";
import {
  buildCartResponse,
  CART_COOKIE,
  COUPON_COOKIE,
  readCartCookie,
  readCouponCookie,
} from "@/lib/cartCookie";
import { checkPinServiceability } from "@/lib/deliveryService";
import {
  encodeOrdersCookie,
  ORDERS_COOKIE,
  readAllOrders,
  rememberOrderInMemory,
  StoredOrderRecord,
} from "@/lib/orderStore";
import { fromPaise, toPaise } from "@/lib/pricingEngine";
import { resolveAuthenticatedCustomerId } from "@/lib/wishlistStore";

export async function POST(req: NextRequest) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ detail: "Invalid JSON body." }, { status: 400 });
  }

  const [items, coupon, customerId] = await Promise.all([
    readCartCookie(),
    readCouponCookie(),
    resolveAuthenticatedCustomerId(req),
  ]);

  if (!items.length) {
    return NextResponse.json({ detail: "Your cart is empty." }, { status: 400 });
  }

  const fulfilmentType = body.fulfilment_type === "store_pickup" ? "store_pickup" : "home_delivery";
  const summary = buildCartResponse(items, coupon, fulfilmentType);
  if (!summary.items.length || summary.subtotal <= 0) {
    return NextResponse.json(
      { detail: "No priced items found in your cart. Please add configured products." },
      { status: 400 }
    );
  }

  let deliveryCharge = summary.delivery_charge;
  const shippingAddr = body.shipping_address || {};

  if (fulfilmentType === "home_delivery") {
    const pin = String(shippingAddr.pin_code || "").trim();
    const pinCheck = await checkPinServiceability(pin);
    if (!pinCheck.valid_format) {
      return NextResponse.json(
        { detail: "Please enter a valid 6-digit PIN code." },
        { status: 400 }
      );
    }
    if (!pinCheck.serviceable) {
      return NextResponse.json(
        {
          detail:
            "Unable to deliver the product to this location. Please change the PIN code.",
        },
        { status: 400 }
      );
    }
    if (pinCheck.min_order_amount && summary.subtotal < pinCheck.min_order_amount) {
      return NextResponse.json(
        {
          detail: `Minimum order amount for PIN ${pin} is ₹${pinCheck.min_order_amount}.`,
        },
        { status: 400 }
      );
    }
    const areaFreeAbove = pinCheck.free_shipping_above ?? 499;
    deliveryCharge =
      summary.coupon?.code === "FREESHIP" || summary.subtotal >= areaFreeAbove
        ? 0
        : pinCheck.base_charge ?? 40;
  } else {
    deliveryCharge = 0;
  }

  const totalAmount = fromPaise(
    Math.max(
      0,
      toPaise(summary.subtotal) -
        toPaise(summary.discount_amount) +
        toPaise(summary.tax_amount) +
        toPaise(deliveryCharge)
    )
  );

  const paymentMethod = String(body.payment_method || "cod");
  const isOnlinePaid = paymentMethod !== "cod" && body.payment_verified === true;
  const orderId = Date.now();
  const orderNumber = `RSR-${Math.floor(100000 + Math.random() * 900000)}`;

  const orderRecord: StoredOrderRecord = {
    id: orderId,
    order_id: orderId,
    order_number: orderNumber,
    customer_id: customerId || 0,
    subtotal: summary.subtotal,
    discount_amount: summary.discount_amount,
    tax_amount: summary.tax_amount,
    delivery_charge: deliveryCharge,
    total_amount: totalAmount,
    order_status: paymentMethod === "cod" ? "confirmed" : "pending",
    payment_status: isOnlinePaid ? "paid" : "pending",
    payment_method: paymentMethod,
    refund_status: "not_applicable",
    fulfilment_type: fulfilmentType,
    shipping_address: shippingAddr,
    item_count: summary.items.reduce((acc: number, it: any) => acc + it.quantity, 0),
    items: summary.items.map((it: any) => ({
      product_id: it.product_id,
      product_name: it.product_name,
      quantity: it.quantity,
      unit_price: it.unit_price,
      line_total: it.line_total,
      image_url: it.image_url,
    })),
    created_at: new Date().toISOString(),
  };

  rememberOrderInMemory(orderRecord);
  const existingOrders = await readAllOrders();
  const updatedOrders = [orderRecord, ...existingOrders.filter((o) => o.id !== orderId)].slice(0, 15);

  const res = NextResponse.json(orderRecord, { status: 201 });
  res.cookies.set(CART_COOKIE, "[]", { path: "/", maxAge: 0 });
  res.cookies.set(COUPON_COOKIE, "", { path: "/", maxAge: 0 });
  res.cookies.set(ORDERS_COOKIE, encodeOrdersCookie(updatedOrders), buildCookieOptions(60 * 60 * 24 * 30));
  return res;
}
