import { NextRequest, NextResponse } from "next/server";
import { buildCartResponse, COUPON_COOKIE, readCartCookie } from "@/lib/cartCookie";
import { STORE_COUPONS } from "@/lib/pricingEngine";

export async function POST(req: NextRequest) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ detail: "Invalid JSON body." }, { status: 400 });
  }

  const code = String(body.code || "").trim().toUpperCase();
  const rule = STORE_COUPONS.find((c) => c.code === code);
  if (!rule) {
    return NextResponse.json(
      { detail: `Invalid coupon code "${code}". Try WELCOME10, SAVE50, or FREESHIP.` },
      { status: 400 }
    );
  }

  const items = await readCartCookie();
  const preview = buildCartResponse(items, code);
  if (preview.subtotal < rule.min_order_amount) {
    return NextResponse.json(
      { detail: `Coupon ${code} requires a minimum subtotal of ₹${rule.min_order_amount}.` },
      { status: 400 }
    );
  }

  const res = NextResponse.json(preview);
  res.cookies.set(COUPON_COOKIE, code, { path: "/", maxAge: 60 * 60 * 24 * 7 });
  return res;
}

export async function DELETE() {
  const items = await readCartCookie();
  const res = NextResponse.json(buildCartResponse(items, null));
  res.cookies.set(COUPON_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}
