import { NextRequest, NextResponse } from "next/server";
import { filterProducts } from "@/lib/snapshotStore";

export async function GET(req: NextRequest) {
  return NextResponse.json(filterProducts(req.nextUrl.searchParams));
}
