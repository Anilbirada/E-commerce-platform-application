import { NextResponse } from "next/server";
import { catalogueData } from "@/lib/snapshotStore";

export async function GET() {
  const priced = catalogueData.products.filter((p) => p.price_status === "configured");
  const featured = priced.filter((p) => p.is_featured).slice(0, 8);
  const deals = priced.filter((p) => p.is_deal_of_day).slice(0, 8);
  return NextResponse.json({
    settings: catalogueData.settings,
    categories: catalogueData.categories,
    featured: featured.length ? featured : priced.slice(0, 8),
    deals: deals.length ? deals : priced.slice(8, 16),
  });
}
