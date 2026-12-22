import { NextRequest, NextResponse } from "next/server";
import { catalogueData } from "@/lib/snapshotStore";

export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization") || "";
  if (!auth.includes("vercel-admin-session") && !auth.startsWith("Bearer ")) {
    return NextResponse.json({ detail: "Insufficient role privileges." }, { status: 403 });
  }
  const period = req.nextUrl.searchParams.get("period") || "30d";
  const products = catalogueData.products;
  const outOfStock = products.filter((p) => Number(p.available_stock || 0) <= 0).length;

  return NextResponse.json({
    period,
    summary: {
      gross_sales: 0,
      net_sales: 0,
      discounts: 0,
      tax: 0,
      refunds: 0,
      order_count: 0,
      average_order_value: 0,
      retail_revenue: 0,
      wholesale_revenue: 0,
      printing_revenue: 0,
      customized_gift_revenue: 0,
    },
    order_distribution: {
      pending: 0,
      confirmed: 0,
      processing: 0,
      packed: 0,
      shipped: 0,
      out_for_delivery: 0,
      delivered: 0,
      cancelled: 0,
      returned: 0,
    },
    top_products: [],
    alerts: [
      { type: "critical", title: "Out-of-Stock Variants", count: outOfStock, tab: "inventory" },
      { type: "warning", title: "Pending Order Confirmations", count: 0, tab: "orders" },
      { type: "warning", title: "Pending UPI Verifications", count: 0, tab: "payments" },
      { type: "info", title: "Refund Requests Pending", count: 0, tab: "refunds" },
      { type: "info", title: "Printing Jobs Waiting Approval", count: 0, tab: "printing" },
    ],
    activity_feed: [],
  });
}
