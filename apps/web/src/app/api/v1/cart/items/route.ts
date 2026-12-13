import { NextRequest, NextResponse } from "next/server";
import { buildCartResponse, readCartCookie } from "@/lib/cartCookie";

export async function POST(req: NextRequest) {
  const body = await req.json();
  const items = await readCartCookie();
  const productId = Number(body.product_id);
  const variantId = Number(body.variant_id || 0);
  const qty = Math.max(1, Number(body.quantity || 1));

  const existing = items.find((i) => i.product_id === productId && i.variant_id === variantId);
  if (existing) {
    existing.quantity += qty;
  } else {
    items.push({ id: Date.now(), product_id: productId, variant_id: variantId, quantity: qty });
  }

  const res = NextResponse.json(buildCartResponse(items));
  res.cookies.set("rsr_vercel_cart", JSON.stringify(items), { path: "/", maxAge: 60 * 60 * 24 * 14 });
  return res;
}
