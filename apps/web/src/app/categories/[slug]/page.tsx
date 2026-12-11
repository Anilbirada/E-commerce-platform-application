"use client";

import React from "react";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { ProductCard } from "@/components/ProductCard";
import { CategorySidebar } from "@/components/CategorySidebar";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/DesignSystem";

export default function CategoryPage() {
  const { slug } = useParams<{ slug: string }>();

  const { data: category, isLoading: catLoading } = useQuery({
    queryKey: ["category", slug],
    queryFn: () => apiFetch(`/categories/${slug}`),
  });

  const { data: prodData, isLoading: prodLoading, error, refetch } = useQuery({
    queryKey: ["category-products", slug],
    queryFn: () => apiFetch(`/products?category_slug=${slug}&page_size=24`),
  });

  const items = prodData?.items || [];

  return (
    <div className="max-w-[1440px] mx-auto px-4 py-8 flex flex-col lg:flex-row gap-7">
      <CategorySidebar activeSlug={slug} />

      <div className="flex-1 min-w-0 space-y-6">
        {catLoading || prodLoading ? (
          <LoadingState label="Loading category..." />
        ) : error ? (
          <ErrorState message={(error as Error).message} onRetry={() => refetch()} />
        ) : (
          <>
            <div className="bg-gradient-to-r from-brand-navy via-blue-700 to-cyan-600 text-white rounded-3xl p-6 md:p-8 shadow-card">
              <h1 className="text-2xl md:text-3xl font-extrabold">{category?.name || "Category"}</h1>
              <p className="text-blue-100 text-sm md:text-base mt-2 max-w-2xl">
                {category?.description || "Explore verified products and services in this department."}
              </p>
              {category?.subcategories?.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-4">
                  {category.subcategories.map((sub: any) => (
                    <span
                      key={sub.id}
                      className="px-3 py-1 rounded-full bg-white/15 text-white text-xs font-semibold backdrop-blur-sm"
                    >
                      {sub.name}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {items.length === 0 ? (
              <EmptyState
                title="No products listed in this category yet"
                description="Products added to this category from the Admin Portal will appear here automatically."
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
