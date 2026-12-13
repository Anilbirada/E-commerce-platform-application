import { NextRequest, NextResponse } from "next/server";
import { buildCartResponse, readCartCookie } from "@/lib/cartCookie";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const body = await req.json();
  const items = await readCartCookie();
  const item = items.find((i) => String(i.id) === id);
  if (item && body.quantity) {
    item.quantity = Math.max(1, Number(body.quantity));
  }
  const res = NextResponse.json(buildCartResponse(items));
  res.cookies.set("rsr_vercel_cart", JSON.stringify(items), { path: "/", maxAge: 60 * 60 * 24 * 14 });
  return res;
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const items = (await readCartCookie()).filter((i) => String(i.id) !== id);
  const res = NextResponse.json(buildCartResponse(items));
  res.cookies.set("rsr_vercel_cart", JSON.stringify(items), { path: "/", maxAge: 60 * 60 * 24 * 14 });
  return res;
}
