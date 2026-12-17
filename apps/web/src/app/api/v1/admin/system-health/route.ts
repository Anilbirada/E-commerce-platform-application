import { NextResponse } from "next/server";
import { catalogueData } from "@/lib/snapshotStore";

export async function GET() {
  return NextResponse.json({
    backend: "operational",
    database: "connected",
    storage_backend: "local",
    storage_writable: true,
    products_count: catalogueData.products.length,
    orders_count: 0,
    timezone: "Asia/Kolkata",
    currency: "INR",
  });
}
