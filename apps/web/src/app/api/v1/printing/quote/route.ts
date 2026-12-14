import { NextRequest, NextResponse } from "next/server";
import { calculatePrintQuote } from "@/lib/printingEngine";

export async function POST(req: NextRequest) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      {
        success: false,
        message: "Invalid JSON payload for printing quotation.",
        code: "INVALID_PRINT_QUOTE_PAYLOAD",
        details: null,
      },
      { status: 400 }
    );
  }

  const quote = calculatePrintQuote({
    color_mode: String(body.color_mode || "bw"),
    paper_size: String(body.paper_size || "A4"),
    sided: String(body.sided || "single"),
    page_count: body.page_count !== undefined ? Number(body.page_count) : null,
    copies: body.copies !== undefined ? Number(body.copies) : 1,
    binding_type: body.binding_type || null,
    lamination: Boolean(body.lamination),
    fulfilment_type: String(body.fulfilment_type || "store_pickup"),
  });

  return NextResponse.json({
    success: true,
    ...quote,
  });
}
