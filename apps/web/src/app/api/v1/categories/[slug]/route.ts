import { NextResponse } from "next/server";
import { findCategoryBySlug } from "@/lib/snapshotStore";

export async function GET(
  _req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const cat = findCategoryBySlug(slug);
  if (!cat) {
    return NextResponse.json({ detail: "Category not found." }, { status: 404 });
  }
  return NextResponse.json(cat);
}
