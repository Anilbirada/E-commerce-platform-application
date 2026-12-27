"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Scale, Trash2, ArrowLeft } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useDiscoveryStore } from "@/store/compareStore";
import { ProductVisual } from "@/components/ui/ProductVisual";
import { Badge, Button, Card, EmptyState, LoadingState } from "@/components/ui/DesignSystem";

export default function ComparePage() {
  const { compareItems, removeCompare, clearCompare } = useDiscoveryStore();
  const ids = compareItems.map((c) => c.id).join(",");

  const { data, isLoading } = useQuery({
    queryKey: ["compare-products", ids],
    queryFn: () => apiFetch(`/products/compare?ids=${ids}`),
    enabled: compareItems.length > 0,
  });

  const items: any[] = data?.items || [];
  const specKeys: string[] = data?.spec_keys || [];
  const minPrice = items.length
    ? Math.min(...items.map((p) => Number(p.selling_price || Infinity)))
    : Infinity;

  return (
    <div className="max-w-[1440px] mx-auto px-4 py-8 space-y-6 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/products" className="text-xs font-bold text-fuchsia-700 hover:underline inline-flex items-center gap-1 mb-1">
            <ArrowLeft className="w-3.5 h-3.5" /> Continue Shopping
          </Link>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#153E75] flex items-center gap-2">
            <Scale className="w-6 h-6 text-fuchsia-700" /> Compare Products ({compareItems.length}/4)
          </h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Side-by-side comparison using verified store pricing, live inventory, and real product specifications.
          </p>
        </div>
        {compareItems.length > 0 && (
          <Button size="sm" variant="outline" onClick={clearCompare}>
            <Trash2 className="w-4 h-4 text-red-600" /> Clear All
          </Button>
        )}
      </div>

      {compareItems.length === 0 ? (
        <EmptyState
          title="No products selected for comparison"
          description="Tap the Compare icon on up to 4 product cards to compare prices, stock, and verified specifications side by side."
          action={
            <Link href="/trending-products">
              <Button>Browse Trending Products</Button>
            </Link>
          }
        />
      ) : isLoading ? (
        <LoadingState label="Loading verified comparison data..." />
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-sm text-left border-collapse min-w-[640px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70">
                <th className="p-4 w-44 text-xs font-extrabold uppercase tracking-wider text-slate-500">Attribute</th>
                {items.map((p) => (
                  <th key={p.id} className="p-4 align-top min-w-[200px] border-l border-slate-100">
                    <div className="space-y-2.5">
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => removeCompare(p.id)}
                          className="text-xs font-semibold text-slate-400 hover:text-red-600"
                        >
                          Remove ×
                        </button>
                      </div>
                      <Link href={`/products/${p.slug}`} className="block aspect-square max-w-[160px] mx-auto rounded-2xl overflow-hidden bg-white border border-slate-100">
                        <ProductVisual imageUrl={p.images?.[0]?.url} productName={p.name} />
                      </Link>
                      <Link href={`/products/${p.slug}`} className="font-bold text-sm text-[#153E75] hover:text-fuchsia-700 line-clamp-2 block">
                        {p.name}
                      </Link>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
              <tr>
                <td className="p-4 font-bold text-slate-600 bg-slate-50/40">Selling Price</td>
                {items.map((p) => {
                  const pr = Number(p.selling_price || 0);
                  const isBest = pr > 0 && pr === minPrice && items.length > 1;
                  return (
                    <td key={p.id} className={`p-4 border-l border-slate-100 ${isBest ? "bg-emerald-50/50" : ""}`}>
                      <span className="text-lg font-extrabold text-[#153E75]">
                        ₹{pr.toLocaleString("en-IN")}
                      </span>
                      {Number(p.mrp) > pr && (
                        <span className="ml-2 text-xs text-slate-400 line-through">
                          ₹{Number(p.mrp).toLocaleString("en-IN")}
                        </span>
                      )}
                      {isBest && (
                        <div className="mt-1"><Badge tone="green">Lowest Price</Badge></div>
                      )}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td className="p-4 font-bold text-slate-600 bg-slate-50/40">Availability</td>
                {items.map((p) => (
                  <td key={p.id} className="p-4 border-l border-slate-100">
                    <Badge tone={p.in_stock || p.available_stock > 0 ? "green" : "amber"}>
                      {p.in_stock || p.available_stock > 0
                        ? `In Stock (${p.available_stock} units)`
                        : "Out of Stock"}
                    </Badge>
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 font-bold text-slate-600 bg-slate-50/40">Brand</td>
                {items.map((p) => (
                  <td key={p.id} className="p-4 border-l border-slate-100 font-semibold text-slate-700">
                    {p.brand_name || "—"}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 font-bold text-slate-600 bg-slate-50/40">Category</td>
                {items.map((p) => (
                  <td key={p.id} className="p-4 border-l border-slate-100 text-slate-700">
                    {p.category_name || "—"}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 font-bold text-slate-600 bg-slate-50/40">Delivery &amp; Pickup</td>
                {items.map((p) => (
                  <td key={p.id} className="p-4 border-l border-slate-100 text-xs text-slate-600">
                    Bengaluru 5-Zone Delivery (Free ≥ ₹500) &amp; Free Store Pickup at Yaranadahalli
                  </td>
                ))}
              </tr>
              {specKeys.map((key) => (
                <tr key={key}>
                  <td className="p-4 font-bold text-slate-600 bg-slate-50/40 capitalize">
                    {key.replace(/_/g, " ")}
                  </td>
                  {items.map((p) => (
                    <td key={p.id} className="p-4 border-l border-slate-100 text-slate-700">
                      {p.specifications?.[key] ? String(p.specifications[key]) : "—"}
                    </td>
                  ))}
                </tr>
              ))}
              <tr>
                <td className="p-4 font-bold text-slate-600 bg-slate-50/40">Action</td>
                {items.map((p) => (
                  <td key={p.id} className="p-4 border-l border-slate-100">
                    <Link href={`/products/${p.slug}`}>
                      <Button size="sm" className="w-full bg-gradient-to-r from-fuchsia-700 to-purple-700 text-white border-0">
                        View Product
                      </Button>
                    </Link>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
