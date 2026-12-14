import { NextResponse } from "next/server";
import { buildCartResponse, readCartCookie, readCouponCookie } from "@/lib/cartCookie";

export async function GET() {
  const [items, coupon] = await Promise.all([readCartCookie(), readCouponCookie()]);
  return NextResponse.json(buildCartResponse(items, coupon));
}
