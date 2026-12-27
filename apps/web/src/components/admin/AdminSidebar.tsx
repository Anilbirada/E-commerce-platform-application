"use client";

import React, { useState } from "react";
import {
  LayoutDashboard, BarChart3, Package, Layers, Tag, IndianRupee, Boxes,
  ShoppingBag, Users, Briefcase, Printer, Gift, CreditCard, FileText,
  RotateCcw, Truck, Ticket, Factory, Shield, Settings, Activity, HeartPulse,
  ChevronDown, ChevronRight, Menu, X, FileSpreadsheet, Bell, Flame
} from "lucide-react";

export type AdminTab =
  | "dashboard"
  | "analytics"
  | "homepage_cms"
  | "trending"
  | "catalogue"
  | "products"
  | "categories"
  | "brands"
  | "ai_pricing"
  | "pricing"
  | "inventory"
  | "orders"
  | "notifications"
  | "invoices"
  | "payments"
  | "refunds"
  | "delivery"
  | "customers"
  | "wholesale"
  | "printing"
  | "customized"
  | "coupons"
  | "suppliers"
  | "reports"
  | "staff"
  | "settings"
  | "audit"
  | "health";

interface NavGroup {
  label: string;
  items: { id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: "Executive",
    items: [
      { id: "dashboard", label: "Executive Dashboard", icon: LayoutDashboard },
      { id: "analytics", label: "Revenue & Analytics", icon: BarChart3 },
      { id: "reports", label: "Reports & Exports", icon: FileSpreadsheet },
    ],
  },
  {
    label: "Homepage Management",
    items: [
      { id: "homepage_cms", label: "Banners & Layout", icon: LayoutDashboard },
      { id: "trending", label: "Trending Products", icon: Flame },
    ],
  },
  {
    label: "Catalogue & Stock",
    items: [
      { id: "catalogue", label: "PDF & Bulk Import", icon: Package },
      { id: "products", label: "Products", icon: Package },
      { id: "categories", label: "Categories & Subcategories", icon: Layers },
      { id: "brands", label: "Brands", icon: Tag },
      { id: "ai_pricing", label: "AI Pricing & Profit", icon: IndianRupee },
      { id: "pricing", label: "Product Pricing", icon: IndianRupee },
      { id: "inventory", label: "Inventory", icon: Boxes },
    ],
  },
  {
    label: "Sales & Finance",
    items: [
      { id: "orders", label: "Orders & Item Status", icon: ShoppingBag },
      { id: "notifications", label: "Order Notifications", icon: Bell },
      { id: "invoices", label: "Invoices & Credit Notes", icon: FileText },
      { id: "payments", label: "Payments & UPI", icon: CreditCard },
      { id: "refunds", label: "Refunds & Returns", icon: RotateCcw },
      { id: "delivery", label: "Delivery & PIN Codes", icon: Truck },
    ],
  },
  {
    label: "Customers & Services",
    items: [
      { id: "customers", label: "Customers", icon: Users },
      { id: "wholesale", label: "Wholesale / B2B", icon: Briefcase },
      { id: "printing", label: "Printing & Xerox", icon: Printer },
      { id: "customized", label: "Customized Gifts", icon: Gift },
      { id: "coupons", label: "Coupons & Offers", icon: Ticket },
      { id: "suppliers", label: "Suppliers & POs", icon: Factory },
    ],
  },
  {
    label: "Governance & System",
    items: [
      { id: "staff", label: "Staff & RBAC Roles", icon: Shield },
      { id: "settings", label: "Store Settings", icon: Settings },
      { id: "audit", label: "Audit Logs", icon: Activity },
      { id: "health", label: "System Health", icon: HeartPulse },
    ],
  },
];

export function AdminSidebar({
  activeTab,
  onSelectTab,
  unreadNotifications = 0,
}: {
  activeTab: AdminTab;
  onSelectTab: (tab: AdminTab) => void;
  unreadNotifications?: number;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    Executive: true,
    "Homepage Management": true,
    "Catalogue & Stock": true,
    "Sales & Finance": true,
    "Customers & Services": false,
    "Governance & System": false,
  });

  const toggleGroup = (label: string) => {
    setOpenGroups((prev) => ({ ...prev, [label]: !prev[label] }));
  };

  const handleSelect = (id: AdminTab) => {
    onSelectTab(id);
    setMobileOpen(false);
  };

  const navContent = (
    <div className="flex flex-col h-full bg-[#102A56] text-white select-none">
      <div className="flex items-center justify-between px-4 py-4 border-b border-white/10">
        {!collapsed && (
          <div>
            <div className="text-sm font-extrabold tracking-tight text-white">ADHYA FANCY</div>
            <div className="text-[11px] font-semibold text-cyan-300 uppercase tracking-wider">Enterprise Admin</div>
          </div>
        )}
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="hidden lg:inline-flex p-1.5 rounded-lg hover:bg-white/10 text-slate-300"
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          <Menu className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 rounded-lg hover:bg-white/10 text-slate-300"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto py-3 px-2 space-y-2">
        {NAV_GROUPS.map((group) => {
          const isOpen = openGroups[group.label] ?? true;
          return (
            <div key={group.label}>
              {!collapsed && (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.label)}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400 hover:text-white"
                >
                  <span>{group.label}</span>
                  {isOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                </button>
              )}
              {(isOpen || collapsed) && (
                <div className="space-y-0.5 mt-1">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelect(item.id)}
                        title={item.label}
                        className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-all ${
                          active
                            ? "bg-gradient-to-r from-[#2563EB] to-[#06B6D4] text-white shadow-md"
                            : "text-slate-300 hover:bg-white/10 hover:text-white"
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        {!collapsed && <span className="truncate flex-1 text-left">{item.label}</span>}
                        {!collapsed && item.id === "notifications" && unreadNotifications > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-extrabold">
                            {unreadNotifications > 99 ? "99+" : unreadNotifications}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {!collapsed && (
        <div className="p-3 border-t border-white/10 text-[11px] text-slate-400">
          <div className="font-semibold text-slate-200">ADHYA FANCY GENERAL STORE</div>
          <div>INR (₹) · Asia/Kolkata</div>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Mobile Bottom Navigation Bar (< lg) — 1-tap access to core operations + full Drawer */}
      <nav
        aria-label="Mobile Admin Navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-slate-200 shadow-[0_-4px_16px_rgba(16,42,86,0.08)] grid grid-cols-5 h-15"
      >
        {[
          { id: "dashboard" as AdminTab, label: "Home", icon: LayoutDashboard },
          { id: "products" as AdminTab, label: "Products", icon: Package },
          { id: "inventory" as AdminTab, label: "Stock", icon: Boxes },
          { id: "orders" as AdminTab, label: "Orders", icon: ShoppingBag },
        ].map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 py-1.5 text-[10px] font-bold ${
                active ? "text-[#2563EB]" : "text-slate-500"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Open all admin modules"
          className="flex flex-col items-center justify-center gap-0.5 py-1.5 text-[10px] font-bold text-[#102A56]"
        >
          <Menu className="w-4 h-4" />
          <span>Menu</span>
        </button>
      </nav>

      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="w-72 max-w-[85vw] h-full shadow-2xl">{navContent}</div>
          <div className="flex-1 bg-slate-900/50" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      <aside
        className={`hidden lg:block shrink-0 transition-all duration-200 ${
          collapsed ? "w-16" : "w-64"
        }`}
      >
        <div className="sticky top-0 h-screen">{navContent}</div>
      </aside>
    </>
  );
}
