import { NextRequest, NextResponse } from "next/server";
import {
  addPrintOrderToMemory,
  ALLOWED_PRINT_EXTENSIONS,
  ALLOWED_PRINT_MIME_TYPES,
  calculatePrintQuote,
  encodePrintOrders,
  MAX_PRINT_FILE_BYTES,
  PRINT_ORDERS_COOKIE,
  readPrintOrders,
  StoredPrintOrder,
} from "@/lib/printingEngine";

export async function GET() {
  const orders = await readPrintOrders();
  return NextResponse.json({ orders });
}

export async function POST(req: NextRequest) {
  const authHeader = req.headers.get("authorization") || "";
  if (!authHeader.startsWith("Bearer ")) {
    return NextResponse.json(
      {
        success: false,
        detail: "Please sign in to submit a printing order.",
        code: "AUTH_REQUIRED",
      },
      { status: 401 }
    );
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json(
      {
        success: false,
        detail: "Invalid multipart form upload. Please attach a valid document.",
        code: "INVALID_UPLOAD",
      },
      { status: 400 }
    );
  }

  const file = formData.get("file");
  if (!file || !(file instanceof File)) {
    return NextResponse.json(
      {
        success: false,
        detail: "Please attach a PDF, DOCX, JPG, or PNG file.",
        code: "FILE_REQUIRED",
      },
      { status: 400 }
    );
  }

  const filename = file.name || "document";
  const dotIdx = filename.lastIndexOf(".");
  const ext = dotIdx >= 0 ? filename.slice(dotIdx).toLowerCase() : "";
  if (!ALLOWED_PRINT_EXTENSIONS.has(ext)) {
    return NextResponse.json(
      {
        success: false,
        detail: "Unsupported file type. Allowed formats: PDF, DOCX, JPG, PNG.",
        code: "UNSUPPORTED_FILE_TYPE",
      },
      { status: 400 }
    );
  }

  if (file.type && !ALLOWED_PRINT_MIME_TYPES.has(file.type)) {
    return NextResponse.json(
      {
        success: false,
        detail: `Invalid file MIME type (${file.type}). Allowed: PDF, DOCX, JPG, PNG.`,
        code: "INVALID_MIME_TYPE",
      },
      { status: 400 }
    );
  }

  if (file.size <= 0 || file.size > MAX_PRINT_FILE_BYTES) {
    return NextResponse.json(
      {
        success: false,
        detail: "File size must be greater than 0 bytes and at most 25 MB.",
        code: "INVALID_FILE_SIZE",
      },
      { status: 400 }
    );
  }

  const colorMode = String(formData.get("color_mode") || "bw");
  const paperSize = String(formData.get("paper_size") || "A4");
  const sided = String(formData.get("sided") || "single");
  const copies = Math.max(1, Number(formData.get("copies") || 1));
  const rawPages = formData.get("page_count");
  const pageCount = rawPages ? Math.max(1, Number(rawPages)) : null;
  const bindingType = formData.get("binding_type") ? String(formData.get("binding_type")) : null;
  const lamination = String(formData.get("lamination") || "false") === "true";
  const fulfilmentType = String(formData.get("fulfilment_type") || "store_pickup");
  const specialInstructions = formData.get("special_instructions")
    ? String(formData.get("special_instructions")).trim()
    : null;

  const quote = calculatePrintQuote({
    color_mode: colorMode,
    paper_size: paperSize,
    sided,
    page_count: pageCount,
    copies,
    binding_type: bindingType,
    lamination,
    fulfilment_type: fulfilmentType,
  });

  const existing = await readPrintOrders();
  const id = Date.now();
  const order: StoredPrintOrder = {
    id,
    print_order_number: `PRT-${String(id).slice(-6)}`,
    filename,
    file_size_bytes: file.size,
    color_mode: colorMode,
    paper_size: paperSize,
    sided,
    copies,
    page_count: pageCount,
    binding_type: bindingType,
    lamination,
    fulfilment_type: fulfilmentType,
    special_instructions: specialInstructions,
    requires_manual_quote: quote.requires_manual_quote,
    quoted_amount: quote.quoted_amount,
    status: quote.requires_manual_quote ? "submitted" : "quoted",
    created_at: new Date().toISOString(),
  };

  addPrintOrderToMemory(order);
  const updated = [order, ...existing].slice(0, 15);

  const res = NextResponse.json(
    {
      success: true,
      ...order,
      breakdown: quote.breakdown,
    },
    { status: 201 }
  );

  res.cookies.set(PRINT_ORDERS_COOKIE, encodePrintOrders(updated), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
