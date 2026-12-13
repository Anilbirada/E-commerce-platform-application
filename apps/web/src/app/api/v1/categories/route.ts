import { NextResponse } from "next/server";
import { catalogueData } from "@/lib/snapshotStore";

export async function GET() {
  return NextResponse.json({ categories: catalogueData.categories });
}
