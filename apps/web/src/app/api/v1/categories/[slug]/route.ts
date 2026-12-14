import { NextResponse } from "next/server";
import { findCategoryBySlug } from "@/lib/snapshotStore";

export async function GET(
  _req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const found = findCategoryBySlug(slug);
  if (!found) {
    return NextResponse.json({ detail: "Category not found." }, { status: 404 });
  }
  if (found.isSubcategory && found.parentCategory) {
    return NextResponse.json({
      ...found.category,
      is_subcategory: true,
      parent_category: {
        id: found.parentCategory.id,
        name: found.parentCategory.name,
        slug: found.parentCategory.slug,
      },
      subcategories: found.parentCategory.subcategories || [],
    });
  }
  return NextResponse.json({
    ...found.category,
    is_subcategory: false,
  });
}
