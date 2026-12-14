import crypto from "crypto";
import { cookies } from "next/headers";

export const ORDERS_COOKIE = "rsr_customer_orders_v2";
export const CANCELLABLE_STATUSES = new Set(["pending", "confirmed", "processing"]);

export interface StoredOrderRecord {
  id: number;
  order_id: number;
  order_number: string;
  customer_id: number;
  subtotal: number;
  discount_amount: number;
  tax_amount: number;
  delivery_charge: number;
  total_amount: number;
  order_status: string;
  payment_status: string;
  payment_method: string;
  refund_status: "not_applicable" | "initiated" | "completed";
  cancellation_reason?: string | null;
  cancellation_note?: string | null;
  cancelled_at?: string | null;
  stock_restored?: boolean;
  fulfilment_type: string;
  shipping_address?: Record<string, any>;
  item_count: number;
  items: any[];
  created_at: string;
}

const memoryOrders = new Map<number, StoredOrderRecord>();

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

export async function readAllOrders(): Promise<StoredOrderRecord[]> {
  const store = await cookies();
  const raw = store.get(ORDERS_COOKIE)?.value;
  let fromCookie: StoredOrderRecord[] = [];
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
  } else {
    // Backwards compatibility for legacy unsigned rsr_customer_orders cookie
    const legacy = store.get("rsr_customer_orders")?.value;
    if (legacy) {
      try {
        const parsed = JSON.parse(legacy);
        if (Array.isArray(parsed)) fromCookie = parsed;
      } catch {
        fromCookie = [];
      }
    }
  }

  const merged = new Map<number, StoredOrderRecord>();
  for (const o of memoryOrders.values()) merged.set(o.id, o);
  for (const o of fromCookie) {
    merged.set(o.id, o);
    memoryOrders.set(o.id, o);
  }
  return Array.from(merged.values()).sort((a, b) => b.id - a.id);
}

export function rememberOrderInMemory(order: StoredOrderRecord) {
  memoryOrders.set(order.id, order);
}

export function encodeOrdersCookie(orders: StoredOrderRecord[]): string {
  const b64 = Buffer.from(JSON.stringify(orders.slice(0, 15)), "utf8").toString("base64url");
  return `${b64}.${sign(b64)}`;
}
