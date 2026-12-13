import { NextRequest, NextResponse } from "next/server";
import { catalogueData } from "@/lib/snapshotStore";

export async function POST(req: NextRequest) {
  const body = await req.json();
  const q = String(body.message || "").toLowerCase();
  const words = q.split(/\s+/).filter((w) => w.length > 2);
  const recs = words.length
    ? catalogueData.products
        .filter((p) => words.some((w) => p.name.toLowerCase().includes(w) || (p.brand_name || "").toLowerCase().includes(w)))
        .slice(0, 5)
        .map((p) => ({ id: p.id, name: p.name, slug: p.slug, selling_price: p.selling_price }))
    : [];

  return NextResponse.json({
    reply: recs.length
      ? `Here are matching products from our catalogue: ${recs.map((r) => `${r.name} (₹${r.selling_price})`).join(", ")}.`
      : "I can help you search across all 16 categories! Try asking for bangles, Lakme, boAt, Casio, or printing.",
    recommendations: recs,
    grounded: true,
  });
}
