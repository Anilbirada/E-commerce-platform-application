"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Truck,
  Store,
  ShieldCheck,
  Flame,
  TrendingUp,
  Sparkles,
  Printer,
  Gift,
  Building2,
  MapPin,
  Phone,
  Award,
  Heart,
  Clock,
  Star,
  Trash2,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { useDiscoveryStore } from "@/store/compareStore";
import { ProductCard } from "@/components/ProductCard";
import { TrendingProductsSection } from "@/components/TrendingProductsSection";
import {
  Card,
  DepartmentGridSkeleton,
  ErrorState,
  ProductGridSkeleton,
} from "@/components/ui/DesignSystem";

export interface StorefrontBffData {
  settings?: any;
  categories?: any[];
  featured?: any[];
  deals?: any[];
  trending?: any[];
}

const HERO_SLIDES = [
  {
    tag: "Bridal & Temple Jewellery",
    title: "Antique & Gold-Plated Bridal Sets",
    subtitle: "Authentic MFS designs, Panchaloha harams, and Kemp bangles straight from our store catalogue.",
    cta: "Shop Bridal Collection",
    href: "/categories/bangles-fashion-accessories-6",
    image: "/media/product-images/pdf-catalogue/page_053.webp",
    bg: "from-[#153E75] via-[#2563EB] to-[#06B6D4]",
  },
  {
    tag: "Sparkling Glass & AD Bangles",
    title: "Stone-Studded & AD Bangles",
    subtitle: "Vibrant glass bangle sets, box packs, and American Diamond kadas in sizes 2.4, 2.6, and 2.8.",
    cta: "Explore Bangles",
    href: "/categories/bangles-fashion-accessories-1",
    image: "/media/product-images/pdf-catalogue/page_049.webp",
    bg: "from-[#7C3AED] via-[#6D28D9] to-[#EC4899]",
  },
  {
    tag: "Pooja & Festival Essentials",
    title: "Decorated Ammavari Face Masks",
    subtitle: "Traditional gold & silver Varalakshmi mukhotas and devotional festival kits.",
    cta: "Shop Pooja Items",
    href: "/categories/pooja-devotional-items-4",
    image: "/media/product-images/pdf-catalogue/page_194.webp",
    bg: "from-[#D97706] via-[#F59E0B] to-[#EA580C]",
  },
  {
    tag: "Printing & Custom Gifts",
    title: "Document Printing & Photo Gifts",
    subtitle: "Fast B&W/colour Xerox, lamination, spiral binding, and personalized mugs & frames.",
    cta: "Explore Printing",
    href: "/printing",
    image: "/media/product-images/pdf-catalogue/page_080.webp",
    bg: "from-[#0F766E] via-[#059669] to-[#14B8A6]",
  },
];

const DEPT_THUMBNAILS: Record<string, string> = {
  "bangles-fashion-accessories": "/media/product-images/pdf-catalogue/page_050.webp",
  "pooja-devotional-items": "/media/product-images/pdf-catalogue/page_199.webp",
  "stationery-writing-materials": "/media/product-images/pdf-catalogue/page_057.webp",
  "paper-books-office-supplies": "/media/product-images/pdf-catalogue/page_080.webp",
  "bangles-fashion-accessories-1": "/media/product-images/pdf-catalogue/page_001.webp",
  "bangles-fashion-accessories-3": "/media/product-images/pdf-catalogue/page_050.webp",
  "bangles-fashion-accessories-4": "/media/product-images/pdf-catalogue/page_056.webp",
  "bangles-fashion-accessories-6": "/media/product-images/pdf-catalogue/page_100.webp",
  "beauty-personal-care": "/images/studio/beauty.svg",
  "printing-xerox-document-services": "/images/studio/printing.svg",
  "customized-gifts-photo-printing": "/images/studio/custom.svg",
  "mobile-accessories-electronics": "/images/studio/mobile.svg",
};

