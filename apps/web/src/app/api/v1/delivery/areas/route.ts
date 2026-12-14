import { NextRequest, NextResponse } from "next/server";
import { buildCookieOptions } from "@/lib/authRegistry";
import {
  DELIVERY_AREAS_COOKIE,
  encodeDeliveryAreas,
  isValidIndianPin,
  loadDeliveryAreas,
  ServiceableArea,
} from "@/lib/deliveryService";

function isAdmin(req: NextRequest): boolean {
  const auth = req.headers.get("authorization") || "";
  return auth === "Bearer vercel-admin-session";
}

export async function GET() {
  const areas = await loadDeliveryAreas();
  return NextResponse.json({ areas });
}

export async function POST(req: NextRequest) {
  if (!isAdmin(req)) {
    return NextResponse.json({ detail: "Admin authorization required." }, { status: 403 });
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

  const areas = await loadDeliveryAreas();
  const nextArea: ServiceableArea = {
    pin_code: pin,
    area_name: String(body.area_name || "Local Delivery Area").trim(),
    city: String(body.city || "Bengaluru").trim(),
    district: String(body.district || "").trim(),
    state: String(body.state || "Karnataka").trim(),
    is_serviceable: body.is_serviceable !== false,
    base_charge: Math.max(0, Number(body.base_charge ?? 40)),
    free_shipping_above:
      body.free_shipping_above !== undefined && body.free_shipping_above !== null
        ? Number(body.free_shipping_above)
        : 499,
    min_order_amount: Math.max(0, Number(body.min_order_amount ?? 0)),
    estimated_days: String(body.estimated_days || "1-3 days").trim(),
    cod_available: body.cod_available !== false,
    store_pickup_available: body.store_pickup_available !== false,
  };

  const filtered = areas.filter((a) => a.pin_code !== pin);
  const updated = [nextArea, ...filtered];
  const res = NextResponse.json({ area: nextArea, areas: updated }, { status: 201 });
  res.cookies.set(DELIVERY_AREAS_COOKIE, encodeDeliveryAreas(updated), buildCookieOptions(60 * 60 * 24 * 90));
  return res;
}
