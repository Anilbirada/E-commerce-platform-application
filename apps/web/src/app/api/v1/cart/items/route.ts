import { NextRequest, NextResponse } from "next/server";
import { buildCartResponse, readCartCookie, readCouponCookie } from "@/lib/cartCookie";
import { catalogueData } from "@/lib/snapshotStore";

export async function POST(req: NextRequest) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ detail: "Invalid JSON body." }, { status: 400 });
  }

  const productId = Number(body.product_id);
  const variantId = Number(body.variant_id || 0);
  const qty = Math.max(1, Math.min(99, Number(body.quantity || 1)));

  const product = catalogueData.products.find((p) => p.id === productId);
  if (!product) {
    return NextResponse.json({ detail: "Product not found." }, { status: 404 });
  }

  const variant =
    product.variants?.find((v: any) => v.id === variantId) || product.variants?.[0];
  const unitPrice = Number(variant?.selling_price ?? product.selling_price ?? 0);
  if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
    return NextResponse.json(
      { detail: "Price is currently unavailable for this item. Please contact the store to confirm pricing." },
      { status: 400 }
    );
  }

  const items = await readCartCookie();
  const coupon = await readCouponCookie();
  const effectiveVariantId = variant?.id || variantId;

  const existing = items.find(
    (i) => i.product_id === productId && i.variant_id === effectiveVariantId
  );
  if (existing) {
    existing.quantity = Math.min(99, existing.quantity + qty);
  } else {
    items.push({
      id: Date.now(),
      product_id: productId,
      variant_id: effectiveVariantId,
      quantity: qty,
    });
  }

  const res = NextResponse.json(buildCartResponse(items, coupon));
  res.cookies.set("rsr_vercel_cart", JSON.stringify(items), {
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });
  return res;
}
