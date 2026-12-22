"use client";

import React from "react";
import {
  IndianRupee, ShoppingBag, Users, Package, Clock, CheckCircle2,
  AlertTriangle, CreditCard, Printer, Briefcase, RefreshCw, Plus,
  Boxes, Ticket, ArrowUpRight, Activity
} from "lucide-react";
import { AdminTab } from "./AdminSidebar";

export function ExecutiveDashboard({
  dash,
  analytics,
  period,
  onPeriodChange,
  onRefresh,
  onNavigate,
  isRefreshing,
}: {
  dash: any;
  analytics: any;
  period: string;
  onPeriodChange: (p: string) => void;
  onRefresh: () => void;
  onNavigate: (tab: AdminTab) => void;
  isRefreshing: boolean;
}) {
  const rev = dash?.revenue || {};
  const ord = dash?.orders || {};
  const cat = dash?.catalogue || {};
  const srv = dash?.services || {};
  const pay = dash?.payments || {};
  const sum = analytics?.summary || {};
  const dist = analytics?.order_distribution || {};
  const alerts = analytics?.alerts || [];
  const feed = analytics?.activity_feed || [];
  const topProducts = analytics?.top_products || [];

  const kpiCards: {
    label: string;
    value: string | number;
    sub: string;
    icon: React.ComponentType<{ className?: string }>;
    accent: string;
    tab: AdminTab;
  }[] = [
    {
      label: "Total Revenue",
      value: `₹${Number(rev.total || 0).toLocaleString("en-IN")}`,
      sub: `Net paid: ₹${Number(sum.net_sales || 0).toLocaleString("en-IN")}`,
      icon: IndianRupee,
      accent: "from-[#2563EB] to-[#06B6D4]",
      tab: "analytics",
    },
    {
      label: "Today's Sales",
      value: `₹${Number(rev.today || 0).toLocaleString("en-IN")}`,
      sub: `Weekly: ₹${Number(rev.weekly || 0).toLocaleString("en-IN")}`,
      icon: IndianRupee,
      accent: "from-[#059669] to-[#14B8A6]",
      tab: "analytics",
    },
    {
      label: "Total Orders",
      value: ord.total ?? 0,
      sub: `AOV: ₹${Number(sum.average_order_value || 0).toLocaleString("en-IN")}`,
      icon: ShoppingBag,
      accent: "from-[#2563EB] to-[#3B82F6]",
      tab: "orders",
    },
    {
      label: "Today's Orders",
      value: ord.today ?? 0,
      sub: `Cancelled: ${ord.cancelled ?? 0}`,
      icon: ShoppingBag,
      accent: "from-[#7C3AED] to-[#4F46E5]",
      tab: "orders",
    },
    {
      label: "Total Customers",
      value: dash?.customers?.total ?? 0,
      sub: "Registered retail & B2B",
      icon: Users,
      accent: "from-[#7C3AED] to-[#6366F1]",
      tab: "customers",
    },
    {
      label: "Total Products",
      value: cat.total_products ?? 0,
      sub: "Active in PostgreSQL",
      icon: Package,
      accent: "from-[#102A56] to-[#2563EB]",
      tab: "products",
    },
    {
      label: "Pending Orders",
      value: ord.pending ?? 0,
      sub: "Awaiting confirmation/pack",
      icon: Clock,
      accent: "from-[#F97316] to-[#FBBF24]",
      tab: "orders",
    },
    {
      label: "Completed Orders",
      value: ord.completed ?? 0,
      sub: "Delivered successfully",
      icon: CheckCircle2,
      accent: "from-[#16A34A] to-[#10B981]",
      tab: "orders",
    },
    {
      label: "Low Stock Products",
      value: cat.low_stock_products ?? 0,
      sub: "Needs inventory count",
      icon: AlertTriangle,
      accent: "from-[#DC2626] to-[#F97316]",
      tab: "inventory",
    },
    {
      label: "Pending Payments",
      value: pay.pending_verification ?? 0,
      sub: "UPI / awaiting capture",
      icon: CreditCard,
      accent: "from-[#F59E0B] to-[#D97706]",
      tab: "payments",
    },
    {
      label: "Printing Orders",
      value: srv.printing_jobs ?? 0,
      sub: `Rev: ₹${Number(rev.printing || 0).toLocaleString("en-IN")}`,
      icon: Printer,
      accent: "from-[#06B6D4] to-[#0EA5E9]",
      tab: "printing",
    },
    {
      label: "Wholesale Orders",
      value: ord.wholesale ?? 0,
      sub: `B2B RFQs: ${srv.b2b_requests ?? 0}`,
      icon: Briefcase,
      accent: "from-[#4F46E5] to-[#7C3AED]",
      tab: "wholesale",
    },
  ];

  const statusEntries = Object.entries(dist) as [string, number][];
  const maxStatusCount = Math.max(1, ...statusEntries.map(([, v]) => v));

  return (
    <div className="space-y-6">
      {/* Executive Control Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-[#102A56]">Executive Business Overview</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Live database metrics · Reporting Period: <span className="font-bold text-[#2563EB] uppercase">{period}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={period}
            onChange={(e) => onPeriodChange(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-[#F6F8FC] text-sm font-semibold text-[#102A56]"
          >
            <option value="today">Today</option>
            <option value="yesterday">Yesterday</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
            <option value="this_month">This Month</option>
            <option value="prev_month">Previous Month</option>
            <option value="this_year">This Year</option>
          </select>

          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#102A56] text-white text-sm font-semibold hover:bg-[#193b75] transition"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { label: "Add Product", icon: Plus, tab: "products" as AdminTab },
          { label: "Update Price", icon: IndianRupee, tab: "pricing" as AdminTab },
          { label: "Add Stock", icon: Boxes, tab: "inventory" as AdminTab },
          { label: "Generate Invoice", icon: ArrowUpRight, tab: "invoices" as AdminTab },
          { label: "Create Coupon", icon: Ticket, tab: "coupons" as AdminTab },
          { label: "Pending Orders", icon: Clock, tab: "orders" as AdminTab },
        ].map((qa) => {
          const Icon = qa.icon;
          return (
            <button
              key={qa.label}
              type="button"
              onClick={() => onNavigate(qa.tab)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-[#102A56] hover:border-[#2563EB] hover:text-[#2563EB] shadow-sm transition"
            >
              <Icon className="w-3.5 h-3.5" />
              {qa.label}
            </button>
          );
        })}
      </div>

      {/* 12 Primary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {kpiCards.map((k) => {
          const Icon = k.icon;
          return (
            <button
              key={k.label}
              type="button"
              onClick={() => onNavigate(k.tab)}
              className="text-left bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm hover:shadow-md hover:border-[#2563EB]/40 transition group"
            >
              <div className="flex items-start justify-between">
                <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${k.accent} text-white flex items-center justify-center shadow-sm`}>
                  <Icon className="w-5 h-5" />
                </div>
                <ArrowUpRight className="w-4 h-4 text-slate-300 group-hover:text-[#2563EB] transition" />
              </div>
              <div className="mt-4 text-2xl font-extrabold text-[#102A56] tracking-tight">{k.value}</div>
              <div className="text-sm font-bold text-slate-700 mt-0.5">{k.label}</div>
              <div className="text-xs text-slate-500 mt-1">{k.sub}</div>
            </button>
          );
        })}
      </div>

      {/* Revenue Breakdown + Order Distribution + Critical Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
          <h3 className="text-base font-extrabold text-[#102A56] mb-4">Revenue & Financial Breakdown</h3>
          <div className="space-y-3 text-sm">
            {[
              ["Gross Sales (Non-Cancelled)", sum.gross_sales],
              ["Net Paid Revenue", sum.net_sales],
              ["Retail (B2C) Revenue", sum.retail_revenue],
              ["Wholesale (B2B) Revenue", sum.wholesale_revenue],
              ["Printing & Xerox Revenue", sum.printing_revenue],
              ["Customized Gifts Revenue", sum.customized_gift_revenue],
              ["Discounts Applied", sum.discounts],
              ["GST Collected", sum.tax],
              ["Processed Refunds", sum.refunds],
            ].map(([label, val]) => (
              <div key={String(label)} className="flex items-center justify-between py-1.5 border-b border-slate-100 last:border-0">
                <span className="text-slate-600">{label}</span>
                <span className="font-bold text-[#102A56]">₹{Number(val || 0).toLocaleString("en-IN")}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
          <h3 className="text-base font-extrabold text-[#102A56] mb-4">Order Status Distribution</h3>
          <div className="space-y-2.5">
            {statusEntries.map(([st, count]) => (
              <button
                key={st}
                type="button"
                onClick={() => onNavigate("orders")}
                className="w-full text-left group"
              >
                <div className="flex justify-between text-xs font-semibold mb-1">
                  <span className="capitalize text-slate-700 group-hover:text-[#2563EB]">{st.replace(/_/g, " ")}</span>
                  <span className="text-[#102A56] font-bold">{count}</span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#2563EB] to-[#06B6D4]"
                    style={{ width: `${Math.round((count / maxStatusCount) * 100)}%` }}
                  />
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
          <h3 className="text-base font-extrabold text-[#102A56] mb-4">Critical Alerts & Action Queue</h3>
          <div className="space-y-2.5">
            {alerts.map((al: any) => (
              <button
                key={al.title}
                type="button"
                onClick={() => onNavigate(al.tab as AdminTab)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-left transition ${
                  al.count > 0 && al.type === "critical"
                    ? "bg-red-50 border-red-200 text-red-900"
                    : al.count > 0 && al.type === "warning"
                    ? "bg-amber-50 border-amber-200 text-amber-900"
                    : "bg-slate-50 border-slate-200 text-slate-700"
                }`}
              >
                <span className="text-xs font-bold">{al.title}</span>
                <span className="px-2 py-0.5 rounded-full text-xs font-extrabold bg-white/80">{al.count}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Top Selling Products & Activity Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
          <h3 className="text-base font-extrabold text-[#102A56] mb-3">Top-Selling Products (Actual Sales)</h3>
          {topProducts.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">No completed sales recorded in this period yet.</p>
          ) : (
            <div className="space-y-2">
              {topProducts.map((tp: any) => (
                <div key={tp.sku} className="flex items-center justify-between text-sm py-2 border-b border-slate-100">
                  <div>
                    <div className="font-bold text-[#102A56]">{tp.name}</div>
                    <div className="text-xs text-slate-500">SKU: {tp.sku} · Qty: {tp.qty}</div>
                  </div>
                  <div className="font-extrabold text-[#16A34A]">₹{Number(tp.revenue).toLocaleString("en-IN")}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
          <h3 className="text-base font-extrabold text-[#102A56] mb-3 flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#2563EB]" /> Business Activity Feed
          </h3>
          {feed.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">No recent administrative events logged.</p>
          ) : (
            <div className="space-y-2.5 max-h-72 overflow-y-auto">
              {feed.map((ev: any) => (
                <div key={ev.id} className="flex items-start justify-between text-xs py-2 border-b border-slate-100">
                  <div>
                    <span className="font-bold text-[#102A56]">{ev.action}</span>
                    <span className="text-slate-500 ml-1.5">({ev.resource_type} #{ev.resource_id})</span>
                  </div>
                  <span className="text-slate-400 shrink-0">{new Date(ev.created_at).toLocaleString("en-IN")}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
