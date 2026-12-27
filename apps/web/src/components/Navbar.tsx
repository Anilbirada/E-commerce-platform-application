"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  Search,
  ShoppingCart,
  Heart,
  User,
  MapPin,
  Printer,
  Palette,
  Building2,
  ShieldCheck,
  Home,
  LayoutGrid,
  ChevronDown,
  Menu,
  X,
  Package,
  Scale,
  Clock,
  Flame,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { useDiscoveryStore } from "@/store/compareStore";
import { ProductVisual } from "@/components/ui/ProductVisual";
import { AnimatedCategoryBar } from "@/components/AnimatedCategoryBar";

export function Navbar() {
  const router = useRouter();
  const pathname = usePathname() || "/";
  const [search, setSearch] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [megaOpen, setMegaOpen] = useState(false);
  const [megaSearch, setMegaSearch] = useState("");
  const searchRef = useRef<HTMLDivElement>(null);
  const { user, accessToken, guestToken, deliveryPin, setDeliveryPin } = useAuthStore();
  const { compareItems, recentSearches, addRecentSearch, clearRecentSearches } = useDiscoveryStore();

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const { data: settings } = useQuery({
    queryKey: ["public-settings"],
    queryFn: () => apiFetch("/settings"),
    staleTime: 5 * 60_000,
  });

  const { data: cartData } = useQuery({
    queryKey: ["cart"],
    queryFn: () => apiFetch("/cart"),
    enabled: Boolean(user || accessToken || guestToken),
  });

  const { data: catsData } = useQuery({
    queryKey: ["categories"],
    queryFn: () => apiFetch("/categories"),
    staleTime: 5 * 60_000,
  });

  const { data: suggestData } = useQuery({
    queryKey: ["search-suggestions", debouncedQ],
    queryFn: () => apiFetch(`/products?q=${encodeURIComponent(debouncedQ)}&page_size=6`),
    enabled: debouncedQ.length >= 2,
  });

  const cartCount =
    cartData?.items?.reduce((acc: number, i: any) => acc + (i.quantity || 0), 0) || 0;
  const storeName =
    settings?.store_display_name && settings.store_display_name !== "[CLIENT TO CONFIRM]"
      ? settings.store_display_name
      : "Adhya Fancy & General Store";
  const categories = catsData?.categories || [];
  const suggestions = suggestData?.items || [];

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setShowSuggestions(false);
    if (search.trim()) {
      addRecentSearch(search.trim());
      router.push(`/products?q=${encodeURIComponent(search.trim())}`);
    } else {
      router.push("/products");
    }
  };

  return (
    <>
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-sm">
        {/* Top Announcement Bar */}
        <div className="bg-gradient-to-r from-fuchsia-900 via-purple-800 to-blue-800 text-white text-xs sm:text-[13px] py-2 px-3 sm:px-4">
          <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-3">
            <span className="font-medium leading-snug">
              Welcome to <strong className="text-amber-300">{storeName}</strong> — Physical Shop &amp; Online Shopping (INR ₹)
            </span>
            <div className="hidden lg:flex items-center gap-5 shrink-0 font-medium">
              <Link href="/" className="hover:text-amber-300 flex items-center gap-1.5 transition-colors">
                <Home className="w-3.5 h-3.5" /> Home
              </Link>
              <Link href="/printing" className="hover:text-amber-300 flex items-center gap-1.5 transition-colors">
                <Printer className="w-3.5 h-3.5" /> Printing Services
              </Link>
              <Link href="/customization" className="hover:text-amber-300 flex items-center gap-1.5 transition-colors">
                <Palette className="w-3.5 h-3.5" /> Customized Gifts
              </Link>
              <Link href="/wholesale" className="hover:text-amber-300 flex items-center gap-1.5 transition-colors">
                <Building2 className="w-3.5 h-3.5" /> Wholesale
              </Link>
              <Link href="/contact" className="hover:text-amber-300 transition-colors">
                Contact
              </Link>
              {user?.is_staff && accessToken && (
                <Link href="/admin" className="text-amber-300 font-bold flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" /> Admin Portal
                </Link>
              )}
            </div>
          </div>
        </div>

        {/* Main Header */}
        <div className="max-w-[1440px] mx-auto px-3 sm:px-4 py-2.5 sm:py-3 flex flex-wrap md:flex-nowrap items-center justify-between gap-2.5 md:gap-5">
          {/* LEFT: Mobile/Tablet Menu Button + Logo */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden flex items-center justify-center min-w-[44px] min-h-[44px] rounded-xl border border-slate-200 text-brand-navy hover:bg-slate-100 transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>
            <Link href="/" aria-label="Adhya Fancy and General Store home" className="shrink-0 rounded-lg bg-white group">
              <Image
                src="/images/adhya-logo.png"
                alt="Adhya Fancy & General Store"
                width={1152}
                height={768}
                priority
                className="h-12 w-[72px] object-contain transition-transform group-hover:scale-105 sm:h-[72px] sm:w-[108px]"
              />
            </Link>
          </div>

          {/* CENTER: Delivery Location + Large Search Bar */}
          <button
            type="button"
            onClick={() => setPinModalOpen(!pinModalOpen)}
            className="hidden xl:flex items-center gap-2 px-3.5 py-2 rounded-2xl border border-slate-200 bg-slate-50/70 hover:bg-blue-50/60 hover:border-blue-200 text-left shrink-0 transition-colors"
          >
            <MapPin className="w-4 h-4 text-brand-primary shrink-0" />
            <div>
              <div className="text-[11px] text-brand-muted leading-none">Deliver to</div>
              <div className="text-sm font-bold text-brand-navy flex items-center gap-1">
                {deliveryPin ? `PIN ${deliveryPin}` : "Select Location"}
                <ChevronDown className="w-3.5 h-3.5" />
              </div>
            </div>
          </button>

          <div ref={searchRef} className="order-last w-full md:order-none md:w-auto md:flex-1 relative">
            <form onSubmit={handleSearch} className="flex items-center relative">
              <input
                type="search"
                value={search}
                onFocus={() => setShowSuggestions(true)}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setShowSuggestions(true);
                }}
                placeholder="Search products, brands & categories..."
                aria-label="Search products"
                className="w-full h-12 pl-4 pr-14 rounded-2xl border-2 border-slate-200 bg-brand-bg text-[15px] font-medium text-brand-text placeholder:text-slate-400 focus:bg-white focus:border-brand-primary transition-all shadow-sm"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Clear search"
                  className="absolute right-12 p-1.5 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                type="submit"
                aria-label="Submit search"
                className="absolute right-1.5 w-9 h-9 rounded-xl bg-gradient-to-r from-fuchsia-700 to-pink-600 text-white flex items-center justify-center hover:from-fuchsia-800 hover:to-pink-700 shadow-sm"
              >
                <Search className="w-4 h-4" />
              </button>
            </form>

            {/* Recent Searches Dropdown when input is focused & empty */}
            {showSuggestions && debouncedQ.length < 2 && recentSearches.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-2 bg-white rounded-2xl shadow-elevated border border-slate-200 p-3 z-50">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" /> Recent Searches
                  </span>
                  <button
                    type="button"
                    onClick={clearRecentSearches}
                    className="text-[11px] font-semibold text-fuchsia-700 hover:underline"
                  >
                    Clear
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {recentSearches.map((term) => (
                    <button
                      key={term}
                      type="button"
                      onClick={() => {
                        setSearch(term);
                        setShowSuggestions(false);
                        router.push(`/products?q=${encodeURIComponent(term)}`);
                      }}
                      className="px-3 py-1 rounded-full bg-slate-100 hover:bg-fuchsia-50 hover:text-fuchsia-800 text-xs font-semibold text-slate-700 transition"
                    >
                      {term}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Live Search Suggestions Dropdown */}
            {showSuggestions && debouncedQ.length >= 2 && (
              <div className="absolute left-0 right-0 top-full mt-2 bg-white rounded-2xl shadow-elevated border border-slate-200 overflow-hidden z-50">
                {suggestions.length === 0 ? (
                  <div className="p-4 text-sm text-brand-muted">
                    No matching products found for &quot;{debouncedQ}&quot;. Press Enter to browse all.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {suggestions.map((p: any) => (
                      <Link
                        key={p.id}
                        href={`/products/${p.slug}`}
                        onClick={() => setShowSuggestions(false)}
                        className="flex items-center gap-3 p-3 hover:bg-blue-50/60 transition-colors"
                      >
                        <div className="w-12 h-12 rounded-xl overflow-hidden border border-slate-100 shrink-0">
                          <ProductVisual
                            imageUrl={p.images?.[0]?.url}
                            productName={p.name}
                            brandName={p.brand_name}
                            categoryName={p.category_name}
                            showLabel={false}
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-semibold text-brand-navy truncate">{p.name}</div>
                          <div className="text-xs text-brand-muted">
                            {p.brand_name || "Retail"} • {p.category_name}
                          </div>
                        </div>
                        <div className="text-sm font-bold text-brand-primary shrink-0">
                          ₹{Number(p.selling_price).toLocaleString("en-IN")}
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* RIGHT: My Orders, Compare, Account, Wishlist, Cart */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 whitespace-nowrap">
            <button
              type="button"
              onClick={() => setMegaOpen((o) => !o)}
              aria-expanded={megaOpen}
              className="hidden lg:inline-flex items-center gap-1.5 px-3 py-2 rounded-2xl border border-slate-200 bg-slate-50 hover:bg-fuchsia-50 hover:border-fuchsia-200 text-xs font-bold text-brand-navy transition-colors"
            >
              <LayoutGrid className="w-4 h-4 text-fuchsia-700" />
              All Categories
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${megaOpen ? "rotate-180" : ""}`} />
            </button>

            <Link
              href={user ? "/account" : "/auth?next=/account"}
              aria-label="My Orders"
              className="hidden xl:flex items-center gap-1.5 px-2.5 py-2 rounded-2xl hover:bg-slate-100 text-xs font-bold text-brand-navy transition-colors"
            >
              <Package className="w-4 h-4 text-fuchsia-700" />
              Orders
            </Link>

            {compareItems.length > 0 && (
              <Link
                href="/compare"
                aria-label={`Compare ${compareItems.length} products`}
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-2xl bg-fuchsia-50 border border-fuchsia-200 text-fuchsia-800 text-xs font-bold hover:bg-fuchsia-100 transition-colors"
              >
                <Scale className="w-4 h-4" />
                <span className="hidden sm:inline">Compare</span>
                <span className="px-1.5 py-0.5 rounded-full bg-fuchsia-700 text-white text-[10px]">
                  {compareItems.length}
                </span>
              </Link>
            )}

            <Link
              href={user ? "/account" : "/auth"}
              aria-label={user ? "My Account" : "Sign In"}
              className="flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] px-2.5 sm:px-3 py-2 rounded-2xl hover:bg-slate-100 text-sm font-semibold text-brand-navy transition-colors"
            >
              <User className="w-5 h-5 text-brand-primary shrink-0" />
              <span className="hidden md:inline">
                {user ? user.full_name.split(" ")[0] : "Sign In"}
              </span>
            </Link>

            <Link
              href="/wishlist"
              aria-label="Wishlist"
              className="hidden sm:flex items-center justify-center min-w-[44px] min-h-[44px] rounded-2xl hover:bg-pink-50 text-brand-navy hover:text-pink-600 transition-colors"
            >
              <Heart className="w-5 h-5" />
            </Link>

            <Link
              href="/cart"
              aria-label="Shopping Cart"
              className="relative flex items-center justify-center gap-1.5 sm:gap-2 min-h-[44px] px-3 sm:px-4 py-2 rounded-2xl bg-gradient-to-r from-fuchsia-700 to-pink-600 text-white hover:from-fuchsia-800 hover:to-pink-700 font-bold text-sm shadow-sm transition-all shrink-0"
            >
              <ShoppingCart className="w-5 h-5 shrink-0" />
              <span className="hidden sm:inline">Cart</span>
              <span className="px-2 py-0.5 text-xs rounded-full bg-white text-brand-primary font-extrabold leading-none">
                {cartCount}
              </span>
            </Link>
          </div>
        </div>

        {/* Mobile & Tablet Delivery Location Bar */}
        <div className="xl:hidden border-t border-slate-100 bg-fuchsia-50/50 px-3 py-1.5">
          <button
            type="button"
            onClick={() => setPinModalOpen(!pinModalOpen)}
            className="w-full max-w-[1440px] mx-auto flex items-center justify-between gap-2 text-left text-xs font-semibold text-brand-navy min-h-[36px]"
          >
            <span className="flex items-center gap-1.5 min-w-0">
              <MapPin className="w-3.5 h-3.5 text-fuchsia-700 shrink-0" />
              <span className="leading-snug">
                Deliver to <strong>Bengaluru – {deliveryPin || "560105"}</strong>
              </span>
            </span>
            <span className="text-fuchsia-700 font-bold shrink-0">Change</span>
          </button>
        </div>

        {/* PIN Code Quick Drawer */}
        {pinModalOpen && (
          <div className="bg-blue-50/70 border-t border-blue-100 py-3 px-4">
            <div className="max-w-[1440px] mx-auto flex flex-wrap items-center gap-3 text-sm">
              <label htmlFor="header-pin-input" className="font-semibold text-brand-navy">Check Delivery Availability:</label>
              <input
                id="header-pin-input"
                type="text"
                inputMode="numeric"
                autoComplete="postal-code"
                maxLength={6}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="Enter 6-digit PIN"
                className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-base sm:text-sm w-44 min-h-[44px]"
              />
              <button
                type="button"
                onClick={() => {
                  if (pinInput.trim().length === 6) {
                    setDeliveryPin(pinInput.trim());
                  }
                  setPinModalOpen(false);
                }}
                className="px-4 py-2 min-h-[44px] rounded-xl bg-brand-primary text-white text-xs font-bold"
              >
                Apply PIN
              </button>
              <button
                type="button"
                onClick={() => setPinModalOpen(false)}
                className="min-h-[44px] px-2 text-xs font-medium text-brand-muted hover:underline"
              >
                Close
              </button>
            </div>
          </div>
        )}

        {/* Searchable All Categories Mega-Menu */}
        {megaOpen && (
          <div className="hidden lg:block bg-white border-t border-slate-200 shadow-2xl">
            <div className="max-w-[1440px] mx-auto px-6 py-5 space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="text-sm font-extrabold text-[#153E75]">All Store Departments &amp; Subcategories</span>
                  <Link
                    href="/trending-products"
                    onClick={() => setMegaOpen(false)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-fuchsia-50 text-fuchsia-800 text-xs font-bold hover:bg-fuchsia-100"
                  >
                    <Flame className="w-3.5 h-3.5" /> Trending Products
                  </Link>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="search"
                    value={megaSearch}
                    onChange={(e) => setMegaSearch(e.target.value)}
                    placeholder="Filter categories or subcategories..."
                    className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs w-64 focus:border-fuchsia-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setMegaOpen(false)}
                    aria-label="Close categories menu"
                    className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-4 gap-5 max-h-[60vh] overflow-y-auto pr-1">
                {categories
                  .filter((cat: any) => {
                    const q = megaSearch.trim().toLowerCase();
                    if (!q) return true;
                    if (cat.name.toLowerCase().includes(q)) return true;
                    return (cat.subcategories || []).some((s: any) => s.name.toLowerCase().includes(q));
                  })
                  .map((cat: any) => (
                    <div key={cat.id} className="space-y-1.5">
                      <Link
                        href={`/categories/${cat.slug}`}
                        onClick={() => setMegaOpen(false)}
                        className="font-extrabold text-xs uppercase tracking-wide text-fuchsia-800 hover:underline block"
                      >
                        {cat.name} {cat.product_count > 0 ? `(${cat.product_count})` : ""}
                      </Link>
                      <div className="space-y-1 pl-1">
                        {(cat.subcategories || []).slice(0, 6).map((sub: any) => (
                          <Link
                            key={sub.id}
                            href={`/categories/${sub.slug}`}
                            onClick={() => setMegaOpen(false)}
                            className="block text-xs text-slate-600 hover:text-fuchsia-700 truncate"
                          >
                            {sub.name}
                          </Link>
                        ))}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        )}

        {/* Horizontal Category Navigation */}
        <AnimatedCategoryBar categories={categories} />
      </header>

      {/* Mobile & Tablet Navigation Drawer (BUG-027 / MF-04) */}
      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="w-72 max-w-[85vw] bg-white h-full shadow-2xl flex flex-col overflow-y-auto">
            <div className="bg-brand-navy text-white px-4 py-4 flex items-center justify-between">
              <span className="font-extrabold text-sm truncate">{storeName}</span>
              <button type="button" onClick={() => setDrawerOpen(false)} aria-label="Close navigation menu" className="p-1.5 rounded-lg hover:bg-white/15">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3 space-y-1 flex-1 text-sm font-semibold text-brand-navy">
              <Link href="/" onClick={() => setDrawerOpen(false)} className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-100">
                <Home className="w-4 h-4 text-brand-primary" /> Home
              </Link>
              <Link href="/products" onClick={() => setDrawerOpen(false)} className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-100">
                <LayoutGrid className="w-4 h-4 text-brand-primary" /> All Products
              </Link>
              <Link href="/printing" onClick={() => setDrawerOpen(false)} className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-100">
                <Printer className="w-4 h-4 text-brand-primary" /> Printing Services
              </Link>
              <Link href="/customization" onClick={() => setDrawerOpen(false)} className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-100">
                <Palette className="w-4 h-4 text-purple-600" /> Customized Gifts
              </Link>
              <Link href="/wholesale" onClick={() => setDrawerOpen(false)} className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-100">
                <Building2 className="w-4 h-4 text-amber-600" /> Wholesale &amp; B2B
              </Link>
              <Link href="/wishlist" onClick={() => setDrawerOpen(false)} className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-100">
                <Heart className="w-4 h-4 text-pink-600" /> Wishlist
              </Link>
              <Link href="/contact" onClick={() => setDrawerOpen(false)} className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-100">
                <MapPin className="w-4 h-4 text-emerald-600" /> Contact &amp; Store Location
              </Link>
              <button
                type="button"
                onClick={() => { setDrawerOpen(false); setPinModalOpen(true); }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-100 text-left"
              >
                <MapPin className="w-4 h-4 text-brand-primary" /> {deliveryPin ? `Delivery PIN: ${deliveryPin}` : "Check Delivery PIN"}
              </button>
              {user?.is_staff && accessToken && (
                <Link href="/admin" onClick={() => setDrawerOpen(false)} className="flex items-center gap-3 px-3 py-2.5 rounded-xl bg-amber-50 text-amber-800 font-bold">
                  <ShieldCheck className="w-4 h-4" /> Admin Portal
                </Link>
              )}

              {categories.length > 0 && (
                <div className="pt-3 mt-3 border-t border-slate-100">
                  <div className="px-3 pb-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                    Shop by Category
                  </div>
                  <div className="space-y-0.5">
                    {categories.map((cat: any) => (
                      <Link
                        key={cat.id}
                        href={`/categories/${cat.slug}`}
                        onClick={() => setDrawerOpen(false)}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl hover:bg-fuchsia-50 text-xs font-semibold text-brand-navy"
                      >
                        <span className="leading-snug">{cat.name}</span>
                        {cat.product_count > 0 && (
                          <span className="text-[11px] font-bold text-fuchsia-700 shrink-0">
                            ({cat.product_count})
                          </span>
                        )}
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
          <div className="flex-1 bg-slate-900/50" onClick={() => setDrawerOpen(false)} />
        </div>
      )}

      {/* Mobile Bottom Navigation (5 intuitive tabs: Home, Categories, Search, Wishlist, Account) */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/98 backdrop-blur border-t border-slate-200 grid grid-cols-5 safe-pb shadow-[0_-4px_16px_rgba(16,42,86,0.08)]"
      >
        <Link
          href="/"
          className={`flex flex-col items-center justify-center min-h-[54px] px-1 py-1 text-[11px] leading-tight ${
            pathname === "/" ? "font-extrabold text-fuchsia-700" : "font-medium text-slate-600"
          }`}
        >
          <Home className="w-5 h-5 mb-0.5" />
          <span>Home</span>
        </Link>
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="Browse Categories"
          className={`flex flex-col items-center justify-center min-h-[54px] px-1 py-1 text-[11px] leading-tight ${
            pathname.startsWith("/categories") ? "font-extrabold text-fuchsia-700" : "font-medium text-slate-600"
          }`}
        >
          <LayoutGrid className="w-5 h-5 mb-0.5" />
          <span>Categories</span>
        </button>
        <Link
          href="/products"
          className={`flex flex-col items-center justify-center min-h-[54px] px-1 py-1 text-[11px] leading-tight ${
            pathname.startsWith("/products") || pathname.startsWith("/trending") ? "font-extrabold text-fuchsia-700" : "font-medium text-slate-600"
          }`}
        >
          <Search className="w-5 h-5 mb-0.5" />
          <span>Search</span>
        </Link>
        <Link
          href="/wishlist"
          className={`flex flex-col items-center justify-center min-h-[54px] px-1 py-1 text-[11px] leading-tight ${
            pathname.startsWith("/wishlist") ? "font-extrabold text-fuchsia-700" : "font-medium text-slate-600"
          }`}
        >
          <Heart className="w-5 h-5 mb-0.5" />
          <span>Wishlist</span>
        </Link>
        <Link
          href={user ? "/account" : "/auth"}
          className={`flex flex-col items-center justify-center min-h-[54px] px-1 py-1 text-[11px] leading-tight ${
            pathname.startsWith("/account") || pathname.startsWith("/auth") ? "font-extrabold text-fuchsia-700" : "font-medium text-slate-600"
          }`}
        >
          <User className="w-5 h-5 mb-0.5" />
          <span>Account</span>
        </Link>
      </nav>
    </>
  );
}
