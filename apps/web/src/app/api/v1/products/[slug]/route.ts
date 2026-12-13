import { NextResponse } from "next/server";
import { catalogueData } from "@/lib/snapshotStore";

export async function GET(
  _req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const prod = catalogueData.products.find(
    (p) => p.slug === slug || String(p.id) === slug
  );
  if (!prod) {
    return NextResponse.json({ detail: "Product not found." }, { status: 404 });
  }
  return NextResponse.json({ ...prod, reviews: [], questions: [] });
}
