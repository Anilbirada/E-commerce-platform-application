import { NextResponse } from "next/server";
import { checkPinServiceability } from "@/lib/deliveryService";

export async function GET(
  _req: Request,
  context: { params: Promise<{ pin: string }> }
) {
  const { pin } = await context.params;
  const result = await checkPinServiceability(pin);
  if (!result.valid_format) {
    return NextResponse.json(result, { status: 400 });
  }
  return NextResponse.json(result);
}
