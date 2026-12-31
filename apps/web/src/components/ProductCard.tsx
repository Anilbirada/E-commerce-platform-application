"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShoppingCart, Star, Heart, Zap, Eye, X, ExternalLink, Flame, Award, Scale } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { useDiscoveryStore } from "@/store/compareStore";
import { useToast } from "@/components/ui/ToastProvider";
import { ProductVisual } from "@/components/ui/ProductVisual";
import { Badge, Button } from "@/components/ui/DesignSystem";

export const ProductCard = React.memo(function ProductCard({
  product,
  view = "grid",
  compact = false,
  priority = false,
}: {
  product: any;
  view?: "grid" | "list";
  compact?: boolean;
  priority?: boolean;
}) {
  const router = useRouter();
  const qc = useQueryClient();
  const { showToast } = useToast();
  const { setGuestToken, user, accessToken } = useAuthStore();
  const { compareItems, toggleCompare } = useDiscoveryStore();
  const [quickViewOpen, setQuickViewOpen] = useState(false);
  const isCompared = compareItems.some((c) => c.id === product.id);

  const sellingPrice = Number(product.selling_price || 0);
  const mrp = Number(product.mrp || 0);
  const isPriced = sellingPrice > 0;
  const availableStock = Number(product.available_stock || 0);
  const isAvailable =
    product.track_inventory === false ||
    Boolean(product.in_stock) ||
    availableStock > 0;
  const canPurchase = isPriced && isAvailable;

  // Mathematically valid discount only when MRP > sellingPrice > 0
  const validDiscountPct =
    isPriced && mrp > sellingPrice
      ? Math.round(((mrp - sellingPrice) / mrp) * 100)
      : 0;

  const trendingBadge: string | null =
    product.trending_meta?.badge ||
    (product.is_trending && canPurchase ? "Trending" : null);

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
      showToast(`✓ Product added to your cart! ("${product.name}")`, "success");
      setQuickViewOpen(false);
      if (goCheckout) router.push("/checkout");
    },
    onError: (err: any) => showToast(err.message || "Could not add to cart", "error"),
  });

  const { data: wishlistData } = useQuery({
    queryKey: ["wishlist"],
    queryFn: () => apiFetch("/customers/wishlist"),
    enabled: Boolean(user && accessToken),
    staleTime: 60_000,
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
    <>
      <article
        className={`group bg-white rounded-2xl sm:rounded-3xl border border-slate-200/80 shadow-card hover:shadow-elevated hover:border-fuchsia-200 transition-all duration-200 overflow-hidden h-full ${
          isList ? "flex flex-col sm:flex-row" : "flex flex-col hover:-translate-y-0.5"
        }`}
      >
        {/* Image Area */}
        <div
          className={`relative bg-white overflow-hidden shrink-0 ${
            isList
              ? "w-full sm:w-52 h-48 sm:h-auto border-b sm:border-b-0 sm:border-r border-slate-100"
              : "aspect-square border-b border-slate-100"
          }`}
        >
          <Link
            href={`/products/${product.slug}`}
            className="block w-full h-full focus:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-600"
          >
            <ProductVisual
              imageUrl={primaryImage}
              productName={product.name}
              brandName={product.brand_name}
              categoryName={product.category_name}
              priority={priority}
              sizes={
                compact
                  ? "(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 20vw"
                  : "(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
              }
            />
          </Link>

          <div className="absolute top-2.5 left-2.5 flex flex-col gap-1 pointer-events-none">
            {validDiscountPct > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-gradient-to-r from-orange-500 to-amber-500 text-white text-[10px] sm:text-xs font-extrabold shadow-sm">
                {validDiscountPct}% OFF
              </span>
            )}
            {trendingBadge && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gradient-to-r from-fuchsia-700 to-purple-600 text-white text-[10px] font-bold shadow-sm">
                {trendingBadge === "Bestseller" ? (
                  <Award className="w-3 h-3" />
                ) : (
                  <Flame className="w-3 h-3" />
                )}
                {trendingBadge}
              </span>
            )}
          </div>

          <div className="absolute top-2.5 right-2.5 flex flex-col gap-1.5">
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
              aria-label={isWishlisted ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
              aria-pressed={isWishlisted}
              className={`w-8 h-8 rounded-full bg-white/95 hover:scale-110 flex items-center justify-center shadow-sm border border-slate-100 transition-all focus-visible:ring-2 focus-visible:ring-fuchsia-600 ${
                isWishlisted ? "text-pink-600" : "text-slate-600 hover:text-pink-600"
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${isWishlisted ? "fill-current" : ""}`} />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                setQuickViewOpen(true);
              }}
              aria-label={`Quick view ${product.name}`}
              className="w-8 h-8 rounded-full bg-white/95 hover:scale-110 flex items-center justify-center shadow-sm border border-slate-100 text-slate-600 hover:text-fuchsia-700 transition-all focus-visible:ring-2 focus-visible:ring-fuchsia-600"
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                const res = toggleCompare({
                  id: product.id,
                  name: product.name,
                  slug: product.slug,
                  selling_price: sellingPrice,
                  image_url: primaryImage,
                });
                if (res.limitReached) {
                  showToast("You can compare up to 4 products at once.", "info");
                } else {
                  showToast(
                    res.added ? `Added "${product.name}" to Compare` : `Removed from Compare`,
                    "success"
                  );
                }
              }}
              aria-label={isCompared ? `Remove ${product.name} from compare` : `Compare ${product.name}`}
              aria-pressed={isCompared}
              className={`w-8 h-8 rounded-full bg-white/95 hover:scale-110 flex items-center justify-center shadow-sm border border-slate-100 transition-all focus-visible:ring-2 focus-visible:ring-fuchsia-600 ${
                isCompared ? "text-fuchsia-700 bg-fuchsia-50 border-fuchsia-200" : "text-slate-600 hover:text-fuchsia-700"
              }`}
            >
              <Scale className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Details & Actions */}
        <div className={`${compact ? "p-3 sm:p-3.5" : "p-3.5 sm:p-4"} flex-1 flex flex-col justify-between gap-2.5 min-w-0`}>
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wide text-fuchsia-700 leading-snug break-words mb-1">
              {product.brand_name ? `${product.brand_name} • ` : ""}
              {product.category_name || "Store Collection"}
            </div>
            <Link
              href={`/products/${product.slug}`}
              className="font-bold text-[14px] sm:text-[15px] leading-snug text-brand-navy hover:text-fuchsia-700 line-clamp-2 break-words mb-1 block focus-visible:underline"
            >
              {product.name}
            </Link>
            {product.short_description && !compact && (
              <p className="text-[11px] text-slate-500 line-clamp-1 mb-1.5">
                {product.short_description}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              {product.pack_size && (
                <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-blue-50 text-blue-700 text-[10px] font-bold border border-blue-100">
                  {product.pack_size}
                </span>
              )}
              {product.rating_count > 0 && (
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[10px] font-bold border border-emerald-100">
                  {Number(product.rating_avg).toFixed(1)} <Star className="w-2.5 h-2.5 fill-current" />
                </span>
              )}
              <Badge tone={canPurchase ? "green" : "amber"}>
                {!isPriced
                  ? "Price Pending"
                  : product.product_type === "service"
                  ? "Store Service"
                  : isAvailable
                  ? availableStock > 0
                    ? `In Stock (${availableStock})`
                    : "In Stock"
                  : "Out of Stock"}
              </Badge>
            </div>
          </div>

          <div className={`pt-2.5 border-t border-slate-100 ${isList ? "flex flex-wrap items-center justify-between gap-3" : "space-y-2"}`}>
            <div className="flex items-baseline gap-1.5 flex-wrap">
              {isPriced ? (
                <>
                  <span className={`${compact ? "text-base sm:text-lg" : "text-lg sm:text-xl"} font-extrabold text-brand-navy`}>
                    ₹{sellingPrice.toLocaleString("en-IN")}
                  </span>
                  {mrp > sellingPrice && (
                    <span className="text-xs text-slate-400 line-through font-medium">
                      ₹{mrp.toLocaleString("en-IN")}
                    </span>
                  )}
                </>
              ) : (
                <span className="text-xs font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-lg border border-amber-200">
                  Price Pending
                </span>
              )}
            </div>

            {canPurchase ? (
              <div className="space-y-1.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  <Button
                    size="sm"
                    disabled={addToCart.isPending}
                    onClick={() => addToCart.mutate(false)}
                    className="w-full min-h-[44px] sm:min-h-[38px] !px-2.5 !py-2 !text-xs bg-gradient-to-r from-fuchsia-700 to-purple-700 hover:from-fuchsia-800 hover:to-purple-800 text-white border-0"
                  >
                    <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
                    <span>Add to Cart</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={addToCart.isPending}
                    onClick={() => addToCart.mutate(true)}
                    className="w-full min-h-[40px] sm:min-h-[38px] !px-2.5 !py-2 !text-xs border-fuchsia-200 text-fuchsia-800 hover:bg-fuchsia-50"
                  >
                    <Zap className="w-3.5 h-3.5 shrink-0" />
                    <span>Buy Now</span>
                  </Button>
                </div>
                <Link
                  href={`/products/${product.slug}`}
                  className="block text-center py-1 text-xs font-semibold text-slate-600 hover:text-fuchsia-700 transition-colors"
                >
                  View Details &rarr;
                </Link>
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-amber-700 bg-amber-50/80 border border-amber-200/80 rounded-xl px-2.5 py-1.5 text-center">
                  {!isPriced ? "Unpriced — Store Inquiry Only" : "Currently Out of Stock"}
                </div>
                <Link href={`/products/${product.slug}`} className="block">
                  <Button size="sm" variant="outline" className="w-full !text-xs border-slate-200 text-brand-navy hover:bg-slate-50">
                    View Details
                  </Button>
                </Link>
              </div>
            )}
          </div>
        </div>
      </article>

      {/* Quick View Modal */}
      {quickViewOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Quick view ${product.name}`}
          className="fixed inset-0 z-[90] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setQuickViewOpen(false)}
        >
          <div
            className="bg-white rounded-3xl shadow-2xl max-w-2xl w-full overflow-hidden border border-slate-200 grid grid-cols-1 sm:grid-cols-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative aspect-square bg-slate-50 border-b sm:border-b-0 sm:border-r border-slate-100">
              <ProductVisual
                imageUrl={primaryImage}
                productName={product.name}
                brandName={product.brand_name}
                categoryName={product.category_name}
                priority
              />
            </div>
            <div className="p-5 sm:p-6 flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-fuchsia-700">
                    {product.brand_name || product.category_name}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuickViewOpen(false)}
                    aria-label="Close quick view"
                    className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <h3 className="text-lg font-extrabold text-brand-navy leading-snug">{product.name}</h3>
                <div className="text-xs text-slate-500">SKU: {product.sku}</div>
                <div className="flex items-baseline gap-2 flex-wrap pt-1">
                  {isPriced ? (
                    <>
                      <span className="text-2xl font-extrabold text-brand-navy">
                        ₹{sellingPrice.toLocaleString("en-IN")}
                      </span>
                      {mrp > sellingPrice && (
                        <span className="text-sm text-slate-400 line-through">
                          ₹{mrp.toLocaleString("en-IN")}
                        </span>
                      )}
                      {validDiscountPct > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-orange-500 text-white text-xs font-bold">
                          Save {validDiscountPct}%
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="text-sm font-bold text-amber-700">Price Pending Verification</span>
                  )}
                </div>
                <Badge tone={canPurchase ? "green" : "amber"}>
                  {canPurchase
                    ? availableStock > 0
                      ? `In Stock (${availableStock} available)`
                      : "In Stock"
                    : "Currently Out of Stock"}
                </Badge>
                {product.short_description && (
                  <p className="text-xs text-slate-600 line-clamp-3 leading-relaxed">
                    {product.short_description}
                  </p>
                )}
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-100">
                {canPurchase ? (
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      size="sm"
                      disabled={addToCart.isPending}
                      onClick={() => addToCart.mutate(false)}
                      className="w-full bg-gradient-to-r from-fuchsia-700 to-purple-700 text-white border-0"
                    >
                      <ShoppingCart className="w-4 h-4" /> Add to Cart
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={addToCart.isPending}
                      onClick={() => addToCart.mutate(true)}
                      className="w-full border-fuchsia-200 text-fuchsia-800 hover:bg-fuchsia-50"
                    >
                      <Zap className="w-4 h-4" /> Buy Now
                    </Button>
                  </div>
                ) : (
                  <div className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-2.5 text-center">
                    Not currently available for online checkout
                  </div>
                )}
                <Link
                  href={`/products/${product.slug}`}
                  onClick={() => setQuickViewOpen(false)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-brand-navy hover:bg-slate-50"
                >
                  Open Full Product Page <ExternalLink className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
});
