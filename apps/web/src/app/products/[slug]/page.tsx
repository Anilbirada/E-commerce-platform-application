"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  MapPin,
  ShieldCheck,
  ShoppingCart,
  Star,
  Zap,
  Truck,
  Store,
  Lock,
  Heart,
  ZoomIn,
  X,
  MessageCircle,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { buildWhatsAppHref } from "@/components/FloatingWhatsAppButton";
import { useAuthStore } from "@/store/authStore";
import { useDiscoveryStore } from "@/store/compareStore";
import { useToast } from "@/components/ui/ToastProvider";
import { ProductVisual } from "@/components/ui/ProductVisual";
import { ProductCard } from "@/components/ProductCard";
import { Badge, Button, Card, ErrorState, LoadingState } from "@/components/ui/DesignSystem";

export default function ProductDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const { showToast } = useToast();
  const { setGuestToken, user, accessToken } = useAuthStore();
  const { addGuestRecentlyViewed } = useDiscoveryStore();
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState("");
  const [reviewComment, setReviewComment] = useState("");

  const [selectedVariantId, setSelectedVariantId] = useState<number | null>(null);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [zoomOpen, setZoomOpen] = useState(false);

  useEffect(() => {
    if (!zoomOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setZoomOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [zoomOpen]);
  const [quantity, setQuantity] = useState(1);
  const [pinCode, setPinCode] = useState("");
  const [pinResult, setPinResult] = useState<any>(null);

  const { data: product, isLoading, error, refetch } = useQuery({
    queryKey: ["product", slug],
    queryFn: () => apiFetch(`/products/${slug}`),
  });

  // Track deduplicated product view + recently viewed history
  useEffect(() => {
    if (!product?.id) return;
    apiFetch(`/products/${product.id}/track-view`, { method: "POST" }).catch(() => {});
    if (user && accessToken) {
      apiFetch(`/customers/recently-viewed/${product.id}`, { method: "POST" }).catch(() => {});
    } else {
      addGuestRecentlyViewed(product);
    }
  }, [product?.id, user, accessToken, addGuestRecentlyViewed]);

  const submitReview = useMutation({
    mutationFn: () =>
      apiFetch(`/products/${product.id}/reviews`, {
        method: "POST",
        body: JSON.stringify({
          rating: reviewRating,
          title: reviewTitle.trim() || undefined,
          comment: reviewComment.trim() || undefined,
        }),
      }),
    onSuccess: () => {
      setReviewTitle("");
      setReviewComment("");
      showToast("Review submitted! It will appear once approved.", "success");
      refetch();
    },
    onError: (err: any) => showToast(err.message || "Could not submit review", "error"),
  });

  const { data: relatedData } = useQuery({
    queryKey: ["related-products", product?.category_id],
    queryFn: () => apiFetch(`/products?category_id=${product.category_id}&page_size=4`),
    enabled: !!product?.category_id,
  });

  const addToCart = useMutation({
    mutationFn: (goCheckout: boolean) =>
      apiFetch("/cart/items", {
        method: "POST",
        body: JSON.stringify({
          product_id: product.id,
          variant_id: selectedVariantId || product.variants?.[0]?.id,
          quantity,
        }),
      }).then((res) => ({ res, goCheckout })),
    onSuccess: ({ res, goCheckout }) => {
      if (res?.guest_token) setGuestToken(res.guest_token);
      qc.invalidateQueries({ queryKey: ["cart"] });
      showToast(`Added ${quantity} × "${product.name}" to cart`, "success");
      if (goCheckout) router.push("/checkout");
    },
    onError: (err: any) => showToast(err.message || "Failed to add to cart", "error"),
  });

  const { data: wishlistData } = useQuery({
    queryKey: ["wishlist"],
    queryFn: () => apiFetch("/customers/wishlist"),
    enabled: !!user,
    staleTime: 30_000,
  });

  const isWishlisted = Boolean(
    product &&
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
        data?.wishlisted === false ? "Removed from Wishlist" : "Saved to Wishlist",
        "success"
      );
    },
    onError: (err: any) => showToast(err.message || "Could not update wishlist", "error"),
  });

  const { data: pubSettings } = useQuery({
    queryKey: ["public-settings"],
    queryFn: () => apiFetch("/settings"),
    staleTime: 60_000,
  });

  const [pinError, setPinError] = useState("");
  const [selectedPinLocalityId, setSelectedPinLocalityId] = useState<string>("");
  const checkPin = async () => {
    const cleaned = pinCode.trim();
    setPinError("");
    setPinResult(null);
    setSelectedPinLocalityId("");
    if (!/^[1-9][0-9]{5}$/.test(cleaned)) {
      setPinError("Please enter a valid 6-digit PIN code.");
      return;
    }
    try {
      const orderAmt = Number(price || 0) * quantity;
      const qs = orderAmt > 0 ? `?order_amount=${encodeURIComponent(String(orderAmt))}` : "";
      const res = await apiFetch(`/delivery/check/${cleaned}${qs}`);
      setPinResult(res);
      if (res?.matches?.length > 0) {
        setSelectedPinLocalityId(String(res.matches[0].locality_id));
      }
    } catch (err: any) {
      setPinError(err.message || "Please enter a valid 6-digit PIN code.");
    }
  };

  if (isLoading) return <LoadingState label="Loading product details..." />;
  if (error || !product) {
    const errMsg = (error as Error)?.message || "Product not found";
    const isNotFound = /not found/i.test(errMsg) || !product;
    if (isNotFound) {
      return (
        <div className="max-w-3xl mx-auto px-4 py-14">
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-card p-8 sm:p-10 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-blue-50 text-brand-primary flex items-center justify-center mx-auto">
              <Store className="w-7 h-7" />
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-brand-navy">
              This product is currently unavailable
            </h1>
            <p className="text-sm text-brand-muted max-w-md mx-auto">
              The item you&apos;re looking for may have been updated or moved out of our active storefront catalogue. Explore our available products below.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Link href="/products">
                <Button size="md">Browse All Products</Button>
              </Link>
              <Link href="/">
                <Button size="md" variant="outline">Back to Home</Button>
              </Link>
            </div>
          </div>
        </div>
      );
    }
    return (
      <div className="max-w-5xl mx-auto p-6">
        <ErrorState message={errMsg} onRetry={() => refetch()} />
      </div>
    );
  }

  const activeVariant =
    product.variants?.find((v: any) => v.id === selectedVariantId) || product.variants?.[0];
  const price = activeVariant?.selling_price ?? product.selling_price;
  const mrp = activeVariant?.mrp ?? product.mrp;
  const images = product.images || [];
  const activeImageUrl = images[activeImageIdx]?.url || null;
  const related = (relatedData?.items || []).filter((p: any) => p.id !== product.id).slice(0, 4);

  return (
    <div className="max-w-[1440px] mx-auto px-4 py-6 sm:py-8 pb-44 lg:pb-12 space-y-12">
      {/* Breadcrumb */}
      <div className="text-xs font-medium text-brand-muted flex items-center gap-2">
        <Link href="/" className="hover:text-brand-primary">Home</Link>
        <span>/</span>
        <Link href="/products" className="hover:text-brand-primary">Products</Link>
        <span>/</span>
        <span className="text-brand-navy font-semibold">{product.name}</span>
      </div>

      {/* 3-COLUMN AMAZON-INSPIRED LUXURY LAYOUT */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* LEFT: Image Gallery + Thumbnails (4 cols) */}
        <div className="lg:col-span-4 space-y-3 lg:sticky lg:top-36">
          <div
            onClick={() => setZoomOpen(true)}
            role="button"
            tabIndex={0}
            aria-label="Open full-screen product image preview"
            className="cursor-zoom-in relative"
          >
            <Card className="aspect-square overflow-hidden border border-slate-200/80 group">
              <ProductVisual
                imageUrl={activeImageUrl}
                productName={product.name}
                brandName={product.brand_name}
                categoryName={product.category_name}
              />
            </Card>
            <span className="absolute bottom-3 right-3 px-2.5 py-1.5 rounded-xl bg-white/95 border border-slate-200 text-xs font-semibold text-brand-navy shadow-sm flex items-center gap-1">
              <ZoomIn className="w-3.5 h-3.5 text-brand-primary" /> Zoom
            </span>
          </div>

          {images.length > 1 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {images.map((img: any, idx: number) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setActiveImageIdx(idx)}
                  className={`w-16 h-16 rounded-xl overflow-hidden border-2 shrink-0 ${
                    activeImageIdx === idx ? "border-brand-primary" : "border-slate-200"
                  }`}
                >
                  <ProductVisual
                    imageUrl={img.url}
                    productName={product.name}
                    showLabel={false}
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* MIDDLE: Details, Variants, Specifications (5 cols) */}
        <div className="lg:col-span-5 space-y-5">
          <div>
            <div className="text-xs font-bold text-brand-primary uppercase tracking-wider mb-1">
              {product.brand_name || product.category_name} • SKU: {activeVariant?.sku || product.sku}
            </div>
            <h1 className="text-2xl sm:text-[28px] font-extrabold text-brand-navy leading-tight">
              {product.name}
            </h1>
            <div className="flex flex-wrap items-center gap-3 mt-3">
              {product.rating_count > 0 && (
                <Badge tone="green">
                  {product.rating_avg.toFixed(1)} <Star className="w-3 h-3 ml-1 inline fill-current" /> ({product.rating_count} verified reviews)
                </Badge>
              )}
              <Badge tone={product.in_stock ? "green" : "blue"}>
                {product.product_type === "service"
                  ? "Store Service"
                  : product.product_type === "customizable"
                  ? "Made to Order"
                  : product.in_stock
                  ? `In Stock (${activeVariant?.available_stock ?? product.available_stock} units)`
                  : "Available for Store & Delivery"}
              </Badge>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-blue-50/50 border border-blue-100 space-y-1">
            {Number(price) > 0 ? (
              <>
                <div className="flex items-baseline gap-3 flex-wrap">
                  <span className="text-3xl font-extrabold text-brand-navy">
                    ₹{Number(price).toLocaleString("en-IN")}
                  </span>
                  {mrp > price && (
                    <span className="text-base text-slate-400 line-through font-medium">
                      MRP ₹{Number(mrp).toLocaleString("en-IN")}
                    </span>
                  )}
                  {product.discount_percentage > 0 && (
                    <span className="px-2.5 py-0.5 rounded-full bg-gradient-to-r from-orange-500 to-amber-400 text-white text-xs font-bold">
                      Save {product.discount_percentage}%
                    </span>
                  )}
                </div>
                <p className="text-xs text-brand-muted">
                  Inclusive of applicable GST ({product.gst_rate}%)
                  {product.wholesale_price ? ` • Wholesale available from ₹${product.wholesale_price}` : ""}
                </p>
              </>
            ) : (
              <div className="text-lg font-bold text-brand-primary">
                Price on Request — Confirm in Store
              </div>
            )}
          </div>

          {product.variants?.length > 1 && (
            <div>
              <div className="text-sm font-bold text-brand-navy mb-2">Available Variants</div>
              <div className="flex flex-wrap gap-2">
                {product.variants.map((v: any) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setSelectedVariantId(v.id)}
                    className={`px-3.5 py-2 rounded-xl border text-sm font-semibold transition-colors ${
                      activeVariant?.id === v.id
                        ? "border-brand-primary bg-blue-50 text-brand-primary"
                        : "border-slate-200 bg-white text-brand-text hover:bg-slate-50"
                    }`}
                  >
                    {v.title} — ₹{v.selling_price}
                  </button>
                ))}
              </div>
            </div>
          )}

          <Card className="p-5 space-y-4 border border-slate-200/80">
            <div>
              <h2 className="font-bold text-base text-brand-navy mb-1.5">About This Product</h2>
              <p className="text-[15px] text-brand-muted leading-relaxed">
                {(product.description || product.short_description || "")
                  .replace(/\s*extracted from client PDF catalogue\s*\(Page\s*\d+\)\.?/gi, ".")
                  .replace(/\.\./g, ".")
                  .trim()}
              </p>
            </div>

            {product.specifications && Object.keys(product.specifications).length > 0 && (
              <div className="border-t border-slate-100 pt-4">
                <h3 className="text-sm font-bold text-brand-navy mb-2.5">Product Specifications</h3>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs">
                  {product.model_number && (
                    <div className="flex justify-between border-b border-slate-100 pb-1.5">
                      <dt className="text-brand-muted">Model Number</dt>
                      <dd className="font-bold text-brand-navy">{product.model_number}</dd>
                    </div>
                  )}
                  {product.pack_size && (
                    <div className="flex justify-between border-b border-slate-100 pb-1.5">
                      <dt className="text-brand-muted">Pack Size</dt>
                      <dd className="font-bold text-brand-navy">{product.pack_size}</dd>
                    </div>
                  )}
                  {Object.entries(product.specifications)
                    .filter(
                      ([k, v]) =>
                        !["pdf_product_id", "source_file", "pdf_page", "price_status", "source_name", "source_url"].includes(k) &&
                        v !== null &&
                        v !== undefined &&
                        String(v).trim() !== ""
                    )
                    .map(([k, v]) => (
                    <div key={k} className="flex justify-between border-b border-slate-100 pb-1.5">
                      <dt className="text-brand-muted">
                        {k
                          .replace(/_/g, " ")
                          .replace(/\b\w/g, (c) => c.toUpperCase())}
                      </dt>
                      <dd className="font-bold text-brand-navy">{String(v)}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}

          </Card>
        </div>

        {/* RIGHT: Visually Separated Purchase Panel (3 cols) */}
        <div className="lg:col-span-3 lg:sticky lg:top-36">
          <Card className="p-5 space-y-4 border-2 border-slate-200/80 shadow-elevated">
            <div className="text-2xl font-extrabold text-brand-navy">
              {Number(price) > 0 ? `₹${Number(price).toLocaleString("en-IN")}` : "Price on Request"}
            </div>

            <div className="space-y-2 text-xs text-brand-muted">
              <div className="flex items-center gap-2 text-brand-navy font-medium">
                <Truck className="w-4 h-4 text-brand-primary" /> Local &amp; Regional Delivery
              </div>
              <div className="flex items-center gap-2 text-brand-navy font-medium">
                <Store className="w-4 h-4 text-teal-600" /> Free Physical Store Pickup
              </div>
              <div className="flex items-center gap-2 text-brand-navy font-medium">
                <Lock className="w-4 h-4 text-emerald-600" /> Secure UPI / Card / COD
              </div>
            </div>

            {/* PIN Code Checker */}
            <div className="border-t border-slate-100 pt-3 space-y-2">
              <label className="text-xs font-bold text-brand-navy flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-brand-primary" /> Check Delivery PIN
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={pinCode}
                  onChange={(e) => setPinCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      checkPin();
                    }
                  }}
                  placeholder="Enter 6-digit PIN (e.g. 560001)"
                  aria-label="Enter 6-digit delivery PIN code"
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
                <Button size="sm" variant="outline" onClick={checkPin}>Check</Button>
              </div>
              {pinError && (
                <p role="alert" className="text-[11px] font-semibold text-brand-error">
                  {pinError}
                </p>
              )}
              {pinResult && (
                <div
                  className={`p-3 rounded-xl border text-[11px] space-y-1.5 ${
                    pinResult.serviceable
                      ? "bg-emerald-50/70 border-emerald-200 text-emerald-900"
                      : "bg-red-50/70 border-red-200 text-red-800"
                  }`}
                >
                  <div className="flex items-start gap-1.5 font-bold">
                    <CheckCircle2
                      className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                        pinResult.serviceable ? "text-emerald-600" : "text-red-600"
                      }`}
                    />
                    <span>
                      {pinResult.serviceable
                        ? "✓ Great! Delivery is available at your Bengaluru location."
                        : pinResult.message}
                    </span>
                  </div>
                  {pinResult.serviceable && (
                    <>
                      {Array.isArray(pinResult.matches) && pinResult.matches.length > 1 ? (
                        <div className="space-y-1">
                          <label className="block text-[10px] font-semibold text-emerald-800">
                            Multiple localities mapped to PIN {pinResult.pin_code} — select yours:
                          </label>
                          <select
                            value={selectedPinLocalityId}
                            onChange={(e) => setSelectedPinLocalityId(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-white text-[11px] font-semibold text-brand-navy"
                          >
                            {pinResult.matches.map((m: any) => (
                              <option key={`${m.locality_id}-${m.post_office_name}`} value={String(m.locality_id)}>
                                {m.locality_name} ({m.zone_name}) — {m.post_office_name}
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : (
                        <div className="text-[11px] text-emerald-800">
                          <strong>{pinResult.locality_name || pinResult.area_name}</strong>
                          {pinResult.zone_name ? ` • ${pinResult.zone_name}` : ""}
                          {pinResult.post_office_name ? ` • ${pinResult.post_office_name}` : ""}
                          {pinResult.estimated_days ? ` • Est. ${pinResult.estimated_days}` : ""}
                        </div>
                      )}
                      <div className="text-[11px] text-slate-700 pt-0.5 border-t border-emerald-200/70">
                        {pinResult.order_eligible_for_home_delivery === false
                          ? `Delivery is available in your area for orders of ₹${Number(pinResult.minimum_order_value || 500).toLocaleString("en-IN")} or more. You can also choose Free Store Pickup at Yaranadahalli.`
                          : `FREE Home Delivery on orders ₹${Number(pinResult.minimum_order_value || 500).toLocaleString("en-IN")}+ • Free Store Pickup available.`}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Quantity */}
            <div className="border-t border-slate-100 pt-3 flex items-center justify-between">
              <span className="text-xs font-bold text-brand-navy">Quantity</span>
              <div className="flex items-center border border-slate-200 rounded-xl bg-slate-50">
                <button type="button" onClick={() => setQuantity((q) => Math.max(1, q - 1))} className="px-3 py-1.5 font-bold">-</button>
                <span className="px-3 py-1.5 text-sm font-bold">{quantity}</span>
                <button type="button" onClick={() => setQuantity((q) => q + 1)} className="px-3 py-1.5 font-bold">+</button>
              </div>
            </div>

            <div className="space-y-2.5 pt-1">
              {Number(price) > 0 ? (
                <>
                  <Button
                    size="lg"
                    className="w-full"
                    disabled={addToCart.isPending}
                    onClick={() => addToCart.mutate(false)}
                  >
                    <ShoppingCart className="w-4 h-4" /> Add to Cart
                  </Button>
                  <Button
                    size="lg"
                    variant="secondary"
                    className="w-full"
                    disabled={addToCart.isPending}
                    onClick={() => addToCart.mutate(true)}
                  >
                    <Zap className="w-4 h-4" /> Buy Now
                  </Button>
                </>
              ) : (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-800 text-center">
                  Price unavailable online — please contact store to order.
                </div>
              )}
              <Button
                size="sm"
                variant="outline"
                className={`w-full ${isWishlisted ? "border-pink-300 bg-pink-50 text-pink-700" : ""}`}
                disabled={toggleWishlist.isPending}
                onClick={() => {
                  if (!user) {
                    showToast("Please sign in to save items to your Wishlist", "info");
                    router.push("/auth");
                    return;
                  }
                  toggleWishlist.mutate();
                }}
              >
                <Heart className={`w-4 h-4 text-pink-600 ${isWishlisted ? "fill-current" : ""}`} />
                {isWishlisted ? "Saved in Wishlist (Remove)" : "Save to Wishlist"}
              </Button>
              {product.publication_status !== "draft" && (() => {
                const productUrl = typeof window !== "undefined" ? window.location.href : `https://adhya-fancy-and-general-store.vercel.app/products/${product.slug}`;
                const priceLabel = Number(price) > 0 ? `₹${Number(price).toLocaleString("en-IN")}` : "Price on Request";
                const msg = `Hello ADHYA FANCY GENERAL STORE! I would like to enquire about:\nProduct: ${product.name}\nSKU: ${activeVariant?.sku || product.sku}\nPrice: ${priceLabel}\nLink: ${productUrl}`;
                const wa = buildWhatsAppHref(pubSettings, msg);
                if (!wa.enabled || !wa.href) return null;
                return (
                  <a
                    href={wa.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#25D366] hover:bg-[#1EBE5D] text-white text-xs font-extrabold shadow-sm transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" /> Enquire on WhatsApp
                  </a>
                );
              })()}
            </div>

            {product.warranty_info && (
              <div className="pt-2 border-t border-slate-100 flex items-center gap-2 text-xs text-brand-navy font-medium">
                <ShieldCheck className="w-4 h-4 text-brand-success shrink-0" />
                Warranty: {product.warranty_info}
              </div>
            )}
          </Card>
        </div>
      </div>

      {/* VERIFIED CUSTOMER REVIEWS & FAQS */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-6 border-t border-slate-200">
        <div className="lg:col-span-7 space-y-4">
          <h2 className="text-xl sm:text-2xl font-extrabold text-brand-navy">
            Customer Reviews ({product.reviews?.length || 0})
          </h2>
          {product.reviews?.length > 0 ? (
            <div className="space-y-3">
              {product.reviews.map((rev: any) => (
                <Card key={rev.id} className="p-4 space-y-1.5 border border-slate-200/80">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-bold">
                      {rev.rating} <Star className="w-3 h-3 fill-current" />
                    </span>
                    {rev.title && <span className="font-bold text-sm text-brand-navy">{rev.title}</span>}
                  </div>
                  {rev.comment && <p className="text-sm text-slate-600">{rev.comment}</p>}
                </Card>
              ))}
            </div>
          ) : (
            <p className="text-sm text-brand-muted">No verified customer reviews yet for this product.</p>
          )}
        </div>

        <div className="lg:col-span-5">
          <Card className="p-5 space-y-3 border border-slate-200/80">
            <h3 className="text-base font-extrabold text-brand-navy">Write a Customer Review</h3>
            {user ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  submitReview.mutate();
                }}
                className="space-y-3"
              >
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setReviewRating(n)}
                      aria-label={`Rate ${n} stars`}
                      className={`p-1.5 rounded-lg ${n <= reviewRating ? "text-amber-500" : "text-slate-300"}`}
                    >
                      <Star className="w-5 h-5 fill-current" />
                    </button>
                  ))}
                </div>
                <input
                  value={reviewTitle}
                  onChange={(e) => setReviewTitle(e.target.value)}
                  placeholder="Review headline (optional)"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
                <textarea
                  rows={3}
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="Share your honest experience with this product..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
                <Button type="submit" size="sm" disabled={submitReview.isPending}>
                  Submit Review
                </Button>
              </form>
            ) : (
              <div className="text-xs text-slate-600 space-y-2">
                <p>Sign in with your customer account to write a verified review.</p>
                <Link href="/auth"><Button size="sm" variant="outline">Sign In to Review</Button></Link>
              </div>
            )}
          </Card>
        </div>
      </section>

      {/* RELATED PRODUCTS */}
      {related.length > 0 && (
        <section className="space-y-5 pt-6 border-t border-slate-200">
          <h2 className="text-2xl font-extrabold text-brand-navy">Related Products</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {related.map((p: any) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}

      {/* Sticky Mobile Purchase Bar (sits cleanly above 5-tab mobile bottom nav) */}
      {Number(price) > 0 && (product.in_stock || product.available_stock > 0 || product.track_inventory === false) && (
        <div className="lg:hidden fixed bottom-[58px] inset-x-0 z-30 bg-white/98 backdrop-blur border-t border-slate-200 px-3 py-2.5 shadow-[0_-4px_16px_rgba(16,42,86,0.1)]">
          <div className="max-w-[640px] mx-auto flex items-center gap-2">
            <div className="shrink-0 pr-1">
              <div className="text-[10px] font-semibold text-slate-500 leading-none">Price</div>
              <div className="text-base font-extrabold text-brand-navy">
                ₹{Number(price).toLocaleString("en-IN")}
              </div>
            </div>
            <Button
              size="sm"
              disabled={addToCart.isPending}
              onClick={() => addToCart.mutate(false)}
              className="flex-1 min-h-[44px] bg-gradient-to-r from-fuchsia-700 to-purple-700 text-white border-0 text-xs font-bold"
            >
              <ShoppingCart className="w-4 h-4 shrink-0" /> Add to Cart
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={addToCart.isPending}
              onClick={() => addToCart.mutate(true)}
              className="flex-1 min-h-[44px] border-fuchsia-200 text-fuchsia-800 hover:bg-fuchsia-50 text-xs font-bold"
            >
              <Zap className="w-4 h-4 shrink-0" /> Buy Now
            </Button>
          </div>
        </div>
      )}

      {zoomOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Product image zoom preview"
          className="fixed inset-0 z-[100] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setZoomOpen(false)}
        >
          <div
            className="relative max-w-2xl w-full aspect-square bg-white rounded-3xl overflow-hidden shadow-2xl p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setZoomOpen(false)}
              aria-label="Close zoom preview"
              className="absolute top-4 right-4 z-10 w-10 h-10 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center shadow-sm"
            >
              <X className="w-5 h-5 text-brand-navy" />
            </button>
            <ProductVisual
              imageUrl={activeImageUrl}
              productName={product.name}
              brandName={product.brand_name}
              categoryName={product.category_name}
            />
          </div>
        </div>
      )}
    </div>
  );
}
