import { NextRequest, NextResponse } from "next/server";
import { buildCookieOptions } from "@/lib/authRegistry";
import {
  DELIVERY_AREAS_COOKIE,
  encodeDeliveryAreas,
  loadDeliveryAreas,
} from "@/lib/deliveryService";

function isAdmin(req: NextRequest): boolean {
  return (req.headers.get("authorization") || "") === "Bearer vercel-admin-session";
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ pin: string }> }
) {
  if (!isAdmin(req)) {
    return NextResponse.json({ detail: "Admin authorization required." }, { status: 403 });
  }
  const { pin } = await context.params;
  const areas = await loadDeliveryAreas();
  const updated = areas.filter((a) => a.pin_code !== pin.trim());
  const res = NextResponse.json({ message: `Removed PIN ${pin}`, areas: updated });
  res.cookies.set(DELIVERY_AREAS_COOKIE, encodeDeliveryAreas(updated), buildCookieOptions(60 * 60 * 24 * 90));
  return res;
}
