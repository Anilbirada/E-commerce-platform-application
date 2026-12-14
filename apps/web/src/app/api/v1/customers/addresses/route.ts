import { NextRequest, NextResponse } from "next/server";
import { buildCookieOptions } from "@/lib/authRegistry";
import {
  ADDRESSES_COOKIE,
  encodeAllAddresses,
  readCustomerAddresses,
  rememberCustomerAddresses,
  StoredAddress,
} from "@/lib/addressStore";
import { isValidIndianPin } from "@/lib/deliveryService";
import { resolveAuthenticatedCustomerId } from "@/lib/wishlistStore";

export async function GET(req: NextRequest) {
  const customerId = await resolveAuthenticatedCustomerId(req);
  if (!customerId) {
    return NextResponse.json({ detail: "Please sign in to view addresses." }, { status: 401 });
  }
  const list = await readCustomerAddresses(customerId);
  return NextResponse.json(list);
}

export async function POST(req: NextRequest) {
  const customerId = await resolveAuthenticatedCustomerId(req);
  if (!customerId) {
    return NextResponse.json({ detail: "Please sign in to save an address." }, { status: 401 });
  }
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ detail: "Invalid JSON body." }, { status: 400 });
  }

  const pin = String(body.pin_code || "").trim();
  if (!isValidIndianPin(pin)) {
    return NextResponse.json({ detail: "Please enter a valid 6-digit PIN code." }, { status: 400 });
  }

  const existing = await readCustomerAddresses(customerId);
  const isDefault = body.is_default === true || existing.length === 0;
  const normalizedExisting = isDefault
    ? existing.map((a) => ({ ...a, is_default: false }))
    : existing;

  const newAddr: StoredAddress = {
    id: Date.now(),
    customer_id: customerId,
    label: String(body.label || "Home"),
    recipient_name: String(body.recipient_name || "").trim(),
    phone: String(body.phone || "").trim(),
    line1: String(body.line1 || "").trim(),
    line2: body.line2 ? String(body.line2).trim() : null,
    landmark: body.landmark ? String(body.landmark).trim() : null,
    city: String(body.city || "").trim(),
    district: body.district ? String(body.district).trim() : null,
    state: String(body.state || "").trim(),
    pin_code: pin,
    is_default: isDefault,
  };

  const next = [newAddr, ...normalizedExisting];
  rememberCustomerAddresses(customerId, next);

  const res = NextResponse.json(newAddr, { status: 201 });
  res.cookies.set(ADDRESSES_COOKIE, encodeAllAddresses(next), buildCookieOptions(60 * 60 * 24 * 30));
  return res;
}
