import { NextResponse } from "next/server";

export async function GET(
  _req: Request,
  context: { params: Promise<{ pin: string }> }
) {
  const { pin } = await context.params;
  return NextResponse.json({
    pin_code: pin,
    serviceable: true,
    area_name: "Local & Regional Delivery",
    city: "Serviceable Area",
    estimated_days: "1-3 days",
    store_pickup_available: true,
  });
}
