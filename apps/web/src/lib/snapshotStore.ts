import snapshot from "@/data/catalogue-snapshot.json";
import { normalizeProductPricing } from "@/lib/pricingEngine";

export interface SnapshotData {
  settings: any;
  categories: any[];
  products: any[];
}

const rawSnapshot = snapshot as SnapshotData;

export const catalogueData: SnapshotData = {
  settings: rawSnapshot.settings,
  categories: rawSnapshot.categories,
  products: rawSnapshot.products.map((p) => normalizeProductPricing(p)),
};

export function findCategoryBySlug(slug: string): any | null {
  for (const cat of catalogueData.categories) {
    if (cat.slug === slug) return cat;
    for (const sub of cat.subcategories || []) {
      if (sub.slug === slug) return sub;
    }
  }
  return null;
}

export function filterProducts(params: URLSearchParams) {
  let list = [...catalogueData.products];
  const q = (params.get("q") || "").trim().toLowerCase();
  const categorySlug = params.get("category_slug");
  const categoryId = params.get("category_id");
  const maxPrice = params.get("max_price");
  const minPrice = params.get("min_price");
  const featured = params.get("featured");
  const trending = params.get("trending");
  const deals = params.get("deals");
  const sort = params.get("sort") || "relevance";
  const page = Math.max(1, Number(params.get("page") || 1));
  const pageSize = Math.min(100, Math.max(1, Number(params.get("page_size") || 15)));

  if (q) {
    list = list.filter(
      (p) =>
        p.name?.toLowerCase().includes(q) ||
        p.sku?.toLowerCase().includes(q) ||
        p.brand_name?.toLowerCase().includes(q) ||
        p.category_name?.toLowerCase().includes(q) ||
        p.short_description?.toLowerCase().includes(q)
    );
  }

  if (categorySlug) {
    const cat = findCategoryBySlug(categorySlug);
    if (cat) {
      const allowedIds = new Set<number>([
        cat.id,
        ...(cat.subcategories || []).map((s: any) => s.id),
      ]);
      list = list.filter((p) => allowedIds.has(p.category_id));
    } else {
      list = [];
    }
  } else if (categoryId) {
    const cid = Number(categoryId);
    const parent = catalogueData.categories.find((c) => c.id === cid);
    const allowedIds = new Set<number>([
      cid,
      ...(parent?.subcategories || []).map((s: any) => s.id),
    ]);
    list = list.filter((p) => allowedIds.has(p.category_id));
  }

  if (minPrice) {
    list = list.filter((p) => p.price_status === "configured" && Number(p.selling_price) >= Number(minPrice));
  }
  if (maxPrice) {
    list = list.filter((p) => p.price_status === "configured" && Number(p.selling_price) <= Number(maxPrice));
  }
  if (featured === "true") list = list.filter((p) => p.is_featured);
  if (trending === "true") list = list.filter((p) => p.is_trending);
  if (deals === "true") list = list.filter((p) => p.is_deal_of_day);

  if (sort === "price_asc") {
    list.sort((a, b) => {
      const aPriced = a.price_status === "configured" ? 0 : 1;
      const bPriced = b.price_status === "configured" ? 0 : 1;
      if (aPriced !== bPriced) return aPriced - bPriced;
      return a.selling_price - b.selling_price;
    });
  } else if (sort === "price_desc") {
    list.sort((a, b) => b.selling_price - a.selling_price);
  } else if (sort === "rating") {
    list.sort((a, b) => b.rating_avg - a.rating_avg);
  } else {
    // Default relevance: showcase configured-price products first
    list.sort((a, b) => {
      const aPriced = a.price_status === "configured" ? 0 : 1;
      const bPriced = b.price_status === "configured" ? 0 : 1;
      return aPriced - bPriced;
    });
  }

  const total = list.length;
  const start = (page - 1) * pageSize;
  return {
    items: list.slice(start, start + pageSize),
    total,
    page,
    page_size: pageSize,
  };
}
