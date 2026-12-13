import { NextRequest, NextResponse } from "next/server";
import { buildCartResponse, readCartCookie } from "@/lib/cartCookie";

export async function POST(req: NextRequest) {
  const body = await req.json();
  const items = await readCartCookie();
  if (!items.length) {
    return NextResponse.json({ detail: "Your cart is empty." }, { status: 400 });
  }
  const summary = buildCartResponse(items);
  const orderNumber = `RSR-${Math.floor(100000 + Math.random() * 900000)}`;
  const res = NextResponse.json(
    {
      order_id: Date.now(),
      order_number: orderNumber,
      total_amount: summary.total_amount,
      order_status: body.payment_method === "cod" ? "confirmed" : "pending",
      payment_status: "pending",
      fulfilment_type: body.fulfilment_type || "home_delivery",
    },
    { status: 201 }
  );
  res.cookies.set("rsr_vercel_cart", "[]", { path: "/", maxAge: 0 });
  return res;
}
