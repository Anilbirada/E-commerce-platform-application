"use client";

import React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Heart, ShoppingCart, Trash2 } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { Button, Card, EmptyState, LoadingState } from "@/components/ui/DesignSystem";
import { ProductVisual } from "@/components/ui/ProductVisual";
import { useToast } from "@/components/ui/ToastProvider";

export default function WishlistPage() {
  const qc = useQueryClient();
  const { user } = useAuthStore();
  const { showToast } = useToast();

  const { data, isLoading } = useQuery({
    queryKey: ["wishlist"],
    queryFn: () => apiFetch("/customers/wishlist"),
    enabled: !!user,
  });

  const removeMutation = useMutation({
    mutationFn: (productId: number) =>
      apiFetch(`/customers/wishlist/${productId}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["wishlist"] });
      showToast("Removed from wishlist", "info");
    },
  });

  const moveToCartMutation = useMutation({
    mutationFn: async (item: any) => {
      if (!item.default_variant_id) {
        throw new Error("Please open the product page to select a variant.");
      }
      await apiFetch("/cart/items", {
        method: "POST",
        body: JSON.stringify({
          product_id: item.product_id,
          variant_id: item.default_variant_id,
          quantity: 1,
        }),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["cart"] });
      showToast("Added to cart!", "success");
    },
    onError: (err: any) => showToast(err.message || "Unable to add to cart", "error"),
  });

  if (!user) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-14 text-center space-y-4">
        <Heart className="w-12 h-12 text-brand-primary mx-auto" />
        <h1 className="text-2xl font-bold text-brand-navy">Sign in to view your Wishlist</h1>
        <p className="text-sm text-brand-muted">Save your favourite products across devices.</p>
        <Link href="/auth"><Button>Sign In / Register</Button></Link>
      </div>
    );
  }

  if (isLoading) return <LoadingState label="Loading your wishlist..." />;

  const items = data?.items || [];

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-brand-navy flex items-center gap-2">
          <Heart className="w-6 h-6 text-rose-500" /> My Wishlist ({items.length})
        </h1>
        <Link href="/products"><Button variant="outline">Continue Shopping</Button></Link>
      </div>

      {items.length === 0 ? (
        <EmptyState
          title="Your wishlist is empty"
          description="Browse our catalogue and tap the heart icon on any product to save it here."
          action={<Link href="/products"><Button>Explore Products</Button></Link>}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {items.map((item: any) => (
            <Card key={item.product_id} className="p-4 flex flex-col justify-between gap-3">
              <Link href={`/products/${item.slug}`} className="block space-y-2">
                <div className="aspect-square rounded-xl overflow-hidden bg-slate-50">
                  <ProductVisual
                    imageUrl={item.image_url}
                    productName={item.product_name || item.name || "Product"}
                    className="w-full h-full object-cover"
                  />
                </div>
                <h2 className="font-semibold text-sm text-brand-navy line-clamp-2">
                  {item.product_name || item.name}
                </h2>
                {item.selling_price != null && (
                  <div className="font-bold text-brand-primary">
                    ₹{Number(item.selling_price).toLocaleString("en-IN")}
                  </div>
                )}
              </Link>
              <div className="flex gap-2 pt-1">
                <Button
                  size="sm"
                  className="flex-1 gap-1"
                  onClick={() => moveToCartMutation.mutate(item)}
                  disabled={moveToCartMutation.isPending}
                >
                  <ShoppingCart className="w-3.5 h-3.5" /> Add
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => removeMutation.mutate(item.product_id)}
                  aria-label="Remove from wishlist"
                >
                  <Trash2 className="w-3.5 h-3.5 text-brand-error" />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
