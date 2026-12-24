"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { ProductCard } from "@/components/ProductCard";
import { CategorySidebar } from "@/components/CategorySidebar";
import { Button, EmptyState, ErrorState, ProductGridSkeleton } from "@/components/ui/DesignSystem";

export default function CategoryPage() {
  const { slug } = useParams<{ slug: string }>();
  const [sort, setSort] = useState("relevance");
  const [maxPrice, setMaxPrice] = useState("");
  const [page, setPage] = useState(1);

  const { data: category, isLoading: catLoading } = useQuery({
    queryKey: ["category", slug],
    queryFn: () => apiFetch(`/categories/${slug}`),
  });

  const params = new URLSearchParams();
  params.set("category_slug", slug);
  params.set("sort", sort);
  if (maxPrice) params.set("max_price", maxPrice);
  params.set("page", String(page));
  params.set("page_size", "24");

  const { data: prodData, isLoading: prodLoading, error, refetch } = useQuery({
    queryKey: ["category-products", slug, sort, maxPrice, page],
    queryFn: () => apiFetch(`/products?${params.toString()}`),
  });

  const items = prodData?.items || [];
  const total = prodData?.total || 0;

  return (
    <div className="max-w-[1440px] mx-auto px-4 py-8 flex flex-col lg:flex-row gap-7">
      <CategorySidebar activeSlug={slug} />

      <div className="flex-1 min-w-0 space-y-6">
        {catLoading || prodLoading ? (
          <ProductGridSkeleton count={8} cols="grid-cols-1 sm:grid-cols-2 xl:grid-cols-3" />
        ) : error ? (
          <ErrorState message={(error as Error).message} onRetry={() => refetch()} />
        ) : (
          <>
            <div className="bg-gradient-to-r from-brand-navy via-purple-700 to-brand-primary text-white rounded-3xl p-6 md:p-8 shadow-card">
              {category?.is_subcategory && category?.parent_category && (
                <div className="text-xs font-semibold text-purple-200 mb-2 flex items-center gap-1.5">
                  <Link href={`/categories/${category.parent_category.slug}`} className="hover:underline">
                    {category.parent_category.name}
                  </Link>
                  <span>/</span>
                  <span className="text-white">{category.name}</span>
                </div>
              )}
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="text-2xl md:text-3xl font-extrabold">{category?.name || "Category"}</h1>
                  <p className="text-blue-100 text-sm md:text-base mt-2 max-w-2xl">
                    {category?.description || `Showing ${total} verified products in ${category?.name || "this department"}.`}
                  </p>
                </div>
                <span className="px-3.5 py-1.5 rounded-full bg-white/15 text-white text-xs font-bold">
                  {total} product{total === 1 ? "" : "s"}
                </span>
              </div>

              {category?.subcategories?.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-4">
                  {category.parent_category && (
                    <Link
                      href={`/categories/${category.parent_category.slug}`}
                      className="px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition-colors"
                    >
                      All {category.parent_category.name}
                    </Link>
                  )}
                  {category.subcategories.map((sub: any) => {
                    const isCurrentSub = sub.slug === slug;
                    return (
                      <Link
                        key={sub.id}
                        href={`/categories/${sub.slug}`}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all ${
                          isCurrentSub
                            ? "bg-white text-purple-800 shadow-sm font-bold"
                            : "bg-white/15 hover:bg-white/25 text-white"
                        }`}
                      >
                        {sub.name}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Filter & Sort Bar */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm font-semibold text-brand-navy">
                Showing {items.length} of {total} items
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <select
                  value={maxPrice}
                  onChange={(e) => { setMaxPrice(e.target.value); setPage(1); }}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm font-medium"
                >
                  <option value="">Any Price</option>
                  <option value="200">Under ₹200</option>
                  <option value="500">Under ₹500</option>
                  <option value="1000">Under ₹1,000</option>
                  <option value="5000">Under ₹5,000</option>
                </select>
                <select
                  value={sort}
                  onChange={(e) => { setSort(e.target.value); setPage(1); }}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm font-medium"
                >
                  <option value="relevance">Relevance</option>
                  <option value="price_asc">Price: Low to High</option>
                  <option value="price_desc">Price: High to Low</option>
                  <option value="rating">Highest Rated</option>
                </select>
              </div>
            </div>

            {items.length === 0 ? (
              <EmptyState
                title="No products match this subcategory filter"
                description="Try clearing the price filter or selecting another subcategory."
                action={
                  maxPrice ? (
                    <Button onClick={() => setMaxPrice("")}>Reset Price Filter</Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-6">
                {items.map((p: any) => (
                  <ProductCard key={p.id} product={p} />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
