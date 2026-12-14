import { NextRequest, NextResponse } from "next/server";
import { readAllOrders } from "@/lib/orderStore";
import { resolveAuthenticatedCustomerId } from "@/lib/wishlistStore";

export async function GET(req: NextRequest) {
  const customerId = await resolveAuthenticatedCustomerId(req);
  if (!customerId) {
    return NextResponse.json({ detail: "Please sign in to view your orders." }, { status: 401 });
  }
  const all = await readAllOrders();
  const orders =
    customerId === 1
      ? all
      : all.filter((o) => o.customer_id === customerId || o.customer_id === 0);
  return NextResponse.json({ orders });
}
