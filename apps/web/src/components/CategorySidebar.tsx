"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ChevronDown,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Sparkles,
  Heart,
  Home,
  Flame,
  ShoppingBasket,
  PenTool,
  BookOpen,
  Palette,
  Printer,
  Gift,
  Scissors,
  Smartphone,
  Lightbulb,
  Gamepad2,
  PartyPopper,
  Star,
  LayoutGrid,
  Check,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  sparkles: Sparkles,
  heart: Heart,
  home: Home,
  flame: Flame,
  "shopping-basket": ShoppingBasket,
  "pen-tool": PenTool,
  "book-open": BookOpen,
  palette: Palette,
  printer: Printer,
  gift: Gift,
  scissors: Scissors,
  smartphone: Smartphone,
  lightbulb: Lightbulb,
  "gamepad-2": Gamepad2,
  "party-popper": PartyPopper,
  star: Star,
};

export function CategorySidebar({
  activeSlug,
  onSelectCategory,
}: {
  activeSlug?: string;
  onSelectCategory?: (slug: string) => void;
}) {
  const [filterText, setFilterText] = useState("");
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const { data } = useQuery({
    queryKey: ["categories"],
    queryFn: () => apiFetch("/categories"),
  });

  const categories = (data?.categories || []).filter((c: any) =>
    c.name.toLowerCase().includes(filterText.trim().toLowerCase()) ||
    (c.subcategories || []).some((s: any) =>
      s.name.toLowerCase().includes(filterText.trim().toLowerCase())
    )
  );

  const toggleExpand = (id: number) => {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const renderList = (isMobile = false) => (
    <div className="space-y-2">
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
        <input
          type="text"
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          placeholder="Filter 16 categories..."
          className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:bg-white focus:border-purple-500 outline-none"
        />
      </div>

      <div className="space-y-1 max-h-[calc(100vh-220px)] overflow-y-auto no-scrollbar pr-1">
        {categories.map((cat: any, idx: number) => {
          const Icon = ICON_MAP[cat.icon_name] || LayoutGrid;
          const isCatDirectlyActive = activeSlug === cat.slug;
          const hasActiveSub = (cat.subcategories || []).some(
            (sub: any) => sub.slug === activeSlug
          );
          const isActive = isCatDirectlyActive || hasActiveSub;
          const isExp = !!expanded[cat.id] || isActive;
          const num = String(idx + 1).padStart(2, "0");

          return (
            <div key={cat.id} className="rounded-xl overflow-hidden">
              <div
                className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl transition-all ${
                  isActive
                    ? "bg-purple-600 text-white shadow-sm"
                    : "hover:bg-slate-50 text-brand-text"
                }`}
              >
                <Link
                  href={`/categories/${cat.slug}`}
                  onClick={(e) => {
                    if (onSelectCategory) {
                      e.preventDefault();
                      onSelectCategory(cat.slug);
                    }
                    if (isMobile) setMobileOpen(false);
                  }}
                  aria-current={isCatDirectlyActive ? "page" : undefined}
                  className="flex items-center gap-2.5 flex-1 min-w-0"
                >
                  <span
                    className={`text-[11px] font-bold w-5 shrink-0 ${
                      isActive ? "text-purple-200" : "text-slate-400"
                    }`}
                  >
                    {num}.
                  </span>
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? "text-white" : "text-slate-500"
                    }`}
                  />
                  <span className="text-[13px] font-semibold leading-snug line-clamp-2">
                    {cat.name}
                  </span>
                </Link>

                {cat.subcategories?.length > 0 && (
                  <button
                    type="button"
                    onClick={() => toggleExpand(cat.id)}
                    aria-label={`Toggle ${cat.name} subcategories`}
                    aria-expanded={isExp}
                    className={`p-1 rounded-lg shrink-0 transition-colors ${
                      isActive
                        ? "text-purple-100 hover:text-white hover:bg-purple-500"
                        : "text-slate-400 hover:text-purple-600"
                    }`}
                  >
                    {isExp ? (
                      <ChevronDown className="w-4 h-4" />
                    ) : (
                      <ChevronRight className="w-4 h-4" />
                    )}
                  </button>
                )}
              </div>

              {isExp && cat.subcategories?.length > 0 && (
                <div className="pl-7 pr-1.5 py-1.5 space-y-1 bg-slate-50/60 rounded-b-xl">
                  {cat.subcategories.map((sub: any) => {
                    const isSubActive = activeSlug === sub.slug;
                    return (
                      <Link
                        key={sub.id}
                        href={`/categories/${sub.slug}`}
                        onClick={(e) => {
                          if (onSelectCategory) {
                            e.preventDefault();
                            onSelectCategory(sub.slug);
                          }
                          if (isMobile) setMobileOpen(false);
                        }}
                        aria-current={isSubActive ? "page" : undefined}
                        className={`flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg text-xs transition-all ${
                          isSubActive
                            ? "bg-purple-100 text-purple-900 border-l-4 border-purple-600 font-bold shadow-xs"
                            : "text-slate-700 font-medium hover:bg-purple-50 hover:text-purple-800"
                        }`}
                      >
                        <span className="truncate flex items-center gap-1.5">
                          {isSubActive ? (
                            <Check className="w-3.5 h-3.5 text-purple-700 shrink-0" />
                          ) : (
                            <span className="w-1.5 h-1.5 rounded-full bg-slate-300 shrink-0" />
                          )}
                          <span className="truncate">{sub.name}</span>
                        </span>
                        {typeof sub.product_count === "number" && (
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0 ${
                              isSubActive
                                ? "bg-purple-200 text-purple-900"
                                : "bg-slate-200/70 text-slate-600"
                            }`}
                          >
                            {sub.product_count}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile All Categories Trigger */}
      <div className="lg:hidden mb-4">
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-white border border-slate-200 shadow-card text-sm font-bold text-brand-navy"
        >
          <LayoutGrid className="w-4 h-4 text-purple-600" />
          All Categories (16 Departments)
        </button>
      </div>

      {/* Mobile Slide-in Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-80 max-w-[85vw] bg-white h-full shadow-elevated p-4 flex flex-col z-10">
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-100">
              <h2 className="font-extrabold text-sm tracking-wide text-brand-navy">
                ALL CATEGORIES
              </h2>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close categories"
                className="p-1.5 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderList(true)}
          </aside>
        </div>
      )}

      {/* Desktop Sticky Left Sidebar (280px) */}
      <aside
        className={`hidden lg:block shrink-0 transition-all duration-200 ${
          collapsed ? "w-16" : "w-[280px]"
        }`}
      >
        <div className="sticky top-36 bg-white rounded-2xl border border-slate-200/80 shadow-card p-4">
          <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-slate-100">
            {!collapsed && (
              <h2 className="font-extrabold text-sm tracking-wide text-brand-navy">
                ALL CATEGORIES
              </h2>
            )}
            <button
              type="button"
              onClick={() => setCollapsed(!collapsed)}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-500 ml-auto"
            >
              {collapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          </div>
          {!collapsed && renderList(false)}
        </div>
      </aside>
    </>
  );
}
