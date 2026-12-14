import { NextRequest, NextResponse } from "next/server";
import { readAllOrders } from "@/lib/orderStore";

export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization") || "";
  if (auth !== "Bearer vercel-admin-session") {
    return NextResponse.json({ detail: "Admin authorization required." }, { status: 403 });
  }
  const orders = await readAllOrders();
  return NextResponse.json({ orders });
}
