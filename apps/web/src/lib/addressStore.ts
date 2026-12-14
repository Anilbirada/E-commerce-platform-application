import crypto from "crypto";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { buildCookieOptions } from "@/lib/authRegistry";
import { resolveAuthenticatedCustomerId } from "@/lib/wishlistStore";

export const ADDRESSES_COOKIE = "rsr_customer_addresses";

export interface StoredAddress {
  id: number;
  customer_id: number;
  label: string;
  recipient_name: string;
  phone: string;
  line1: string;
  line2?: string | null;
  landmark?: string | null;
  city: string;
  district?: string | null;
  state: string;
  pin_code: string;
  is_default: boolean;
}

const memoryAddresses = new Map<number, StoredAddress[]>();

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

export async function readCustomerAddresses(customerId: number): Promise<StoredAddress[]> {
  const store = await cookies();
  const raw = store.get(ADDRESSES_COOKIE)?.value;
  if (raw && raw.includes(".")) {
    const [b64, sig] = raw.split(".");
    if (b64 && sig && sign(b64) === sig) {
      try {
        const parsed = JSON.parse(Buffer.from(b64, "base64url").toString("utf8"));
        if (Array.isArray(parsed)) {
          const mine = parsed.filter((a: any) => a.customer_id === customerId);
          memoryAddresses.set(customerId, mine);
          return mine;
        }
      } catch {
        // fallback
      }
    }
  }
  return memoryAddresses.get(customerId) || [];
}

export function encodeAllAddresses(list: StoredAddress[]): string {
  const b64 = Buffer.from(JSON.stringify(list.slice(0, 25)), "utf8").toString("base64url");
  return `${b64}.${sign(b64)}`;
}

export function rememberCustomerAddresses(customerId: number, list: StoredAddress[]) {
  memoryAddresses.set(customerId, list);
}