export function HomePageClient({ initialBff }: { initialBff?: StorefrontBffData | null }) {
  const [slideIdx, setSlideIdx] = useState(0);
  const queryClient = useQueryClient();
  const seededRef = useRef(false);
  const { user, accessToken } = useAuthStore();
  const { guestRecentlyViewed, clearGuestRecentlyViewed } = useDiscoveryStore();

  // Synchronously seed shared Navbar/Footer queries from SSR/ISR BFF payload on first render
  // to prevent duplicate startup /settings and /categories requests.
  if (initialBff && !seededRef.current) {
    seededRef.current = true;
    if (initialBff.settings && !queryClient.getQueryData(["public-settings"])) {
      queryClient.setQueryData(["public-settings"], initialBff.settings);
    }
    if (initialBff.categories && !queryClient.getQueryData(["categories"])) {
      queryClient.setQueryData(["categories"], { categories: initialBff.categories });
    }
  }

  const { data: bff, isLoading, error, refetch } = useQuery<StorefrontBffData>({
    queryKey: ["storefront-bff"],
    queryFn: () => apiFetch("/bff/storefront"),
    initialData: initialBff ?? undefined,
    initialDataUpdatedAt: initialBff ? Date.now() : undefined,
    staleTime: 120_000,
  });

  const { data: layoutData } = useQuery({
    queryKey: ["homepage-layout"],
    queryFn: () => apiFetch("/homepage/layout"),
    staleTime: 60_000,
  });

  const { data: recData } = useQuery({
    queryKey: ["customer-recommendations", Boolean(user)],
    queryFn: () => apiFetch("/customers/recommendations?limit=10"),
    staleTime: 60_000,
  });

  const { data: rvData, refetch: refetchRv } = useQuery({
    queryKey: ["recently-viewed", Boolean(user && accessToken)],
    queryFn: () => apiFetch("/customers/recently-viewed?limit=10"),
    enabled: Boolean(user && accessToken),
    staleTime: 60_000,
  });

  const activeBanners = (layoutData?.banners?.length ? layoutData.banners : HERO_SLIDES);
  const sectionMap = new Map<string, any>(
    (layoutData?.sections || []).map((s: any) => [s.section_key, s])
  );
  const isSectionVisible = (key: string) => sectionMap.get(key)?.is_visible !== false;

  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      setSlideIdx((prev) => (prev + 1) % activeBanners.length);
    }, 6000);
    return () => clearInterval(timer);
  }, [activeBanners.length]);

  // Seed shared Navbar/Footer queries from the single BFF payload to eliminate duplicate API round-trips
  useEffect(() => {
    if (!bff) return;
    if (bff.settings && !queryClient.getQueryData(["public-settings"])) {
      queryClient.setQueryData(["public-settings"], bff.settings);
    }
    if (bff.categories && !queryClient.getQueryData(["categories"])) {
      queryClient.setQueryData(["categories"], { categories: bff.categories });
    }
  }, [bff, queryClient]);

  const categories = (bff?.categories || []).filter(
    (c: any) =>
      c.product_count > 0 ||
      [
        "printing-xerox-document-services",
        "customized-gifts-photo-printing",
        "beauty-personal-care",
        "mobile-accessories-electronics",
      ].includes(c.slug)
  );
  const featured = bff?.featured || [];
  const deals = layoutData?.deals_of_day?.length ? layoutData.deals_of_day : (bff?.deals || []);
  const bestSellers = layoutData?.best_sellers || [];
  const newArrivals = layoutData?.new_arrivals || [];
  const customerFavourites = layoutData?.customer_favourites || [];
  const recommended = recData?.items || [];
  const recentlyViewed = user && accessToken ? (rvData?.items || []) : guestRecentlyViewed;
  const approvedReviews = layoutData?.approved_reviews || [];

  const liveProductCount =
    layoutData?.catalogue_stats?.total_published ||
    (bff?.categories || []).reduce((sum: number, c: any) => sum + Number(c.product_count || 0), 0);
  const slide = activeBanners[slideIdx % activeBanners.length] || HERO_SLIDES[0];
  const showSkeletons = isLoading && !bff;

  return (
    <div className="bg-[#F7F9FC] min-h-screen pb-24 md:pb-16 space-y-10">
      {/* HERO CAROUSEL WITH REAL PRODUCT PHOTOGRAPHY */}
      <section className="max-w-[1440px] mx-auto px-4 pt-5">
        <div className={`relative rounded-3xl overflow-hidden bg-gradient-to-r ${slide.bg} text-white shadow-elevated`}>
          <div className="grid grid-cols-1 lg:grid-cols-12 items-center gap-6 p-6 sm:p-10 lg:p-12">
            <div className="lg:col-span-7 space-y-4">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 backdrop-blur text-xs font-bold uppercase tracking-wider">
                <Sparkles className="w-3.5 h-3.5 text-amber-300" /> {slide.tag}
              </span>
              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold leading-tight tracking-tight">
                {slide.title}
              </h1>
              <p className="text-sm sm:text-base text-white/90 max-w-xl leading-relaxed">
                {slide.subtitle}
              </p>
              <div className="pt-2 flex flex-wrap items-center gap-3">
                <Link
                  href={slide.href}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-white text-[#153E75] font-extrabold text-sm shadow-lg hover:bg-blue-50 transition"
                >
                  {slide.cta} <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  href="/products"
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/15 hover:bg-white/25 text-white font-bold text-sm transition"
                >
                  {liveProductCount > 0 ? `Browse All ${liveProductCount} Products` : "Browse All Products"}
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5 flex justify-center">
              <div className="relative w-64 h-64 sm:w-80 sm:h-80 rounded-3xl bg-white p-3 shadow-2xl overflow-hidden">
                <Image
                  src={slide.image}
                  alt={slide.title}
                  fill
                  sizes="(max-width: 640px) 256px, 320px"
                  priority={slideIdx === 0}
                  quality={80}
                  className="object-contain p-3 rounded-2xl"
                />
              </div>
            </div>
          </div>

          <button
            type="button"
            aria-label="Previous slide"
            onClick={() => setSlideIdx((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length)}
            className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/25 hover:bg-black/45 items-center justify-center text-white transition"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            aria-label="Next slide"
            onClick={() => setSlideIdx((prev) => (prev + 1) % HERO_SLIDES.length)}
            className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/25 hover:bg-black/45 items-center justify-center text-white transition"
          >
            <ChevronRight className="w-5 h-5" />
          </button>

          <div className="flex items-center justify-center gap-3 pb-4">
            <button
              type="button"
              aria-label="Previous slide mobile"
              onClick={() => setSlideIdx((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length)}
              className="sm:hidden w-7 h-7 rounded-full bg-black/25 flex items-center justify-center text-white"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            {HERO_SLIDES.map((s, idx) => (
              <button
                key={s.title}
                type="button"
                aria-label={`Go to slide ${idx + 1}`}
                onClick={() => setSlideIdx(idx)}
                className={`h-2 rounded-full transition-all ${idx === slideIdx ? "w-8 bg-white" : "w-2 bg-white/40"}`}
              />
            ))}
            <button
              type="button"
              aria-label="Next slide mobile"
              onClick={() => setSlideIdx((prev) => (prev + 1) % HERO_SLIDES.length)}
              className="sm:hidden w-7 h-7 rounded-full bg-black/25 flex items-center justify-center text-white"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </section>

      {/* TRUST STRIP */}
      <section className="max-w-[1440px] mx-auto px-4 grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-4 sm:p-5 flex items-center gap-4 bg-white border border-slate-200/80">
          <div className="w-11 h-11 rounded-2xl bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center shrink-0">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <div className="font-bold text-sm sm:text-base text-[#153E75]">Fast Local &amp; Regional Delivery</div>
            <div className="text-xs sm:text-sm text-slate-500">Check serviceability instantly by PIN code</div>
          </div>
        </Card>
        <Card className="p-4 sm:p-5 flex items-center gap-4 bg-white border border-slate-200/80">
          <div className="w-11 h-11 rounded-2xl bg-cyan-50 text-[#06B6D4] flex items-center justify-center shrink-0">
            <Store className="w-5 h-5" />
          </div>
          <div>
            <div className="font-bold text-sm sm:text-base text-[#153E75]">Physical Store Pickup</div>
            <div className="text-xs sm:text-sm text-slate-500">Order online &amp; collect at Yaranadahalli</div>
          </div>
        </Card>
        <Card className="p-4 sm:p-5 flex items-center gap-4 bg-white border border-slate-200/80">
          <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-[#16A34A] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="font-bold text-sm sm:text-base text-[#153E75]">Verified Secure Payments</div>
            <div className="text-xs sm:text-sm text-slate-500">UPI QR Code &amp; Cash on Delivery / Pay at Store</div>
          </div>
        </Card>
      </section>

      {error && !bff && (
        <section className="max-w-[1440px] mx-auto px-4">
          <ErrorState message={(error as Error).message} onRetry={() => refetch()} />
        </section>
      )}

      {/* SHOP BY DEPARTMENT (REAL PHOTOS) */}
      <section className="max-w-[1440px] mx-auto px-4">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="text-2xl sm:text-[28px] font-extrabold text-[#153E75]">Shop by Department</h2>
            <p className="text-sm text-slate-500">Browse our active store departments &amp; services</p>
          </div>
          <Link href="/products" className="text-sm font-bold text-[#2563EB] hover:underline">
            All Products &rarr;
          </Link>
        </div>
        {showSkeletons ? (
          <DepartmentGridSkeleton count={8} />
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-4 gap-4">
            {categories.slice(0, 8).map((cat: any) => {
              const thumb = cat.image_url || DEPT_THUMBNAILS[cat.slug] || "/media/product-images/pdf-catalogue/page_053.webp";
              return (
                <Link
                  key={cat.id}
                  href={`/categories/${cat.slug}`}
                  className="group bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm hover:shadow-md hover:border-[#2563EB]/50 transition flex items-center gap-3.5"
                >
                  <div className="relative w-16 h-16 rounded-xl bg-[#F7F9FC] border border-slate-100 overflow-hidden shrink-0 p-1">
                    {thumb.endsWith(".svg") ? (
                      <img src={thumb} alt={cat.name} width={64} height={64} className="w-full h-full object-contain" loading="lazy" />
                    ) : (
                      <Image src={thumb} alt={cat.name} width={64} height={64} sizes="64px" quality={75} className="w-full h-full object-contain" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold text-sm text-[#153E75] group-hover:text-[#2563EB] line-clamp-2">{cat.name}</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {cat.product_count > 0
                        ? `${cat.product_count} ${cat.product_count === 1 ? "product" : "products"}`
                        : `${cat.subcategories?.length || 0} subcategories`}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* DYNAMIC TRENDING PRODUCTS (MIN 30 TARGET, LIVE POSTGRESQL) */}
      {isSectionVisible("trending") && <TrendingProductsSection categories={categories} />}

      {/* BEST SELLERS */}
      {isSectionVisible("best_sellers") && bestSellers.length > 0 && (
        <section className="max-w-[1440px] mx-auto px-4">
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-r from-fuchsia-700 to-purple-700 text-white flex items-center justify-center">
                <Award className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-xl sm:text-2xl font-extrabold text-[#153E75]">
                  {sectionMap.get("best_sellers")?.title || "Best Sellers"}
                </h2>
                <p className="text-xs sm:text-sm text-slate-500">
                  {sectionMap.get("best_sellers")?.subtitle || "Most purchased store favourites backed by real orders"}
                </p>
              </div>
            </div>
            <Link href="/trending-products?sort=most_purchased" className="text-xs sm:text-sm font-bold text-fuchsia-700 hover:underline">
              View All &rarr;
            </Link>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4">
            {bestSellers.slice(0, 10).map((p: any) => (
              <ProductCard key={p.id} product={p} compact />
            ))}
          </div>
        </section>
      )}

      {/* DEALS OF THE DAY */}
      {isSectionVisible("deals") && deals.length > 0 && (
        <section className="max-w-[1440px] mx-auto px-4">
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-r from-[#F59E0B] to-[#EA580C] text-white flex items-center justify-center">
                <Flame className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-xl sm:text-2xl font-extrabold text-[#153E75]">
                  {sectionMap.get("deals")?.title || "Deals of the Day"}
                </h2>
                <p className="text-xs sm:text-sm text-slate-500">
                  {sectionMap.get("deals")?.subtitle || "Verified-price specials & genuine savings"}
                </p>
              </div>
            </div>
            <Link href="/products" className="text-xs sm:text-sm font-bold text-[#2563EB] hover:underline">
              View All &rarr;
            </Link>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4">
            {deals.slice(0, 10).map((p: any) => (
              <ProductCard key={p.id} product={p} compact />
            ))}
          </div>
        </section>
      )}

      {/* NEW ARRIVALS */}
      {isSectionVisible("new_arrivals") && newArrivals.length > 0 && (
        <section className="max-w-[1440px] mx-auto px-4">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-[#153E75]">
                {sectionMap.get("new_arrivals")?.title || "New Arrivals"}
              </h2>
              <p className="text-xs sm:text-sm text-slate-500">
                {sectionMap.get("new_arrivals")?.subtitle || "Freshly added items across jewellery, stationery, beauty & pooja"}
              </p>
            </div>
            <Link href="/trending-products?sort=newest" className="text-xs sm:text-sm font-bold text-fuchsia-700 hover:underline">
              View All &rarr;
            </Link>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4">
            {newArrivals.slice(0, 10).map((p: any) => (
              <ProductCard key={p.id} product={p} compact />
            ))}
          </div>
        </section>
      )}

      {/* CUSTOMER FAVOURITES */}
      {isSectionVisible("favourites") && customerFavourites.length > 0 && (
        <section className="max-w-[1440px] mx-auto px-4">
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-pink-50 text-pink-600 flex items-center justify-center">
                <Heart className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-xl sm:text-2xl font-extrabold text-[#153E75]">
                  {sectionMap.get("favourites")?.title || "Customer Favourites"}
                </h2>
                <p className="text-xs sm:text-sm text-slate-500">
                  {sectionMap.get("favourites")?.subtitle || "Most wishlisted & top-rated picks"}
                </p>
              </div>
            </div>
            <Link href="/trending-products?sort=favourites" className="text-xs sm:text-sm font-bold text-fuchsia-700 hover:underline">
              View All &rarr;
            </Link>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4">
            {customerFavourites.slice(0, 10).map((p: any) => (
              <ProductCard key={p.id} product={p} compact />
            ))}
          </div>
        </section>
      )}

      {/* RECOMMENDED FOR YOU */}
      {isSectionVisible("recommended") && recommended.length > 0 && (
        <section className="max-w-[1440px] mx-auto px-4">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-[#153E75]">
                {sectionMap.get("recommended")?.title || "Recommended for You"}
              </h2>
              <p className="text-xs sm:text-sm text-slate-500">
                {recData?.personalized
                  ? "Personalized from your recent browsing & wishlist interests"
                  : "Popular ready-to-buy picks from ADHYA FANCY GENERAL STORE"}
              </p>
            </div>
            <Link href="/products" className="text-xs sm:text-sm font-bold text-[#2563EB] hover:underline">
              Browse All {liveProductCount > 0 ? liveProductCount : ""} Products &rarr;
            </Link>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4">
            {recommended.slice(0, 10).map((p: any) => (
              <ProductCard key={p.id} product={p} compact />
            ))}
          </div>
        </section>
      )}

      {/* RECENTLY VIEWED (WITH PRIVACY CLEAR HISTORY) */}
      {isSectionVisible("recently_viewed") && recentlyViewed.length > 0 && (
        <section className="max-w-[1440px] mx-auto px-4">
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-xl sm:text-2xl font-extrabold text-[#153E75]">Recently Viewed</h2>
                <p className="text-xs sm:text-sm text-slate-500">Pick up right where you left off</p>
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                if (user && accessToken) {
                  await apiFetch("/customers/recently-viewed", { method: "DELETE" }).catch(() => {});
                  refetchRv();
                } else {
                  clearGuestRecentlyViewed();
                }
              }}
              className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-red-600"
            >
              <Trash2 className="w-3.5 h-3.5" /> Clear History
            </button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4">
            {recentlyViewed.slice(0, 10).map((p: any) => (
              <ProductCard key={p.id} product={p} compact />
            ))}
          </div>
        </section>
      )}

      {/* VERIFIED CUSTOMER REVIEWS */}
      {isSectionVisible("reviews") && approvedReviews.length > 0 && (
        <section className="max-w-[1440px] mx-auto px-4">
          <div className="mb-5">
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#153E75]">Verified Customer Reviews</h2>
            <p className="text-xs sm:text-sm text-slate-500">Real feedback from ADHYA FANCY GENERAL STORE shoppers</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {approvedReviews.map((rev: any) => (
              <Card key={rev.id} className="p-5 space-y-2 border border-slate-200/80">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1 text-amber-500">
                    {Array.from({ length: rev.rating || 5 }).map((_, i) => (
                      <Star key={i} className="w-3.5 h-3.5 fill-current" />
                    ))}
                  </div>
                  <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                    Verified
                  </span>
                </div>
                {rev.title && <div className="font-bold text-sm text-[#153E75]">{rev.title}</div>}
                {rev.comment && <p className="text-xs text-slate-600 leading-relaxed line-clamp-3">{rev.comment}</p>}
                <Link href={`/products/${rev.product_slug}`} className="text-xs font-bold text-fuchsia-700 hover:underline block pt-1">
                  {rev.product_name} &rarr;
                </Link>
              </Card>
            ))}
          </div>
        </section>
      )}

      {/* SERVICES, WHOLESALE & STORE CONTACT */}
      <section className="max-w-[1440px] mx-auto px-4 grid grid-cols-1 md:grid-cols-3 gap-5">
        <Link href="/printing" className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-sm hover:shadow-md transition flex flex-col justify-between">
          <div>
            <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center mb-3">
              <Printer className="w-5 h-5" />
            </div>
            <h3 className="text-lg font-extrabold text-[#153E75]">Printing &amp; Xerox Services</h3>
            <p className="text-sm text-slate-500 mt-1">B&amp;W, Colour A4/A3, Lamination, Spiral Binding &amp; Passport Photos.</p>
          </div>
          <span className="mt-4 text-sm font-bold text-[#2563EB] inline-flex items-center gap-1">Order Printing <ArrowRight className="w-4 h-4" /></span>
        </Link>

        <Link href="/customization" className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-sm hover:shadow-md transition flex flex-col justify-between">
          <div>
            <div className="w-10 h-10 rounded-xl bg-purple-50 text-[#7C3AED] flex items-center justify-center mb-3">
              <Gift className="w-5 h-5" />
            </div>
            <h3 className="text-lg font-extrabold text-[#153E75]">Customized Gift Studio</h3>
            <p className="text-sm text-slate-500 mt-1">Personalized photo mugs, mobile cases, frames, and return gift hampers.</p>
          </div>
          <span className="mt-4 text-sm font-bold text-[#7C3AED] inline-flex items-center gap-1">Design a Gift <ArrowRight className="w-4 h-4" /></span>
        </Link>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-[#F59E0B] flex items-center justify-center mb-3">
              <Building2 className="w-5 h-5" />
            </div>
            <h3 className="text-lg font-extrabold text-[#153E75]">Visit or Contact Our Store</h3>
            <p className="text-xs text-slate-600 mt-2 flex items-start gap-1.5">
              <MapPin className="w-4 h-4 shrink-0 text-[#2563EB]" />
              #108, Pillappa Building, Near Saphalamma Kattemaraya Temple, Yaranadahalli, Karnataka – 560105
            </p>
            <p className="text-xs text-slate-600 mt-1.5 flex items-center gap-1.5">
              <Phone className="w-4 h-4 shrink-0 text-[#16A34A]" />
              7676997703 / 6361076303
            </p>
          </div>
          <Link href="/wholesale" className="mt-4 text-sm font-bold text-[#153E75] hover:text-[#2563EB] inline-flex items-center gap-1">
            Wholesale &amp; Bulk Enquiries <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </section>
    </div>
  );
}
