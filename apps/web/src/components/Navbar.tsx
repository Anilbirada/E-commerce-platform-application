"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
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
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { ProductVisual } from "@/components/ui/ProductVisual";

export function Navbar() {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const { user, deliveryPin, setDeliveryPin } = useAuthStore();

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
  });

  const { data: cartData } = useQuery({
    queryKey: ["cart"],
    queryFn: () => apiFetch("/cart"),
  });

  const { data: catsData } = useQuery({
    queryKey: ["categories"],
    queryFn: () => apiFetch("/categories"),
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
      router.push(`/products?q=${encodeURIComponent(search.trim())}`);
    } else {
      router.push("/products");
    }
  };

  return (
    <>
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-sm">
        {/* Top Announcement Bar */}
        <div className="bg-gradient-to-r from-fuchsia-900 via-purple-800 to-blue-800 text-white text-[13px] py-2 px-4">
          <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-4">
            <span className="truncate font-medium">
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
              {user?.is_staff && (
                <Link href="/admin" className="text-amber-300 font-bold flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" /> Admin Portal
                </Link>
              )}
            </div>
          </div>
        </div>

        {/* Main Header */}
        <div className="max-w-[1440px] mx-auto px-4 py-3.5 flex items-center gap-3 md:gap-5">
          {/* LEFT: Logo & Store Name */}
          <Link href="/" aria-label="Adhya Fancy and General Store home" className="shrink-0 rounded-lg bg-white group">
            <Image
              src="/images/adhya-logo.png"
              alt="Adhya Fancy & General Store"
              width={1152}
              height={768}
              priority
              className="h-14 w-[84px] object-contain transition-transform group-hover:scale-105 sm:h-[76px] sm:w-[114px]"
            />
          </Link>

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

          <div ref={searchRef} className="flex-1 relative">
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

          {/* RIGHT: Account, Wishlist, Cart */}
          <div className="flex items-center gap-2 shrink-0">
            <Link
              href={user ? "/account" : "/auth"}
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl hover:bg-slate-100 text-sm font-semibold text-brand-navy transition-colors"
            >
              <User className="w-5 h-5 text-brand-primary" />
              <span className="hidden md:inline">
                {user ? user.full_name.split(" ")[0] : "Sign In"}
              </span>
            </Link>

            <Link
              href="/wishlist"
              aria-label="Wishlist"
              className="hidden sm:flex items-center justify-center w-11 h-11 rounded-2xl hover:bg-pink-50 text-brand-navy hover:text-pink-600 transition-colors"
            >
              <Heart className="w-5 h-5" />
            </Link>

            <Link
              href="/cart"
              aria-label="Shopping Cart"
              className="relative flex items-center gap-2 px-3 sm:px-4 py-2.5 rounded-2xl bg-gradient-to-r from-fuchsia-700 to-pink-600 text-white hover:from-fuchsia-800 hover:to-pink-700 font-bold text-sm shadow-sm transition-all"
            >
              <ShoppingCart className="w-5 h-5" />
              <span className="hidden sm:inline">Cart</span>
              <span className="px-2 py-0.5 text-xs rounded-full bg-white text-brand-primary font-extrabold leading-none">
                {cartCount}
              </span>
            </Link>
          </div>
        </div>

        {/* PIN Code Quick Drawer */}
        {pinModalOpen && (
          <div className="bg-blue-50/70 border-t border-blue-100 py-3 px-4">
            <div className="max-w-[1440px] mx-auto flex flex-wrap items-center gap-3 text-sm">
              <span className="font-semibold text-brand-navy">Check Delivery Availability:</span>
              <input
                type="text"
                maxLength={6}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Enter 6-digit PIN"
                className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm w-44"
              />
              <button
                type="button"
                onClick={() => {
                  setDeliveryPin(pinInput.trim());
                  setPinModalOpen(false);
                }}
                className="px-4 py-2 rounded-xl bg-brand-primary text-white text-xs font-bold"
              >
                Apply PIN
              </button>
              <button
                type="button"
                onClick={() => setPinModalOpen(false)}
                className="text-xs font-medium text-brand-muted hover:underline"
              >
                Close
              </button>
            </div>
          </div>
        )}

        {/* Horizontal Category Navigation */}
        <nav
          aria-label="Product Categories"
          className="border-t border-purple-700 bg-gradient-to-r from-purple-900 to-indigo-800 overflow-x-auto no-scrollbar"
        >
          <div className="max-w-[1440px] mx-auto px-4 flex items-center gap-5 py-2.5 text-[13.5px] font-semibold text-white whitespace-nowrap">
            <Link
              href="/products"
              className="text-amber-300 font-bold flex items-center gap-1.5 hover:underline"
            >
              <LayoutGrid className="w-4 h-4" /> All Products
            </Link>
            {categories.map((cat: any) => (
              <Link
                key={cat.id}
                href={`/categories/${cat.slug}`}
                className="hover:text-amber-300 transition-colors"
              >
                {cat.name}
              </Link>
            ))}
          </div>
        </nav>
      </header>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-slate-200 flex items-center justify-around py-2 px-2 shadow-lg"
      >
        <Link href="/" className="flex flex-col items-center text-xs font-semibold text-brand-navy">
          <Home className="w-5 h-5 mb-0.5 text-brand-primary" />
          Home
        </Link>
        <Link href="/products" className="flex flex-col items-center text-xs font-medium text-brand-muted">
          <LayoutGrid className="w-5 h-5 mb-0.5" />
          Shop
        </Link>
        <Link href="/printing" className="flex flex-col items-center text-xs font-medium text-brand-muted">
          <Printer className="w-5 h-5 mb-0.5" />
          Print
        </Link>
        <Link href="/cart" className="flex flex-col items-center text-xs font-medium text-brand-muted">
          <ShoppingCart className="w-5 h-5 mb-0.5" />
          Cart ({cartCount})
        </Link>
        <Link href={user ? "/account" : "/auth"} className="flex flex-col items-center text-xs font-medium text-brand-muted">
          <User className="w-5 h-5 mb-0.5" />
          Account
        </Link>
      </nav>
    </>
  );
}
