import crypto from "crypto";
import { cookies } from "next/headers";

export const PRINT_ORDERS_COOKIE = "rsr_print_orders";
export const MAX_PRINT_FILE_BYTES = 25 * 1024 * 1024; // 25 MB

export const ALLOWED_PRINT_EXTENSIONS = new Set([".pdf", ".docx", ".jpg", ".jpeg", ".png"]);
export const ALLOWED_PRINT_MIME_TYPES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "image/jpeg",
  "image/png",
  "application/octet-stream",
]);

export interface PrintingPriceRule {
  id: number;
  color_mode: "bw" | "color";
  paper_size: "A4" | "A3";
  sided: "single" | "double";
  paper_type: string;
  price_per_page: number; // INR
  binding_price: number; // INR per copy
  lamination_price_per_page: number; // INR per page
}

export const PRINTING_PRICE_RULES: PrintingPriceRule[] = [
  { id: 1, color_mode: "bw", paper_size: "A4", sided: "single", paper_type: "standard_75gsm", price_per_page: 2, binding_price: 35, lamination_price_per_page: 20 },
  { id: 2, color_mode: "bw", paper_size: "A4", sided: "double", paper_type: "standard_75gsm", price_per_page: 1.5, binding_price: 35, lamination_price_per_page: 20 },
  { id: 3, color_mode: "color", paper_size: "A4", sided: "single", paper_type: "standard_75gsm", price_per_page: 10, binding_price: 35, lamination_price_per_page: 20 },
  { id: 4, color_mode: "color", paper_size: "A4", sided: "double", paper_type: "standard_75gsm", price_per_page: 8, binding_price: 35, lamination_price_per_page: 20 },
  { id: 5, color_mode: "bw", paper_size: "A3", sided: "single", paper_type: "standard_75gsm", price_per_page: 5, binding_price: 50, lamination_price_per_page: 35 },
  { id: 6, color_mode: "bw", paper_size: "A3", sided: "double", paper_type: "standard_75gsm", price_per_page: 4, binding_price: 50, lamination_price_per_page: 35 },
  { id: 7, color_mode: "color", paper_size: "A3", sided: "single", paper_type: "standard_75gsm", price_per_page: 20, binding_price: 50, lamination_price_per_page: 35 },
  { id: 8, color_mode: "color", paper_size: "A3", sided: "double", paper_type: "standard_75gsm", price_per_page: 16, binding_price: 50, lamination_price_per_page: 35 },
];

export interface PrintQuoteInput {
  color_mode: string;
  paper_size: string;
  sided: string;
  page_count?: number | null;
  copies?: number;
  binding_type?: string | null;
  lamination?: boolean;
  fulfilment_type?: string;
}

export interface PrintQuoteResult {
  requires_manual_quote: boolean;
  quoted_amount: number | null;
  currency: "INR";
  breakdown: {
    printing_cost: number;
    binding_cost: number;
    lamination_cost: number;
    delivery_charge: number;
    total_pages: number;
    price_per_page: number;
  } | null;
}

export function calculatePrintQuote(req: PrintQuoteInput): PrintQuoteResult {
  const pages = Number(req.page_count || 0);
  const copies = Math.max(1, Number(req.copies || 1));

  if (!Number.isFinite(pages) || pages <= 0) {
    return { requires_manual_quote: true, quoted_amount: null, currency: "INR", breakdown: null };
  }

  const rule = PRINTING_PRICE_RULES.find(
    (r) =>
      r.color_mode === req.color_mode &&
      r.paper_size === req.paper_size &&
      r.sided === req.sided
  );

  if (!rule) {
    return { requires_manual_quote: true, quoted_amount: null, currency: "INR", breakdown: null };
  }

  const totalPages = pages * copies;
  // Use integer paise to avoid floating-point rounding bugs
  const printingPaise = Math.round(rule.price_per_page * 100) * totalPages;
  const bindingPaise =
    req.binding_type === "spiral" || req.binding_type === "comb"
      ? Math.round(rule.binding_price * 100) * copies
      : 0;
  const laminationPaise = req.lamination
    ? Math.round(rule.lamination_price_per_page * 100) * totalPages
    : 0;
  const deliveryPaise = req.fulfilment_type === "home_delivery" ? 4000 : 0;

  const totalPaise = printingPaise + bindingPaise + laminationPaise + deliveryPaise;

  return {
    requires_manual_quote: false,
    quoted_amount: Number((totalPaise / 100).toFixed(2)),
    currency: "INR",
    breakdown: {
      printing_cost: Number((printingPaise / 100).toFixed(2)),
      binding_cost: Number((bindingPaise / 100).toFixed(2)),
      lamination_cost: Number((laminationPaise / 100).toFixed(2)),
      delivery_charge: Number((deliveryPaise / 100).toFixed(2)),
      total_pages: totalPages,
      price_per_page: rule.price_per_page,
    },
  };
}

export interface StoredPrintOrder {
  id: number;
  print_order_number: string;
  filename: string;
  file_size_bytes: number;
  color_mode: string;
  paper_size: string;
  sided: string;
  copies: number;
  page_count: number | null;
  binding_type: string | null;
  lamination: boolean;
  fulfilment_type: string;
  special_instructions: string | null;
  requires_manual_quote: boolean;
  quoted_amount: number | null;
  status: string;
  created_at: string;
}

const memoryPrintOrders: StoredPrintOrder[] = [];

function getSecret(): string {
  return (
    process.env.VERCEL_AUTH_SECRET ||
    process.env.JWT_SECRET_KEY ||
    process.env.VERCEL_ADMIN_PASSWORD ||
    "rsr-enterprise-default-hmac-key-2026"
  );
}

function sign(data: string): string {
  return crypto.createHmac("sha256", getSecret()).update(data).digest("base64url");
}

export function encodePrintOrders(orders: StoredPrintOrder[]): string {
  const b64 = Buffer.from(JSON.stringify(orders.slice(0, 15)), "utf8").toString("base64url");
  return `${b64}.${sign(b64)}`;
}

export async function readPrintOrders(): Promise<StoredPrintOrder[]> {
  const store = await cookies();
  const raw = store.get(PRINT_ORDERS_COOKIE)?.value;
  let fromCookie: StoredPrintOrder[] = [];
  if (raw && raw.includes(".")) {
    const [b64, sig] = raw.split(".");
    if (b64 && sig && sign(b64) === sig) {
      try {
        const parsed = JSON.parse(Buffer.from(b64, "base64url").toString("utf8"));
        if (Array.isArray(parsed)) fromCookie = parsed;
      } catch {
        fromCookie = [];
      }
    }
  }
  const byId = new Map<number, StoredPrintOrder>();
  for (const o of memoryPrintOrders) byId.set(o.id, o);
  for (const o of fromCookie) byId.set(o.id, o);
  return Array.from(byId.values()).sort((a, b) => b.id - a.id);
}

export function addPrintOrderToMemory(order: StoredPrintOrder) {
  memoryPrintOrders.unshift(order);
  if (memoryPrintOrders.length > 50) memoryPrintOrders.pop();
}
