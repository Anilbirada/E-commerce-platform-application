import snapshot from "@/data/catalogue-snapshot.json";
import { normalizeProductPricing } from "@/lib/pricingEngine";

export interface SnapshotData {
  settings: any;
  categories: any[];
  products: any[];
}

const rawSnapshot = snapshot as SnapshotData;

const STOP_WORDS = new Set(["and", "for", "the", "with", "items", "products", "accessories", "supplies", "materials", "sets"]);

function tokenize(text: string): string[] {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
}

function assignSubcategory(product: any, categories: any[], index: number) {
  if (product.subcategory_id) {
    const parent = categories.find((c) => c.id === product.category_id);
    const sub = parent?.subcategories?.find((s: any) => s.id === product.subcategory_id);
    if (sub) {
      return { subcategory_id: sub.id, subcategory_slug: sub.slug, subcategory_name: sub.name };
    }
  }
  const parent = categories.find((c) => c.id === product.category_id);
  const subs: any[] = parent?.subcategories || [];
  if (!subs.length) {
    return { subcategory_id: null, subcategory_slug: null, subcategory_name: null };
  }

  const haystack = `${product.name || ""} ${product.short_description || ""} ${product.description || ""}`.toLowerCase();
  let bestSub: any = null;
  let bestScore = 0;

  for (const sub of subs) {
    const tokens = tokenize(sub.name);
    let score = 0;
    for (const tok of tokens) {
      if (haystack.includes(tok)) score += 2;
      // Singular stem match (e.g. "bangles" -> "bangle")
      const stem = tok.endsWith("s") ? tok.slice(0, -1) : tok;
      if (stem.length > 3 && haystack.includes(stem)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestSub = sub;
    }
  }

  // Deterministic distribution fallback when no keyword hits directly
  if (!bestSub) {
    bestSub = subs[index % subs.length];
  }

  return {
    subcategory_id: bestSub.id,
    subcategory_slug: bestSub.slug,
    subcategory_name: bestSub.name,
  };
}

const enrichedProducts = rawSnapshot.products.map((p, idx) => {
  const priced = normalizeProductPricing(p);
  const subMeta = assignSubcategory(priced, rawSnapshot.categories, idx);
  return {
    ...priced,
    ...subMeta,
  };
});

// Recompute exact category and subcategory product counts
const enrichedCategories = rawSnapshot.categories.map((cat) => {
  const catCount = enrichedProducts.filter((p) => p.category_id === cat.id).length;
  const subs = (cat.subcategories || []).map((sub: any) => ({
    ...sub,
    product_count: enrichedProducts.filter((p) => p.subcategory_id === sub.id).length,
  }));
  return {
    ...cat,
    product_count: catCount,
    subcategories: subs,
  };
});

export const catalogueData: SnapshotData = {
  settings: rawSnapshot.settings,
  categories: enrichedCategories,
  products: enrichedProducts,
};

export function findCategoryBySlug(slug: string): { category: any; isSubcategory: boolean; parentCategory?: any } | null {
  for (const cat of catalogueData.categories) {
    if (cat.slug === slug) return { category: cat, isSubcategory: false };
    for (const sub of cat.subcategories || []) {
      if (sub.slug === slug) return { category: sub, isSubcategory: true, parentCategory: cat };
    }
  }
  return null;
}

export function filterProducts(params: URLSearchParams) {
  let list = [...catalogueData.products];
  const q = (params.get("q") || "").trim().toLowerCase();
  const categorySlug = params.get("category_slug");
  const subcategorySlug = params.get("subcategory_slug");
  const categoryId = params.get("category_id");
  const subcategoryId = params.get("subcategory_id");
  const brand = (params.get("brand") || "").trim().toLowerCase();
  const size = (params.get("size") || "").trim().toLowerCase();
  const colour = (params.get("colour") || "").trim().toLowerCase();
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
        p.model_number?.toLowerCase().includes(q) ||
        p.brand_name?.toLowerCase().includes(q) ||
        p.category_name?.toLowerCase().includes(q) ||
        p.subcategory_name?.toLowerCase().includes(q) ||
        p.short_description?.toLowerCase().includes(q)
    );
  }

  if (subcategorySlug) {
    const found = findCategoryBySlug(subcategorySlug);
    if (found) {
      list = list.filter((p) => p.subcategory_id === found.category.id);
    } else {
      list = [];
    }
  } else if (subcategoryId) {
    const sid = Number(subcategoryId);
    list = list.filter((p) => p.subcategory_id === sid);
  } else if (categorySlug) {
    const found = findCategoryBySlug(categorySlug);
    if (found) {
      if (found.isSubcategory) {
        list = list.filter((p) => p.subcategory_id === found.category.id);
      } else {
        list = list.filter((p) => p.category_id === found.category.id);
      }
    } else {
      list = [];
    }
  } else if (categoryId) {
    const cid = Number(categoryId);
    const parent = catalogueData.categories.find((c) => c.id === cid);
    if (parent) {
      list = list.filter((p) => p.category_id === cid);
    } else {
      // Check if cid is actually a subcategory ID
      list = list.filter((p) => p.subcategory_id === cid);
    }
  }

  if (brand) {
    list = list.filter((p) => p.brand_name?.toLowerCase() === brand);
  }
  if (size) {
    list = list.filter((p) =>
      (p.variants || []).some((v: any) => v.size?.toLowerCase().includes(size))
    );
  }
  if (colour) {
    list = list.filter((p) =>
      (p.variants || []).some((v: any) => v.colour?.toLowerCase().includes(colour))
    );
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
