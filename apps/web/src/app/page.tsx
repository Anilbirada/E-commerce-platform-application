"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Truck,
  Store,
  ShieldCheck,
  Sparkles,
  Flame,
  TrendingUp,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { ProductCard } from "@/components/ProductCard";
import { ProductVisual } from "@/components/ui/ProductVisual";
import { Card, LoadingState, ErrorState } from "@/components/ui/DesignSystem";

const HERO_CAMPAIGNS = [
  { tag: "Everyday favourites", title: "All your daily needs in one place!", subtitle: "Discover something for everyone", cta: "Shop daily needs", href: "/categories/daily-home-hygiene", category: "hygiene", gradient: "from-orange-600 to-amber-500" },
  { tag: "Add a little sparkle", title: "Fashion & accessories", subtitle: "Bangles, jewellery and more", cta: "Explore fashion", href: "/categories/bangles-fashion-accessories", category: "bangles", gradient: "from-rose-700 to-pink-500" },
  { tag: "Make learning fun", title: "Stationery for bright ideas", subtitle: "Pens, paper and school essentials", cta: "Shop stationery", href: "/categories/stationery-writing-materials", category: "stationery", gradient: "from-fuchsia-700 to-purple-600" },
  { tag: "Made with love", title: "Gifts made personal", subtitle: "Make every occasion special", cta: "Explore gift studio", href: "/customization", category: "custom", gradient: "from-blue-800 to-cyan-600" },
  { tag: "Ready when you are", title: "Printing & Xerox", subtitle: "Your documents, simply sorted", cta: "Start printing", href: "/printing", category: "printing", gradient: "from-emerald-700 to-teal-500" },
];

const SPECIAL_COLLECTIONS = [
  { title: "Back to School", desc: "Notebooks, pens, geometry & art kits", slug: "stationery-writing-materials", grad: "from-blue-600 to-cyan-500" },
  { title: "Mobile Accessories", desc: "TWS earbuds, power banks & cables", slug: "mobile-accessories-electronics", grad: "from-indigo-700 to-blue-500" },
  { title: "Fashion & Jewellery", desc: "Bangles, jhumkas & hair accessories", slug: "bangles-fashion-accessories", grad: "from-pink-600 to-purple-600" },
  { title: "Beauty Essentials", desc: "Lakmé, Maybelline kajal & lipsticks", slug: "beauty-personal-care", grad: "from-fuchsia-600 to-rose-500" },
  { title: "Home & Kitchen", desc: "Milton flasks, LED bulbs & hygiene", slug: "household-utility-products", grad: "from-teal-600 to-emerald-500" },
  { title: "Festival Shopping", desc: "Diyas, fairy lights, rangoli & pooja", slug: "festival-traditional-products", grad: "from-orange-500 to-amber-400" },
];

