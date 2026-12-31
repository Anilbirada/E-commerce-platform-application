"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Grid, List } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { ProductCard } from "@/components/ProductCard";
import { CategorySidebar } from "@/components/CategorySidebar";
import { EmptyState, ErrorState, LoadingState, ProductGridSkeleton, Button } from "@/components/ui/DesignSystem";

function ProductsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const q = searchParams.get("q") || "";
  const urlCat = searchParams.get("category") || searchParams.get("category_slug") || "";
  const urlBrand = searchParams.get("brand_id") || "";
  const urlInStock = searchParams.get("in_stock") === "true";
  const urlSort = searchParams.get("sort") || "relevance";
  const urlMaxPrice = searchParams.get("max_price") || "";
  const urlPage = Math.max(1, Number(searchParams.get("page") || "1") || 1);
  const [sort, setSort] = useState(urlSort);
  const [page, setPage] = useState(urlPage);
  const [view, setView] = useState<"grid" | "list">("grid");
  const [selectedCategory, setSelectedCategory] = useState(urlCat);
  const [selectedBrand, setSelectedBrand] = useState(urlBrand);
  const [inStockOnly, setInStockOnly] = useState(urlInStock);
  const [maxPrice, setMaxPrice] = useState(urlMaxPrice);

  useEffect(() => {
    setSelectedCategory(urlCat);
    setSelectedBrand(urlBrand);
    setInStockOnly(urlInStock);
    setSort(urlSort);
    setMaxPrice(urlMaxPrice);
    setPage(urlPage);
  }, [urlCat, q, urlBrand, urlInStock, urlSort, urlMaxPrice, urlPage]);

  const { data: brandsData } = useQuery({
    queryKey: ["public-brands"],
    queryFn: () => apiFetch("/brands"),
    staleTime: 5 * 60_000,
  });
  const brands = (brandsData?.brands || []).filter((b: any) => (b.product_count || 0) > 0);

  const syncUrl = (next: { category?: string; brand?: string; inStock?: boolean; maxPrice?: string; sort?: string; page?: number }) => {
    const nextCat = next.category !== undefined ? next.category : selectedCategory;
    const nextBrand = next.brand !== undefined ? next.brand : selectedBrand;
    const nextInStock = next.inStock !== undefined ? next.inStock : inStockOnly;
    const nextMax = next.maxPrice !== undefined ? next.maxPrice : maxPrice;
    const nextSort = next.sort !== undefined ? next.sort : sort;
    const nextPage = next.page !== undefined ? next.page : page;
    const nextParams = new URLSearchParams();
    if (q) nextParams.set("q", q);
    if (nextCat) nextParams.set("category_slug", nextCat);
    if (nextBrand) nextParams.set("brand_id", nextBrand);
    if (nextInStock) nextParams.set("in_stock", "true");
    if (nextMax) nextParams.set("max_price", nextMax);
    if (nextSort && nextSort !== "relevance") nextParams.set("sort", nextSort);
    if (nextPage > 1) nextParams.set("page", String(nextPage));
    router.replace(nextParams.toString() ? `/products?${nextParams.toString()}` : "/products", { scroll: false });
  };

  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (selectedCategory) params.set("category_slug", selectedCategory);
  if (selectedBrand) params.set("brand_id", selectedBrand);
  if (inStockOnly) params.set("in_stock", "true");
  if (maxPrice) params.set("max_price", maxPrice);
  params.set("sort", sort);
  params.set("page", String(page));
  params.set("page_size", "15");

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["products", q, selectedCategory, selectedBrand, inStockOnly, maxPrice, sort, page],
    queryFn: () => apiFetch(`/products?${params.toString()}`),
  });

  const items = data?.items || [];
  const total = data?.total || 0;
  const activeHeading = q
    ? `Search results for "${q}"`
    : selectedCategory
    ? selectedCategory.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
    : "All Retail Products";

  return (
    <div className="max-w-[1440px] mx-auto px-4 py-8 flex flex-col lg:flex-row gap-7">
      <CategorySidebar
        activeSlug={selectedCategory}
        onSelectCategory={(slug) => {
          const next = selectedCategory === slug ? "" : slug;
          setSelectedCategory(next);
          setPage(1);
          syncUrl({ category: next, page: 1 });
        }}
      />

      <div className="flex-1 min-w-0">
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-extrabold text-brand-navy">
              {activeHeading}
            </h1>
            <p className="text-sm text-brand-muted mt-0.5">
              {isLoading || isFetching
                ? "Loading verified products..."
                : `${total} verified product${total === 1 ? "" : "s"} available`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {brands.length > 0 && (
              <select
                value={selectedBrand}
                onChange={(e) => {
                  const v = e.target.value;
                  setSelectedBrand(v);
                  setPage(1);
                  syncUrl({ brand: v, page: 1 });
                }}
                aria-label="Filter by brand"
                className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm font-medium max-w-[170px]"
              >
                <option value="">All Brands</option>
                {brands.map((b: any) => (
                  <option key={b.id} value={String(b.id)}>
                    {b.name} ({b.product_count})
                  </option>
                ))}
              </select>
            )}

            <select
              value={maxPrice}
              onChange={(e) => {
                const v = e.target.value;
                setMaxPrice(v);
                setPage(1);
                syncUrl({ maxPrice: v, page: 1 });
              }}
              aria-label="Filter by maximum price"
              className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm font-medium"
            >
              <option value="">Any Price</option>
              <option value="100">Under ₹100</option>
              <option value="200">Under ₹200</option>
              <option value="500">Under ₹500</option>
              <option value="1000">Under ₹1,000</option>
              <option value="5000">Under ₹5,000</option>
            </select>

            <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-brand-navy cursor-pointer select-none">
              <input
                type="checkbox"
                checked={inStockOnly}
                onChange={(e) => {
                  const v = e.target.checked;
                  setInStockOnly(v);
                  setPage(1);
                  syncUrl({ inStock: v, page: 1 });
                }}
                className="accent-brand-primary"
              />
              In Stock
            </label>

            <select
              value={sort}
              onChange={(e) => {
                const v = e.target.value;
                setSort(v);
                setPage(1);
                syncUrl({ sort: v, page: 1 });
              }}
              aria-label="Sort products"
              className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm font-medium"
            >
              <option value="relevance">Relevance</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="newest">Newly Added</option>
              <option value="popular">Popular Products</option>
              <option value="discount">Best Offers</option>
              <option value="rating">Highest Rated</option>
            </select>

            <div className="flex rounded-xl border border-slate-200 bg-white overflow-hidden">
              <button
                type="button"
                onClick={() => setView("grid")}
                aria-label="Grid view"
                className={`p-2.5 ${view === "grid" ? "bg-brand-primary text-white" : "text-slate-600"}`}
              >
                <Grid className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setView("list")}
                aria-label="List view"
                className={`p-2.5 ${view === "list" ? "bg-brand-primary text-white" : "text-slate-600"}`}
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {isLoading ? (
          <ProductGridSkeleton count={9} cols="grid-cols-1 sm:grid-cols-2 xl:grid-cols-3" />
        ) : error ? (
          <ErrorState message={(error as Error).message} onRetry={() => refetch()} />
        ) : items.length === 0 ? (
          <EmptyState
            title="No products match your filters"
            description="Try clearing your search or selecting another category from the sidebar."
            action={
              <Button
                onClick={() => {
                  setSelectedCategory("");
                  setMaxPrice("");
                  setSort("relevance");
                  setPage(1);
                  router.replace("/products", { scroll: false });
                }}
              >
                Reset Filters
              </Button>
            }
          />
        ) : (
          <>
            <div className={view === "grid" ? "grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-6" : "space-y-4"}>
              {items.map((p: any) => (
                <ProductCard key={p.id} product={p} view={view} />
              ))}
            </div>
            <div className="flex justify-center items-center gap-3 mt-10">
              <Button
                variant="outline"
                disabled={page <= 1}
                onClick={() => {
                  const np = Math.max(1, page - 1);
                  setPage(np);
                  syncUrl({ page: np });
                }}
              >
                Previous
              </Button>
              <span className="px-4 py-2 text-sm font-bold text-brand-navy">
                Page {page} of {Math.max(1, Math.ceil(total / 15))}
              </span>
              <Button
                variant="outline"
                disabled={page * 15 >= total}
                onClick={() => {
                  const np = page + 1;
                  setPage(np);
                  syncUrl({ page: np });
                }}
              >
                Next
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function ProductsPage() {
  return (
    <Suspense fallback={<LoadingState label="Loading catalogue..." />}>
      <ProductsContent />
    </Suspense>
  );
}
