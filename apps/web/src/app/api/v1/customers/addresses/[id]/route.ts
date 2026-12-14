import { NextRequest, NextResponse } from "next/server";
import { buildCookieOptions } from "@/lib/authRegistry";
import {
  ADDRESSES_COOKIE,
  encodeAllAddresses,
  readCustomerAddresses,
  rememberCustomerAddresses,
} from "@/lib/addressStore";
import { isValidIndianPin } from "@/lib/deliveryService";
import { resolveAuthenticatedCustomerId } from "@/lib/wishlistStore";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const customerId = await resolveAuthenticatedCustomerId(req);
  if (!customerId) {
    return NextResponse.json({ detail: "Authentication required." }, { status: 401 });
  }
  const { id } = await context.params;
  const addrId = Number(id);
  let body: any = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  if (body.pin_code !== undefined && !isValidIndianPin(String(body.pin_code))) {
    return NextResponse.json({ detail: "Please enter a valid 6-digit PIN code." }, { status: 400 });
  }

  const list = await readCustomerAddresses(customerId);
  const target = list.find((a) => a.id === addrId);
  if (!target) {
    return NextResponse.json({ detail: "Address not found." }, { status: 404 });
  }

  const next = list.map((a) => {
    if (a.id === addrId) {
      return { ...a, ...body, id: a.id, customer_id: customerId };
    }
    if (body.is_default === true) {
      return { ...a, is_default: false };
    }
    return a;
  });

  rememberCustomerAddresses(customerId, next);
  const updated = next.find((a) => a.id === addrId);
  const res = NextResponse.json(updated);
  res.cookies.set(ADDRESSES_COOKIE, encodeAllAddresses(next), buildCookieOptions(60 * 60 * 24 * 30));
  return res;
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const customerId = await resolveAuthenticatedCustomerId(req);
  if (!customerId) {
    return NextResponse.json({ detail: "Authentication required." }, { status: 401 });
  }
  const { id } = await context.params;
  const addrId = Number(id);
  const list = await readCustomerAddresses(customerId);
  const next = list.filter((a) => a.id !== addrId);
  rememberCustomerAddresses(customerId, next);
  const res = NextResponse.json({ message: "Address removed." });
  res.cookies.set(ADDRESSES_COOKIE, encodeAllAddresses(next), buildCookieOptions(60 * 60 * 24 * 30));
  return res;
}
