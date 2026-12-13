import { NextRequest, NextResponse } from "next/server";
import { catalogueData } from "@/lib/snapshotStore";

export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization") || "";
  if (!auth.includes("vercel-admin-session")) {
    return NextResponse.json({ detail: "Insufficient role privileges." }, { status: 403 });
  }
  const prods = catalogueData.products;
  const withImg = prods.filter((p) => (p.images || []).length > 0).length;
  return NextResponse.json({
    summary: {
      total_categories: catalogueData.categories.length,
      total_products: prods.length,
      total_images_imported: withImg,
      successfully_mapped_products: withImg,
      products_with_missing_images: prods.length - withImg,
      duplicate_images: 0,
      images_pending_approval: 0,
    },
    categories: [],
    missing_image_products: [],
  });
}
