import { NextResponse } from "next/server";
import { catalogueData } from "@/lib/snapshotStore";

export async function GET() {
  const featured = catalogueData.products.filter((p) => p.is_featured).slice(0, 8);
  const deals = catalogueData.products.filter((p) => p.is_deal_of_day).slice(0, 8);
  return NextResponse.json({
    settings: catalogueData.settings,
    categories: catalogueData.categories,
    featured,
    deals,
  });
}
