import { NextResponse } from "next/server";
import { buildCartResponse, readCartCookie } from "@/lib/cartCookie";

export async function GET() {
  const items = await readCartCookie();
  return NextResponse.json(buildCartResponse(items));
}
