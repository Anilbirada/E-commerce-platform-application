import { NextResponse } from "next/server";
import { cookies } from "next/headers";

export async function GET() {
  const store = await cookies();
  let orders: any[] = [];
  try {
    const raw = store.get("rsr_customer_orders")?.value;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) orders = parsed;
    }
  } catch {
    orders = [];
  }
  return NextResponse.json({ orders });
}
