import { NextRequest, NextResponse } from "next/server";
import { catalogueData } from "@/lib/snapshotStore";

export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization") || "";
  if (!auth.includes("vercel-admin-session")) {
    return NextResponse.json({ detail: "Insufficient role privileges." }, { status: 403 });
  }
  return NextResponse.json({
    items: catalogueData.products.map((p) => ({
      id: p.id,
      sku: p.sku,
      name: p.name,
      brand_name: p.brand_name,
      category_name: p.category_name,
      mrp: p.mrp,
      online_reference_price: p.online_reference_price,
      shop_selling_price: p.selling_price,
      source_name: p.source_name,
      verification_status: p.verification_status,
      publication_status: p.publication_status,
      image_count: (p.images || []).length,
    })),
  });
}
