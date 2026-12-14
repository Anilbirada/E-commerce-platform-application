import { NextRequest, NextResponse } from "next/server";
import { buildCookieOptions } from "@/lib/authRegistry";
import { catalogueData } from "@/lib/snapshotStore";
import {
  encodeWishlistMap,
  getCustomerWishlistProducts,
  readWishlistMap,
  resolveAuthenticatedCustomerId,
  setCustomerWishlistInMemory,
  WISHLIST_COOKIE,
} from "@/lib/wishlistStore";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ product_id: string }> }
) {
  const customerId = await resolveAuthenticatedCustomerId(req);
  if (!customerId) {
    return NextResponse.json(
      { detail: "Please sign in to save products to your wishlist." },
      { status: 401 }
    );
  }

  const { product_id } = await context.params;
  const pid = Number(product_id);
  const product = catalogueData.products.find((p) => p.id === pid);
  if (!product) {
    return NextResponse.json({ detail: "Product not found." }, { status: 404 });
  }

  const map = await readWishlistMap();
  const current = map[String(customerId)] || [];
  const next = current.includes(pid) ? current : [pid, ...current];
  map[String(customerId)] = next;
  setCustomerWishlistInMemory(customerId, next);

  const items = getCustomerWishlistProducts(map, customerId);
  const res = NextResponse.json({
    message: "Added to wishlist",
    wishlisted: true,
    items,
    count: items.length,
  });
  res.cookies.set(WISHLIST_COOKIE, encodeWishlistMap(map), buildCookieOptions(60 * 60 * 24 * 30));
  return res;
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ product_id: string }> }
) {
  const customerId = await resolveAuthenticatedCustomerId(req);
  if (!customerId) {
    return NextResponse.json(
      { detail: "Please sign in to manage your wishlist." },
      { status: 401 }
    );
  }

  const { product_id } = await context.params;
  const pid = Number(product_id);

  const map = await readWishlistMap();
  const current = map[String(customerId)] || [];
  const next = current.filter((id) => id !== pid);
  map[String(customerId)] = next;
  setCustomerWishlistInMemory(customerId, next);

  const items = getCustomerWishlistProducts(map, customerId);
  const res = NextResponse.json({
    message: "Removed from wishlist",
    wishlisted: false,
    items,
    count: items.length,
  });
  res.cookies.set(WISHLIST_COOKIE, encodeWishlistMap(map), buildCookieOptions(60 * 60 * 24 * 30));
  return res;
}
