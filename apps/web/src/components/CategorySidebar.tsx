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
    c.name.toLowerCase().includes(filterText.trim().toLowerCase())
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
          className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:bg-white focus:border-brand-primary"
        />
      </div>

      <div className="space-y-1 max-h-[calc(100vh-220px)] overflow-y-auto no-scrollbar pr-1">
        {categories.map((cat: any, idx: number) => {
          const Icon = ICON_MAP[cat.icon_name] || LayoutGrid;
          const isActive = activeSlug === cat.slug;
          const isExp = !!expanded[cat.id] || isActive;
          const num = String(idx + 1).padStart(2, "0");

          return (
            <div key={cat.id} className="rounded-xl overflow-hidden">
              <div
                className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl transition-colors ${
                  isActive
                    ? "bg-blue-50 text-brand-primary border border-blue-200"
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
                  className="flex items-center gap-2.5 flex-1 min-w-0"
                >
                  <span className="text-[11px] font-bold text-slate-400 w-5 shrink-0">
                    {num}.
                  </span>
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? "text-brand-primary" : "text-slate-500"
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
                    className="p-1 text-slate-400 hover:text-brand-primary shrink-0"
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
                <div className="pl-10 pr-2 py-1 space-y-1">
                  {cat.subcategories.map((sub: any) => (
                    <Link
                      key={sub.id}
                      href={`/categories/${cat.slug}`}
                      onClick={() => isMobile && setMobileOpen(false)}
                      className="block py-1 text-xs font-medium text-brand-muted hover:text-brand-primary truncate"
                    >
                      • {sub.name}
                    </Link>
                  ))}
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
          <LayoutGrid className="w-4 h-4 text-brand-primary" />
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
