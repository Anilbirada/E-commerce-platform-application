import { NextResponse } from "next/server";
import { catalogueData } from "@/lib/snapshotStore";

export async function GET() {
  const all = catalogueData.products;
  const featured = all.filter((p) => p.is_featured).slice(0, 12);
  const trending = all.filter((p) => p.is_trending).slice(0, 12);
  const priced = all.filter((p) => p.price_status === "configured");
  return NextResponse.json({
    settings: catalogueData.settings,
    categories: catalogueData.categories,
    featured: featured.length ? featured : all.slice(0, 12),
    deals: priced.length ? priced.slice(0, 8) : (trending.length ? trending : all.slice(12, 20)),
  });
}
