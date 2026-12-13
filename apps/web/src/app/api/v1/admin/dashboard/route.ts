import { NextRequest, NextResponse } from "next/server";
import { catalogueData } from "@/lib/snapshotStore";

function isStaff(req: NextRequest): boolean {
  const auth = req.headers.get("authorization") || "";
  return auth.includes("vercel-admin-session");
}

export async function GET(req: NextRequest) {
  if (!isStaff(req)) {
    return NextResponse.json({ detail: "Insufficient role privileges." }, { status: 403 });
  }
  return NextResponse.json({
    revenue: { total: 0, today: 0, weekly: 0, monthly: 0 },
    orders: { total: 0, pending: 0, completed: 0, cancelled: 0 },
    catalogue: {
      total_products: catalogueData.products.length,
      low_stock_products: 0,
    },
    customers: { total: 1 },
    services: { printing_jobs: 0, customization_jobs: 0, b2b_requests: 0 },
    recent_orders: [],
  });
}
