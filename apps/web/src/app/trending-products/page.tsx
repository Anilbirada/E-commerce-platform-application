"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Flame, Search, SlidersHorizontal, AlertCircle } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { ProductCard } from "@/components/ProductCard";
import { Button, EmptyState, ErrorState, LoadingState, ProductGridSkeleton } from "@/components/ui/DesignSystem";

function TrendingProductsPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const urlQ = searchParams.get("q") || "";
  const urlCat = searchParams.get("category_slug") || "";
  const urlPeriod = (searchParams.get("period") || "month") as "today" | "week" | "month" | "all";
  const urlSort = searchParams.get("sort") || "trending";
  const urlInStock = searchParams.get("in_stock_only") !== "false";
  const urlPage = Math.max(1, Number(searchParams.get("page") || "1") || 1);

  const [q, setQ] = useState(urlQ);
  const [category, setCategory] = useState(urlCat);
  const [period, setPeriod] = useState(urlPeriod);
  const [sort, setSort] = useState(urlSort);
  const [inStockOnly, setInStockOnly] = useState(urlInStock);
  const [page, setPage] = useState(urlPage);

  useEffect(() => {
    setQ(urlQ);
    setCategory(urlCat);
    setPeriod(urlPeriod);
    setSort(urlSort);
    setInStockOnly(urlInStock);
    setPage(urlPage);
  }, [urlQ, urlCat, urlPeriod, urlSort, urlInStock, urlPage]);

  const syncUrl = (next: {
    q?: string;
    category?: string;
    period?: "today" | "week" | "month" | "all";
    sort?: string;
    inStockOnly?: boolean;
    page?: number;
  }) => {
    const nq = next.q !== undefined ? next.q : q;
    const nc = next.category !== undefined ? next.category : category;
    const np = next.period !== undefined ? next.period : period;
    const ns = next.sort !== undefined ? next.sort : sort;
    const nis = next.inStockOnly !== undefined ? next.inStockOnly : inStockOnly;
    const npage = next.page !== undefined ? next.page : page;

    const sp = new URLSearchParams();
    if (nq.trim()) sp.set("q", nq.trim());
    if (nc) sp.set("category_slug", nc);
    if (np !== "month") sp.set("period", np);
    if (ns !== "trending") sp.set("sort", ns);
    if (!nis) sp.set("in_stock_only", "false");
    if (npage > 1) sp.set("page", String(npage));
    router.push(sp.toString() ? `/trending-products?${sp.toString()}` : "/trending-products", { scroll: false });
  };

  const { data: catsData } = useQuery({
    queryKey: ["categories"],
    queryFn: () => apiFetch("/categories"),
    staleTime: 5 * 60_000,
  });

  const apiParams = new URLSearchParams();
  apiParams.set("period", period);
  apiParams.set("sort", sort);
  apiParams.set("in_stock_only", String(inStockOnly));
  apiParams.set("page", String(page));
  apiParams.set("page_size", "30");
  if (category) apiParams.set("category_slug", category);
  if (q.trim()) apiParams.set("q", q.trim());

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["trending-products-page", period, sort, category, q.trim(), inStockOnly, page],
    queryFn: () => apiFetch(`/trending-products?${apiParams.toString()}`),
    staleTime: 30_000,
  });

  const items = data?.items || [];
  const total = data?.total || 0;
  const totalPages = data?.total_pages || 1;
  const elig = data?.eligibility_summary;
  const categories = catsData?.categories || [];

  return (
    <div className="max-w-[1440px] mx-auto px-4 py-8 space-y-6">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="text-xs font-medium text-brand-muted flex items-center gap-2">
        <Link href="/" className="hover:text-fuchsia-700">Home</Link>
        <span>/</span>
        <span className="text-brand-navy font-semibold">Trending Products</span>
      </nav>

      {/* Header */}
      <div className="bg-gradient-to-r from-[#2E1065] via-[#6B21A8] to-[#A21CAF] rounded-3xl p-6 sm:p-8 text-white shadow-elevated flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 text-xs font-bold uppercase tracking-wider">
            <Flame className="w-3.5 h-3.5 text-amber-300" /> Dynamic Store Rankings
          </div>
          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight">🔥 Trending Products</h1>
          <p className="text-sm text-white/90 max-w-2xl">
            Discover popular products, customer favourites and the latest picks from ADHYA FANCY GENERAL STORE.
          </p>
        </div>
        {elig && (
          <div className="grid grid-cols-2 gap-3 shrink-0 bg-white/10 backdrop-blur rounded-2xl p-3.5 text-center">
            <div>
              <div className="text-xl sm:text-2xl font-extrabold">{elig.total_eligible}</div>
              <div className="text-[11px] text-white/80">Ready to Buy</div>
            </div>
            <div>
              <div className="text-xl sm:text-2xl font-extrabold">{elig.total_published}</div>
              <div className="text-[11px] text-white/80">Published Items</div>
            </div>
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm space-y-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            syncUrl({ q, page: 1 });
          }}
          className="flex flex-col lg:flex-row gap-3"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search trending products..."
              aria-label="Search trending products"
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:bg-white focus:outline-none focus:border-fuchsia-600"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={period}
              onChange={(e) => {
                const v = e.target.value as any;
                setPeriod(v);
                setPage(1);
                syncUrl({ period: v, page: 1 });
              }}
              aria-label="Trending period"
              className="px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs sm:text-sm font-semibold"
            >
              <option value="today">Trending Today</option>
              <option value="week">Trending This Week</option>
              <option value="month">Trending This Month</option>
              <option value="all">All-Time Popular</option>
            </select>

            <select
              value={sort}
              onChange={(e) => {
                const v = e.target.value;
                setSort(v);
                setPage(1);
                syncUrl({ sort: v, page: 1 });
              }}
              aria-label="Sort products"
              className="px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs sm:text-sm font-semibold"
            >
              <option value="trending">Sort: Popularity</option>
              <option value="most_purchased">Most Purchased</option>
              <option value="most_viewed">Most Viewed</option>
              <option value="favourites">Customer Favourites</option>
              <option value="newest">Recently Added</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
            </select>

            <label className="inline-flex items-center gap-2 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs sm:text-sm font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={inStockOnly}
                onChange={(e) => {
                  const v = e.target.checked;
                  setInStockOnly(v);
                  setPage(1);
                  syncUrl({ inStockOnly: v, page: 1 });
                }}
                className="accent-fuchsia-700"
              />
              In Stock Only
            </label>

            <Button type="submit" size="sm" className="bg-gradient-to-r from-fuchsia-700 to-purple-700 text-white border-0">
              Apply
            </Button>
          </div>
        </form>

        {categories.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <button
              type="button"
              onClick={() => {
                setCategory("");
                setPage(1);
                syncUrl({ category: "", page: 1 });
              }}
              className={`px-3 py-1.5 rounded-full text-xs font-bold shrink-0 ${
                category === ""
                  ? "bg-gradient-to-r from-fuchsia-700 to-purple-700 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-fuchsia-50"
              }`}
            >
              All Categories
            </button>
            {categories.map((c: any) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  const next = category === c.slug ? "" : c.slug;
                  setCategory(next);
                  setPage(1);
                  syncUrl({ category: next, page: 1 });
                }}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold shrink-0 ${
                  category === c.slug
                    ? "bg-gradient-to-r from-fuchsia-700 to-purple-700 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-fuchsia-50"
                }`}
              >
                {c.name} ({c.product_count})
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Results Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
        <div>
          Showing <strong>{items.length}</strong> of <strong>{total}</strong>{" "}
          {inStockOnly ? "in-stock trending" : "priced"} products (Page {page} of {totalPages})
        </div>
        {elig && elig.total_eligible < 30 && inStockOnly && (
          <button
            type="button"
            onClick={() => {
              setInStockOnly(false);
              setPage(1);
              syncUrl({ inStockOnly: false, page: 1 });
            }}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-xl hover:bg-amber-100"
          >
            <AlertCircle className="w-3.5 h-3.5" /> Only {elig.total_eligible} in stock — view all {elig.total_verified_price} priced items
          </button>
        )}
      </div>

      {/* Grid */}
      {isLoading ? (
        <ProductGridSkeleton count={10} />
      ) : error ? (
        <ErrorState message={(error as Error).message} onRetry={() => refetch()} />
      ) : items.length === 0 ? (
        <EmptyState
          title="No trending products match your filters"
          description="Try removing filters or turning off 'In Stock Only' to explore the full store catalogue."
          action={
            <Button
              size="sm"
              onClick={() => {
                setQ("");
                setCategory("");
                setInStockOnly(false);
                setPage(1);
                syncUrl({ q: "", category: "", inStockOnly: false, page: 1 });
              }}
            >
              Show All Priced Products
            </Button>
          }
        />
      ) : (
        <>
          <div
            className={`grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4 ${
              isFetching ? "opacity-80" : ""
            }`}
          >
            {items.map((p: any, idx: number) => (
              <ProductCard key={p.id} product={p} compact priority={idx < 5} />
            ))}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-4">
              <Button
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => {
                  const next = Math.max(1, page - 1);
                  setPage(next);
                  syncUrl({ page: next });
                }}
              >
                &larr; Previous
              </Button>
              <span className="text-xs sm:text-sm font-bold text-brand-navy">
                Page {page} of {totalPages}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={page >= totalPages}
                onClick={() => {
                  const next = Math.min(totalPages, page + 1);
                  setPage(next);
                  syncUrl({ page: next });
                }}
              >
                Next &rarr;
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function TrendingProductsPage() {
  return (
    <Suspense fallback={<LoadingState label="Loading trending products..." />}>
      <TrendingProductsPageContent />
    </Suspense>
  );
}
