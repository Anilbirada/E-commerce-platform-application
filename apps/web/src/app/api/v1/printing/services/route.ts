import { NextResponse } from "next/server";
import { PRINTING_PRICE_RULES } from "@/lib/printingEngine";

export async function GET() {
  return NextResponse.json({
    services: [
      { id: 1, name: "Black & White Xerox / Document Printing", slug: "bw-printing", description: "Crisp A4/A3 B&W laser printing on 75gsm paper." },
      { id: 2, name: "Colour Document & Photo Printing", slug: "color-printing", description: "High-resolution colour printing for projects, resumes, and certificates." },
      { id: 3, name: "Spiral & Comb Binding + Lamination", slug: "binding-lamination", description: "Professional report binding and protective lamination." },
    ],
    price_rules: PRINTING_PRICE_RULES,
  });
}
