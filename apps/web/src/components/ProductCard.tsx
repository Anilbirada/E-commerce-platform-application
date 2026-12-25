"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShoppingCart, Star, Heart, Zap } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { useToast } from "@/components/ui/ToastProvider";
import { ProductVisual } from "@/components/ui/ProductVisual";
import { Badge, Button } from "@/components/ui/DesignSystem";

export const ProductCard = React.memo(function ProductCard({
  product,
  view = "grid",
}: {
  product: any;
  view?: "grid" | "list";
}) {
  const router = useRouter();
  const qc = useQueryClient();
  const { showToast } = useToast();
  const { setGuestToken, user, accessToken } = useAuthStore();

  const addToCart = useMutation({
    mutationFn: (goCheckout: boolean) =>
      apiFetch("/cart/items", {
        method: "POST",
        body: JSON.stringify({
          product_id: product.id,
          variant_id: product.variants?.[0]?.id,
          quantity: 1,
        }),
      }).then((data) => ({ data, goCheckout })),
    onSuccess: ({ data, goCheckout }) => {
      if (data?.guest_token) setGuestToken(data.guest_token);
      qc.invalidateQueries({ queryKey: ["cart"] });
      showToast(`Added "${product.name}" to cart`, "success");
      if (goCheckout) router.push("/checkout");
    },
    onError: (err: any) => showToast(err.message || "Could not add to cart", "error"),
  });

  const { data: wishlistData } = useQuery({
    queryKey: ["wishlist"],
    queryFn: () => apiFetch("/customers/wishlist"),
    enabled: Boolean(user && accessToken),
    staleTime: 30_000,
  });

  const isWishlisted = Boolean(
    (wishlistData?.items || []).some(
      (item: any) => item.product_id === product.id || item.id === product.id
    )
  );

  const toggleWishlist = useMutation({
    mutationFn: () =>
      apiFetch(`/customers/wishlist/${product.id}`, {
        method: isWishlisted ? "DELETE" : "POST",
      }),
    onSuccess: (data: any) => {
      qc.setQueryData(["wishlist"], data);
      qc.invalidateQueries({ queryKey: ["wishlist"] });
      showToast(
        data?.wishlisted === false ? "Removed from your Wishlist" : "Saved to your Wishlist",
        "success"
      );
    },
    onError: (err: any) => showToast(err.message || "Could not update wishlist", "error"),
  });

  const primaryImage = product.images?.[0]?.url;
  const isList = view === "list";

  return (
    <div
      className={`group bg-white rounded-3xl border border-slate-200/80 shadow-card hover:shadow-elevated transition-all duration-200 overflow-hidden ${
        isList ? "flex flex-col sm:flex-row" : "flex flex-col hover:-translate-y-0.5"
      }`}
    >
      {/* Image Area */}
      <Link
        href={`/products/${product.slug}`}
        className={`relative bg-white overflow-hidden block shrink-0 ${
          isList
            ? "w-full sm:w-52 h-48 sm:h-auto border-b sm:border-b-0 sm:border-r border-slate-100"
            : "aspect-[4/3] border-b border-slate-100"
        }`}
      >
        <ProductVisual
          imageUrl={primaryImage}
          productName={product.name}
          brandName={product.brand_name}
          categoryName={product.category_name}
        />

        <div className="absolute top-3 left-3 flex flex-col gap-1.5">
          {product.discount_percentage > 0 && (
            <span className="px-2.5 py-1 rounded-full bg-gradient-to-r from-orange-500 to-amber-400 text-white text-xs font-extrabold shadow-sm">
              {product.discount_percentage}% OFF
            </span>
          )}
          {product.is_trending && (
            <span className="px-2.5 py-0.5 rounded-full bg-gradient-to-r from-purple-600 to-pink-500 text-white text-[11px] font-bold shadow-sm">
              Trending
            </span>
          )}
        </div>

        <button
          type="button"
          disabled={toggleWishlist.isPending}
          onClick={(e) => {
            e.preventDefault();
            if (!user) {
              showToast("Please sign in to save items to your Wishlist", "info");
              router.push("/auth");
              return;
            }
            toggleWishlist.mutate();
          }}
          aria-label={isWishlisted ? "Remove from wishlist" : "Add to wishlist"}
          aria-pressed={isWishlisted}
          className={`absolute top-3 right-3 w-9 h-9 rounded-full bg-white/95 hover:scale-110 flex items-center justify-center shadow-sm transition-all ${
            isWishlisted ? "text-pink-600" : "text-slate-600 hover:text-pink-600"
          }`}
        >
          <Heart className={`w-4 h-4 ${isWishlisted ? "fill-current" : ""}`} />
        </button>
      </Link>

      {/* Details & Actions */}
      <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-brand-primary mb-1">
            {product.brand_name || product.category_name}
          </div>
          <Link
            href={`/products/${product.slug}`}
            className="font-bold text-[17px] leading-snug text-brand-navy hover:text-brand-primary line-clamp-2 mb-1.5 block"
          >
            {product.name}
          </Link>
          {product.short_description && (
            <p className="text-[13.5px] text-brand-muted line-clamp-2 mb-3">
              {product.short_description}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2 mb-3">
            {product.rating_count > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-bold border border-emerald-100">
                {product.rating_avg.toFixed(1)} <Star className="w-3 h-3 fill-current" /> ({product.rating_count})
              </span>
            )}
            <Badge tone={product.in_stock ? "green" : "blue"}>
              {product.product_type === "service"
                ? "Store Service"
                : product.product_type === "customizable"
                ? "Customizable"
                : product.in_stock
                ? "In Stock"
                : "Store & Delivery"}
            </Badge>
          </div>
        </div>

        <div className={`pt-3 border-t border-slate-100 ${isList ? "flex flex-wrap items-center justify-between gap-4" : "space-y-3"}`}>
          <div className="flex items-baseline gap-2 flex-wrap">
            {Number(product.selling_price) > 0 ? (
              <>
                <span className="text-[22px] font-extrabold text-brand-navy">
                  ₹{Number(product.selling_price).toLocaleString("en-IN")}
                </span>
                {product.mrp > product.selling_price && (
                  <span className="text-sm text-slate-400 line-through font-medium">
                    ₹{Number(product.mrp).toLocaleString("en-IN")}
                  </span>
                )}
              </>
            ) : (
              <span className="text-sm font-bold text-amber-700 bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200">
                Price Unavailable — Contact Store
              </span>
            )}
          </div>

          {Number(product.selling_price) > 0 ? (
            <div className={isList ? "flex items-center gap-2" : "grid grid-cols-2 gap-2"}>
              <Button
                size="sm"
                disabled={addToCart.isPending}
                onClick={() => addToCart.mutate(false)}
                className={isList ? "" : "w-full"}
              >
                <ShoppingCart className="w-4 h-4" />
                Add to Cart
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={addToCart.isPending}
                onClick={() => addToCart.mutate(true)}
                className={`border-blue-200 text-brand-primary hover:bg-blue-50 ${isList ? "" : "w-full"}`}
              >
                <Zap className="w-4 h-4" />
                Buy Now
              </Button>
            </div>
          ) : (
            <Link href={`/products/${product.slug}`} className="block">
              <Button size="sm" variant="outline" className="w-full border-slate-200 text-brand-navy hover:bg-slate-50">
                View Product &amp; Inquire
              </Button>
            </Link>
          )}
        </div>
      </div>
    </div>
  );
});
