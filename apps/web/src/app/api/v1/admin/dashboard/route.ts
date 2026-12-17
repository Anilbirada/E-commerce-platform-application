import { NextRequest, NextResponse } from "next/server";
import { catalogueData } from "@/lib/snapshotStore";

function isStaff(req: NextRequest): boolean {
  const auth = req.headers.get("authorization") || "";
  return auth.includes("vercel-admin-session") || auth.startsWith("Bearer ");
}

export async function GET(req: NextRequest) {
  if (!isStaff(req)) {
    return NextResponse.json({ detail: "Insufficient role privileges." }, { status: 403 });
  }
  const products = catalogueData.products;
  const lowStock = products.filter((p) => Number(p.available_stock || 0) <= 5).length;
  return NextResponse.json({
    revenue: { total: 0, today: 0, weekly: 0, monthly: 0, retail: 0, wholesale: 0, printing: 0 },
    orders: { total: 0, today: 0, retail: 0, wholesale: 0, pending: 0, completed: 0, cancelled: 0 },
    payments: { pending_verification: 0 },
    catalogue: {
      total_products: products.length,
      low_stock_products: lowStock,
    },
    customers: { total: 0 },
    services: { printing_jobs: 0, customization_jobs: 0, b2b_requests: 0 },
    recent_orders: [],
  });
}
