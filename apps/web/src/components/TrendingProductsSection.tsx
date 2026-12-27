"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Flame, Search, SlidersHorizontal, Sparkles, AlertCircle } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { ProductCard } from "@/components/ProductCard";
import { Button, EmptyState, ErrorState, ProductGridSkeleton } from "@/components/ui/DesignSystem";

interface TrendingProductsSectionProps {
  categories?: any[];
}

export function TrendingProductsSection({ categories = [] }: TrendingProductsSectionProps) {
  const [selectedCategory, setSelectedCategory] = useState("");
  const [period, setPeriod] = useState<"today" | "week" | "month" | "all">("month");
  const [sort, setSort] = useState("trending");
  const [search, setSearch] = useState("");
  const [inStockOnly, setInStockOnly] = useState(true);
  const [pageSize, setPageSize] = useState(30);

  const params = new URLSearchParams();
  params.set("period", period);
  params.set("sort", sort);
  params.set("in_stock_only", String(inStockOnly));
  params.set("page", "1");
  params.set("page_size", String(pageSize));
  if (selectedCategory) params.set("category_slug", selectedCategory);
  if (search.trim()) params.set("q", search.trim());

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["trending-products-home", period, sort, selectedCategory, search.trim(), inStockOnly, pageSize],
    queryFn: () => apiFetch(`/trending-products?${params.toString()}`),
    staleTime: 30_000,
  });

  if (data?.config && data.config.homepage_enabled === false) {
    return null;
  }

  const items = data?.items || [];
  const total = data?.total || 0;
  const elig = data?.eligibility_summary;
  const sectionTitle = data?.config?.section_title || "Trending Products";
  const sectionSubtitle =
    data?.config?.section_subtitle ||
    "Discover popular products, customer favourites and the latest picks from ADHYA FANCY GENERAL STORE.";

  return (
    <section
      id="trending-products"
      aria-labelledby="trending-products-heading"
      className="max-w-[1440px] mx-auto px-4 space-y-5"
    >
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-fuchsia-50 border border-fuchsia-200 text-fuchsia-800 text-xs font-extrabold uppercase tracking-wider">
            <Flame className="w-3.5 h-3.5 text-fuchsia-600" />
            Live Store Catalogue
            {elig && (
              <span className="text-fuchsia-600 font-bold">
                • {elig.total_eligible} Ready to Buy
              </span>
            )}
          </div>
          <h2
            id="trending-products-heading"
            className="text-2xl sm:text-3xl font-extrabold text-[#153E75] tracking-tight"
          >
            🔥 {sectionTitle}
          </h2>
          <p className="text-sm text-slate-600 max-w-2xl">{sectionSubtitle}</p>
        </div>

        <Link
          href="/trending-products"
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-fuchsia-700 to-purple-700 hover:from-fuchsia-800 hover:to-purple-800 text-white text-xs sm:text-sm font-bold shadow-sm transition shrink-0 self-start md:self-auto"
        >
          View All Trending <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      {/* Filter & Discovery Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 sm:p-4 shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          {/* Search */}
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search trending products by name, brand or SKU..."
              aria-label="Search trending products"
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs sm:text-sm focus:bg-white focus:outline-none focus:border-fuchsia-600"
            />
          </div>

          {/* Period + Sort + Stock Toggle */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value as any)}
              aria-label="Trending time period"
              className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-brand-navy focus:border-fuchsia-600"
            >
              <option value="today">Trending Today</option>
              <option value="week">Trending This Week</option>
              <option value="month">Trending This Month</option>
              <option value="all">All-Time Popular</option>
            </select>

            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              aria-label="Sort trending products"
              className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-brand-navy focus:border-fuchsia-600"
            >
              <option value="trending">Sort: Popularity</option>
              <option value="most_purchased">Most Purchased</option>
              <option value="most_viewed">Most Viewed</option>
              <option value="favourites">Customer Favourites</option>
              <option value="newest">Recently Added</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
            </select>

            <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-brand-navy cursor-pointer select-none">
              <input
                type="checkbox"
                checked={inStockOnly}
                onChange={(e) => setInStockOnly(e.target.checked)}
                className="accent-fuchsia-700 rounded"
              />
              In Stock Only
            </label>
          </div>
        </div>

        {/* Category Filter Pills (Actual DB Categories) */}
        {categories.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-thin">
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <button
              type="button"
              onClick={() => setSelectedCategory("")}
              className={`px-3 py-1.5 rounded-full text-xs font-bold shrink-0 transition ${
                selectedCategory === ""
                  ? "bg-gradient-to-r from-fuchsia-700 to-purple-700 text-white shadow-sm"
                  : "bg-slate-100 text-slate-700 hover:bg-fuchsia-50 hover:text-fuchsia-800"
              }`}
            >
              All Categories
            </button>
            {categories.map((cat: any) => (
              <button
                key={cat.id}
                type="button"
                onClick={() =>
                  setSelectedCategory((prev) => (prev === cat.slug ? "" : cat.slug))
                }
                className={`px-3 py-1.5 rounded-full text-xs font-semibold shrink-0 transition ${
                  selectedCategory === cat.slug
                    ? "bg-gradient-to-r from-fuchsia-700 to-purple-700 text-white shadow-sm"
                    : "bg-slate-100 text-slate-700 hover:bg-fuchsia-50 hover:text-fuchsia-800"
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Honest Eligibility Status Banner when fewer than 30 live in-stock items exist */}
      {elig && elig.total_eligible < elig.target_minimum && inStockOnly && !selectedCategory && !search.trim() && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <strong>
                Showing {elig.total_eligible} verified in-stock{" "}
                {elig.total_eligible === 1 ? "product" : "products"}
              </strong>{" "}
              (out of {elig.total_published} published store items). {elig.needs_admin_action} priced items are awaiting live stock verification in Admin Inventory.
            </div>
          </div>
          <button
            type="button"
            onClick={() => setInStockOnly(false)}
            className="px-3 py-1.5 rounded-xl bg-white border border-amber-300 text-amber-900 font-bold hover:bg-amber-100 transition shrink-0 self-start sm:self-auto"
          >
            Browse All {elig.total_verified_price} Priced Items
          </button>
        </div>
      )}

      {/* Grid / Loading / Error / Empty */}
      {isLoading ? (
        <ProductGridSkeleton count={10} />
      ) : error ? (
        <ErrorState message={(error as Error).message} onRetry={() => refetch()} />
      ) : items.length === 0 ? (
        <EmptyState
          title="No matching trending products found"
          description={
            inStockOnly
              ? "Try clearing your filters or toggling off 'In Stock Only' to browse all priced store products."
              : "No products match your current search and category selection."
          }
          action={
            <div className="flex flex-wrap gap-2 justify-center">
              {inStockOnly && (
                <Button size="sm" onClick={() => setInStockOnly(false)}>
                  Show All Priced Products
                </Button>
              )}
              {(selectedCategory || search) && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setSelectedCategory("");
                    setSearch("");
                  }}
                >
                  Reset Filters
                </Button>
              )}
            </div>
          }
        />
      ) : (
        <>
          <div
            className={`grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4 ${
              isFetching ? "opacity-80 transition-opacity" : ""
            }`}
          >
            {items.map((p: any, idx: number) => (
              <ProductCard key={p.id} product={p} compact priority={idx < 5} />
            ))}
          </div>

          {/* Load More / View All Footer */}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {total > items.length && pageSize < 60 && (
              <Button
                size="md"
                variant="outline"
                onClick={() => setPageSize((s) => Math.min(60, s + 30))}
                className="border-fuchsia-200 text-fuchsia-800 hover:bg-fuchsia-50"
              >
                <Sparkles className="w-4 h-4" /> Load More Products ({items.length} of {total})
              </Button>
            )}
            <Link href="/trending-products">
              <Button size="md" className="bg-gradient-to-r from-fuchsia-700 to-purple-700 text-white border-0">
                Explore All {total} Trending Products <ArrowRight className="w-4 h-4" />
              </Button>
            </Link>
          </div>
        </>
      )}
    </section>
  );
}
