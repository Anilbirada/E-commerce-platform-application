import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  buildCartResponse,
  CART_COOKIE,
  COUPON_COOKIE,
  readCartCookie,
  readCouponCookie,
} from "@/lib/cartCookie";

const ORDERS_COOKIE = "rsr_customer_orders";

export async function POST(req: NextRequest) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ detail: "Invalid JSON body." }, { status: 400 });
  }

  const [items, coupon] = await Promise.all([readCartCookie(), readCouponCookie()]);
  if (!items.length) {
    return NextResponse.json({ detail: "Your cart is empty." }, { status: 400 });
  }

  const fulfilmentType = body.fulfilment_type || "home_delivery";
  const summary = buildCartResponse(items, coupon, fulfilmentType);
  if (!summary.items.length || summary.subtotal <= 0) {
    return NextResponse.json(
      { detail: "No priced items found in your cart. Please add configured products." },
      { status: 400 }
    );
  }

  const orderId = Date.now();
  const orderNumber = `RSR-${Math.floor(100000 + Math.random() * 900000)}`;
  const orderRecord = {
    id: orderId,
    order_id: orderId,
    order_number: orderNumber,
    subtotal: summary.subtotal,
    discount_amount: summary.discount_amount,
    tax_amount: summary.tax_amount,
    delivery_charge: summary.delivery_charge,
    total_amount: summary.total_amount,
    order_status: body.payment_method === "cod" ? "confirmed" : "pending",
    payment_status: "pending",
    payment_method: body.payment_method || "cod",
    fulfilment_type: fulfilmentType,
    item_count: summary.items.reduce((acc: number, it: any) => acc + it.quantity, 0),
    items: summary.items.map((it: any) => ({
      product_name: it.product_name,
      quantity: it.quantity,
      unit_price: it.unit_price,
      line_total: it.line_total,
      image_url: it.image_url,
    })),
    created_at: new Date().toISOString(),
  };

  const store = await cookies();
  let existingOrders: any[] = [];
  try {
    const raw = store.get(ORDERS_COOKIE)?.value;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) existingOrders = parsed;
    }
  } catch {
    existingOrders = [];
  }

  const updatedOrders = [orderRecord, ...existingOrders].slice(0, 10);

  const res = NextResponse.json(orderRecord, { status: 201 });
  res.cookies.set(CART_COOKIE, "[]", { path: "/", maxAge: 0 });
  res.cookies.set(COUPON_COOKIE, "", { path: "/", maxAge: 0 });
  res.cookies.set(ORDERS_COOKIE, JSON.stringify(updatedOrders), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