export default function HomePage() {
  const { data: bff, isLoading, error, refetch } = useQuery({
    queryKey: ["storefront-bff"],
    queryFn: () => apiFetch("/bff/storefront"),
  });

  const { data: trendingData } = useQuery({
    queryKey: ["trending-products"],
    queryFn: () => apiFetch("/products?trending=true&page_size=8"),
  });

  if (isLoading) return <LoadingState label="Loading storefront..." />;
  if (error) return <div className="max-w-7xl mx-auto p-6"><ErrorState message={(error as Error).message} onRetry={() => refetch()} /></div>;

  const categories = bff?.categories || [];
  const featured = bff?.featured || [];
  const deals = bff?.deals || [];
  const trending = trendingData?.items || [];

  return (
    <div className="space-y-10 pb-16">
      <section aria-label="Explore the store" className="max-w-[1440px] mx-auto px-4 pt-5">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-brand-primary">
              <Sparkles className="h-4 w-4" /> Welcome to Adhya
            </p>
            <h1 className="mt-1 text-2xl font-extrabold text-brand-navy sm:text-3xl">A little joy in every aisle</h1>
          </div>
          <Link href="/products" className="text-sm font-bold text-brand-primary hover:underline">Shop everything &rarr;</Link>
        </div>
        <div className="flex gap-3 overflow-x-auto pb-2 snap-x snap-mandatory lg:grid lg:grid-cols-5 lg:overflow-visible">
          {HERO_CAMPAIGNS.map((campaign) => (
            <Link
              key={campaign.href}
              href={campaign.href}
              className={`group flex min-h-[330px] w-[75vw] max-w-[270px] shrink-0 snap-start flex-col overflow-hidden rounded-2xl bg-gradient-to-br ${campaign.gradient} p-4 text-white shadow-card transition-transform hover:-translate-y-1 sm:w-[240px] lg:w-auto lg:max-w-none`}
            >
              <p className="text-xs font-bold uppercase tracking-wide text-white/90">{campaign.tag}</p>
              <h2 className="mt-2 text-2xl font-extrabold leading-tight">{campaign.title}</h2>
              <p className="mt-1 text-sm text-white/90">{campaign.subtitle}</p>
              <div className="mt-4 h-36 overflow-hidden rounded-xl bg-white">
                <ProductVisual productName={campaign.title} categoryName={campaign.category} />
              </div>
              <span className="mt-auto inline-flex items-center gap-1 pt-3 text-sm font-bold">
                {campaign.cta} <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* TRUST STRIP */}
      <section className="max-w-[1440px] mx-auto px-4 grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-5 flex items-center gap-4 border border-slate-200/70">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 text-brand-primary flex items-center justify-center shrink-0">
            <Truck className="w-6 h-6" />
          </div>
          <div>
            <div className="font-bold text-base text-brand-navy">Fast Local &amp; Regional Delivery</div>
            <div className="text-sm text-brand-muted">Check serviceability instantly by PIN code</div>
          </div>
        </Card>
        <Card className="p-5 flex items-center gap-4 border border-slate-200/70">
          <div className="w-12 h-12 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center shrink-0">
            <Store className="w-6 h-6" />
          </div>
          <div>
            <div className="font-bold text-base text-brand-navy">Physical Store Pickup</div>
            <div className="text-sm text-brand-muted">Order online &amp; collect with your pickup code</div>
          </div>
        </Card>
        <Card className="p-5 flex items-center gap-4 border border-slate-200/70">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <div className="font-bold text-base text-brand-navy">Verified Secure Payments</div>
            <div className="text-sm text-brand-muted">UPI, Cards, NetBanking &amp; Cash on Delivery</div>
          </div>
        </Card>
      </section>

      {/* TODAY'S DEALS */}
      {deals.length > 0 && (
        <section className="max-w-[1440px] mx-auto px-4">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-r from-orange-500 to-amber-400 text-white flex items-center justify-center">
                <Flame className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-[28px] font-extrabold text-brand-navy leading-tight">Today&apos;s Deals</h2>
                <p className="text-sm text-brand-muted">Top value offers across electronics, groceries &amp; daily needs</p>
              </div>
            </div>
            <Link href="/products" className="text-sm font-bold text-brand-primary hover:underline">
              View All Deals →
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {deals.map((p: any) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}

      {/* SPECIAL COLLECTIONS */}
      <section className="max-w-[1440px] mx-auto px-4">
        <h2 className="text-[28px] font-extrabold text-brand-navy mb-6">Curated Collections</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {SPECIAL_COLLECTIONS.map((col) => (
            <Link
              key={col.slug}
              href={`/categories/${col.slug}`}
              className={`group rounded-3xl p-6 bg-gradient-to-r ${col.grad} text-white shadow-card hover:shadow-elevated hover:-translate-y-0.5 transition-all flex items-center justify-between`}
            >
              <div>
                <h3 className="text-xl font-extrabold">{col.title}</h3>
                <p className="text-sm text-white/90 mt-1">{col.desc}</p>
              </div>
              <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center group-hover:translate-x-1 transition-transform shrink-0">
                <ArrowRight className="w-5 h-5" />
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* ALL 16 FEATURED CATEGORIES */}
      <section className="max-w-[1440px] mx-auto px-4">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-[28px] font-extrabold text-brand-navy">Explore All 16 Categories</h2>
            <p className="text-sm text-brand-muted">Every retail department &amp; store service in one place</p>
          </div>
          <Link href="/products" className="text-sm font-bold text-brand-primary hover:underline">
            Browse All →
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-5">
          {categories.map((cat: any) => (
            <Link
              key={cat.id}
              href={`/categories/${cat.slug}`}
              className="group bg-white rounded-3xl overflow-hidden border border-slate-200/80 shadow-card hover:shadow-elevated hover:border-blue-300 transition-all flex flex-col"
            >
              <div className="h-32 overflow-hidden">
                <ProductVisual
                  productName={cat.name}
                  categoryName={cat.name}
                  showLabel={false}
                />
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between">
                <div>
                  <h3 className="font-bold text-[15px] text-brand-navy group-hover:text-brand-primary line-clamp-2">
                    {cat.name}
                  </h3>
                  <p className="text-xs text-brand-muted mt-1">
                    {cat.subcategories?.length || 0} subcategories
                  </p>
                </div>
                <span className="mt-3 text-xs font-bold text-brand-primary inline-flex items-center gap-1">
                  Explore <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* TRENDING PRODUCTS */}
      {trending.length > 0 && (
        <section className="max-w-[1440px] mx-auto px-4">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-r from-purple-600 to-pink-500 text-white flex items-center justify-center">
                <TrendingUp className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-[28px] font-extrabold text-brand-navy leading-tight">Trending Now</h2>
                <p className="text-sm text-brand-muted">Popular picks across beauty, electronics, stationery &amp; gifts</p>
              </div>
            </div>
            <Link href="/products" className="text-sm font-bold text-brand-primary hover:underline">
              See More →
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {trending.map((p: any) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}

      {/* FEATURED PRODUCTS */}
      <section className="max-w-[1440px] mx-auto px-4">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-[28px] font-extrabold text-brand-navy">Featured Catalogue</h2>
            <p className="text-sm text-brand-muted">Verified real-world Indian retail products</p>
          </div>
          <Link href="/products" className="text-sm font-bold text-brand-primary hover:underline">
            View All 160+ Products →
          </Link>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {featured.map((p: any) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      </section>
    </div>
  );
}
