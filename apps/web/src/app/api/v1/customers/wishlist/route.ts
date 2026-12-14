import { NextRequest, NextResponse } from "next/server";
import {
  getCustomerWishlistProducts,
  readWishlistMap,
  resolveAuthenticatedCustomerId,
} from "@/lib/wishlistStore";

export async function GET(req: NextRequest) {
  const customerId = await resolveAuthenticatedCustomerId(req);
  if (!customerId) {
    return NextResponse.json({ detail: "Please sign in to view your wishlist." }, { status: 401 });
  }
  const map = await readWishlistMap();
  const items = getCustomerWishlistProducts(map, customerId);
  return NextResponse.json({ items, count: items.length });
}
