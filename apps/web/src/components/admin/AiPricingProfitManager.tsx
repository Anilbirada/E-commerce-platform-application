"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Sparkles,
  IndianRupee,
  Check,
  X,
  RefreshCw,
  Calculator,
  TrendingUp,
  Download,
  FileText,
  AlertTriangle,
  Sliders,
  CheckCircle2,
} from "lucide-react";
import { apiFetch, API_BASE } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { Badge, Button, Card } from "@/components/ui/DesignSystem";
import { resolveMediaUrl } from "@/components/ui/ProductVisual";

const FILTERS = [
  { id: "all", label: "All Products" },
  { id: "missing_prices", label: "Missing Prices" },
  { id: "recommendations", label: "AI Recommendations" },
  { id: "high_profit", label: "High Profit" },
  { id: "low_margin", label: "Low Margin" },
  { id: "out_of_stock", label: "Out of Stock" },
  { id: "needs_review", label: "Needs Review" },
];

export function AiPricingProfitManager() {
  const qc = useQueryClient();
  const { accessToken } = useAuthStore();
  const [subTab, setSubTab] = useState<"dashboard" | "calculator" | "rules" | "reports">("dashboard");
  const [filterType, setFilterType] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [msg, setMsg] = useState("");
  const [errMsg, setErrMsg] = useState("");
  const [editMap, setEditMap] = useState<Record<number, { price?: string; cost?: string }>>({});

  // Interactive Profit Calculator State
  const [calcForm, setCalcForm] = useState({
    selling_price: "179",
    cost_price: "100",
    mrp: "199",
    packaging_cost: "10",
    payment_fee_pct: "2",
    shipping_subsidy: "0",
    other_variable_cost: "10",
    min_margin_pct: "18",
  });
  const [calcResult, setCalcResult] = useState<any>(null);

  const { data: overview, isLoading } = useQuery({
    queryKey: ["ai-pricing-overview", filterType, search, page],
    queryFn: () => {
      const sp = new URLSearchParams({ filter_type: filterType, page: String(page), page_size: "25" });
      if (search.trim()) sp.set("q", search.trim());
      return apiFetch(`/admin/ai-pricing/overview?${sp.toString()}`);
    },
  });

  const { data: configsData } = useQuery({
    queryKey: ["ai-pricing-configs"],
    queryFn: () => apiFetch("/admin/ai-pricing/configs"),
    enabled: subTab === "rules",
  });

  const { data: reportsData } = useQuery({
    queryKey: ["ai-pricing-reports"],
    queryFn: () => apiFetch("/admin/ai-pricing/reports"),
    enabled: subTab === "reports",
  });

  const refreshAll = () => {
    qc.invalidateQueries({ queryKey: ["ai-pricing-overview"] });
    qc.invalidateQueries({ queryKey: ["ai-pricing-reports"] });
    qc.invalidateQueries({ queryKey: ["products"] });
    qc.invalidateQueries({ queryKey: ["storefront-bff"] });
    qc.invalidateQueries({ queryKey: ["cm-products-pricing"] });
  };

  const generateAllMut = useMutation({
    mutationFn: (onlyMissing: boolean) =>
      apiFetch("/admin/ai-pricing/generate-all", {
        method: "POST",
        body: JSON.stringify({ only_missing_prices: onlyMissing }),
      }),
    onSuccess: (res: any) => {
      setErrMsg("");
      setMsg(
        `AI Analyzed ${res.analyzed_count} product(s): ${res.pending_approval_count} ready for approval, ${res.needs_manual_review_count} flagged for manual review (${res.unverified_profit_missing_cost_count} missing purchase cost). Existing live prices were NOT overwritten.`
      );
      refreshAll();
    },
    onError: (e: any) => setErrMsg(e.message || "AI generation failed"),
  });

  const generateSingleMut = useMutation({
    mutationFn: (productId: number) => apiFetch(`/admin/ai-pricing/generate/${productId}`, { method: "POST" }),
    onSuccess: (res: any) => {
      setErrMsg("");
      setMsg(`Generated AI recommendation for ${res.sku}: Budget ₹${res.budget_price} | Recommended ₹${res.recommended_price} | Premium ₹${res.premium_price}.`);
      refreshAll();
    },
    onError: (e: any) => setErrMsg(e.message || "Failed to generate price"),
  });

  const editRecMut = useMutation({
    mutationFn: ({ recId, body }: { recId: number; body: any }) =>
      apiFetch(`/admin/ai-pricing/recommendations/${recId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    onSuccess: (res: any) => {
      setErrMsg(res.below_minimum_profitable_warning ? "Warning: Selected price is below minimum profitable price!" : "");
      setMsg(`Updated recommendation #${res.id} to ₹${res.selected_price} (${res.selected_tier}).`);
      refreshAll();
    },
    onError: (e: any) => setErrMsg(e.message || "Failed to update recommendation"),
  });

  const approveMut = useMutation({
    mutationFn: (recId: number) => apiFetch(`/admin/ai-pricing/recommendations/${recId}/approve`, { method: "POST" }),
    onSuccess: (res: any) => {
      setErrMsg("");
      setMsg(`Approved recommendation #${res.id} (₹${res.selected_price}). Click "Apply Approved Prices" to publish live.`);
      refreshAll();
    },
    onError: (e: any) => setErrMsg(e.message || "Approval failed"),
  });

  const rejectMut = useMutation({
    mutationFn: (recId: number) => apiFetch(`/admin/ai-pricing/recommendations/${recId}/reject`, { method: "POST" }),
    onSuccess: () => {
      setMsg("Recommendation rejected.");
      refreshAll();
    },
  });

  const bulkApproveMut = useMutation({
    mutationFn: () =>
      apiFetch("/admin/ai-pricing/bulk-approve", {
        method: "POST",
        body: JSON.stringify({ min_confidence: 60 }),
      }),
    onSuccess: (res: any) => {
      setErrMsg("");
      setMsg(`Bulk approved ${res.approved_count} AI price recommendation(s) with confidence >= 60%.`);
      refreshAll();
    },
    onError: (e: any) => setErrMsg(e.message || "Bulk approve failed"),
  });

  const bulkApplyMut = useMutation({
    mutationFn: () =>
      apiFetch("/admin/ai-pricing/bulk-apply", {
        method: "POST",
        body: JSON.stringify({ publish_drafts: true }),
      }),
    onSuccess: (res: any) => {
      setErrMsg("");
      setMsg(`Published ${res.applied_count} approved price(s) live to Customer Storefront, Cart & Checkout!`);
      refreshAll();
    },
    onError: (e: any) => setErrMsg(e.message || "Bulk apply failed"),
  });

  const calcMut = useMutation({
    mutationFn: () =>
      apiFetch("/admin/ai-pricing/profit-calculator", {
        method: "POST",
        body: JSON.stringify({
          selling_price: Number(calcForm.selling_price),
          cost_price: calcForm.cost_price ? Number(calcForm.cost_price) : null,
          mrp: calcForm.mrp ? Number(calcForm.mrp) : null,
          packaging_cost: Number(calcForm.packaging_cost || 0),
          payment_fee_pct: Number(calcForm.payment_fee_pct || 0),
          shipping_subsidy: Number(calcForm.shipping_subsidy || 0),
          other_variable_cost: Number(calcForm.other_variable_cost || 0),
          min_margin_pct: Number(calcForm.min_margin_pct || 18),
        }),
      }),
    onSuccess: (res: any) => setCalcResult(res),
    onError: (e: any) => setErrMsg(e.message || "Calculation error"),
  });

  const downloadReport = async (type: "csv" | "pdf") => {
    try {
      const res = await fetch(`${API_BASE}/admin/ai-pricing/reports/export-${type}`, {
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      });
      if (!res.ok) throw new Error(`Failed to export ${type.toUpperCase()} report`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `adhya_ai_pricing_profit_report.${type}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e: any) {
      setErrMsg(e.message || "Download failed");
    }
  };

  const kpis = overview?.kpis || {};
  const items: any[] = overview?.items || [];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <Card className="p-5 sm:p-6 bg-gradient-to-r from-[#102A56] via-[#1E40AF] to-[#7C3AED] text-white border-0">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[11px] font-bold uppercase tracking-wider mb-2">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" /> AI Revenue &amp; Margin Engine
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold">AI Product Pricing &amp; Profit Manager</h2>
            <p className="text-xs sm:text-sm text-blue-100 mt-1">
              Cost-based floor protection, Indian market benchmarking, Budget/Recommended/Premium tiers &amp; Admin approval workflow.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              onClick={() => generateAllMut.mutate(true)}
              disabled={generateAllMut.isPending}
              className="bg-amber-400 hover:bg-amber-300 text-[#102A56] font-extrabold border-0"
            >
              <Sparkles className="w-4 h-4" />
              {generateAllMut.isPending ? "Analyzing..." : "Generate AI Prices for Missing"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => generateAllMut.mutate(false)}
              disabled={generateAllMut.isPending}
              className="bg-white/10 border-white/30 text-white hover:bg-white/20"
            >
              Analyze All Products
            </Button>
          </div>
        </div>
      </Card>

      {/* 8 KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: "Total Products", val: kpis.total_products ?? 0, tone: "text-[#102A56]" },
          { label: "Missing Prices", val: kpis.missing_prices ?? 0, tone: "text-rose-600" },
          { label: "AI Recommended", val: kpis.with_recommendations ?? 0, tone: "text-[#2563EB]" },
          { label: "Awaiting Approval", val: kpis.awaiting_approval ?? 0, tone: "text-amber-600" },
          { label: "Missing Purchase Cost", val: kpis.missing_purchase_costs ?? 0, tone: "text-orange-600" },
          { label: "Low Margin (<20%)", val: kpis.low_margin_products ?? 0, tone: "text-red-600" },
          { label: "Competitive Pricing", val: kpis.competitive_pricing ?? 0, tone: "text-emerald-600" },
          { label: "Outdated Research", val: kpis.outdated_research ?? 0, tone: "text-slate-600" },
        ].map((k) => (
          <Card key={k.label} className="p-3.5">
            <div className="text-[11px] font-bold text-slate-500 uppercase">{k.label}</div>
            <div className={`text-2xl font-extrabold mt-1 ${k.tone}`}>{k.val}</div>
          </Card>
        ))}
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "dashboard", label: "Pricing Table & Approvals", icon: IndianRupee },
            { id: "calculator", label: "Profit Calculator", icon: Calculator },
            { id: "rules", label: "Category Margin Rules", icon: Sliders },
            { id: "reports", label: "Profit & Revenue Reports", icon: TrendingUp },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id as any)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold border transition-colors ${
                  subTab === t.id
                    ? "bg-[#102A56] text-white border-[#102A56]"
                    : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => bulkApproveMut.mutate()} disabled={bulkApproveMut.isPending}>
            <Check className="w-3.5 h-3.5" /> Bulk Approve (≥60%)
          </Button>
          <Button size="sm" onClick={() => bulkApplyMut.mutate()} disabled={bulkApplyMut.isPending}>
            <CheckCircle2 className="w-3.5 h-3.5" /> Apply Approved Prices Live
          </Button>
        </div>
      </div>

      {msg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800">{msg}</div>}
      {errMsg && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs font-bold text-amber-900 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" /> {errMsg}
        </div>
      )}

      {/* TAB 1: PRICING TABLE & APPROVALS */}
      {subTab === "dashboard" && (
        <Card className="p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => { setFilterType(f.id); setPage(1); }}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border ${
                    filterType === f.id ? "bg-[#2563EB] text-white border-[#2563EB]" : "bg-white text-slate-600 border-slate-200"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <input
              type="text"
              placeholder="Search SKU or product name..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs w-60"
            />
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 uppercase font-bold">
                <tr>
                  <th className="p-2.5">Product</th>
                  <th className="p-2.5">Cost / MRP / Current</th>
                  <th className="p-2.5">AI Tiers (Budget / Rec / Prem)</th>
                  <th className="p-2.5">Min Profitable &amp; Margin</th>
                  <th className="p-2.5">Stock / Conf.</th>
                  <th className="p-2.5">Status &amp; Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoading && (
                  <tr><td colSpan={6} className="p-6 text-center text-slate-400">Loading AI pricing analysis...</td></tr>
                )}
                {!isLoading && items.map((it) => {
                  const rec = it.recommendation;
                  const ed = editMap[it.product_id] || {};
                  return (
                    <tr key={it.product_id} className="hover:bg-slate-50/70 align-top">
                      <td className="p-2.5 max-w-[230px]">
                        <div className="flex items-start gap-2.5">
                          {it.image_url && (
                            <img
                              src={resolveMediaUrl(it.image_url) || it.image_url}
                              alt={it.name}
                              className="w-11 h-11 rounded-lg object-cover border shrink-0 bg-white"
                            />
                          )}
                          <div className="min-w-0">
                            <div className="font-mono text-[10px] text-slate-500">{it.sku}</div>
                            <div className="font-bold text-[#102A56] line-clamp-2">{it.name}</div>
                            <div className="text-[10px] text-slate-500">{it.category_name}</div>
                          </div>
                        </div>
                      </td>
                      <td className="p-2.5 whitespace-nowrap space-y-1">
                        <div>Cost: <strong>{it.cost_price ? `₹${it.cost_price}` : <span className="text-orange-600">Missing</span>}</strong></div>
                        <div>MRP: ₹{it.current_mrp}</div>
                        <div>Selling: <strong className={it.current_selling_price > 0 ? "text-[#102A56]" : "text-rose-600"}>₹{it.current_selling_price}</strong></div>
                      </td>
                      <td className="p-2.5 min-w-[210px]">
                        {rec ? (
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap gap-1">
                              {(["budget", "recommended", "premium"] as const).map((tier) => {
                                const val = tier === "budget" ? rec.budget_price : tier === "recommended" ? rec.recommended_price : rec.premium_price;
                                const active = rec.selected_tier === tier;
                                return (
                                  <button
                                    key={tier}
                                    type="button"
                                    onClick={() => editRecMut.mutate({ recId: rec.id, body: { selected_tier: tier } })}
                                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                                      active ? "bg-[#2563EB] text-white border-[#2563EB]" : "bg-white text-slate-700 border-slate-200 hover:bg-blue-50"
                                    }`}
                                  >
                                    {tier === "budget" ? "Bud" : tier === "recommended" ? "Rec" : "Prem"}: ₹{val}
                                  </button>
                                );
                              })}
                            </div>
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                placeholder={`Custom ₹${rec.selected_price}`}
                                value={ed.price ?? ""}
                                onChange={(e) => setEditMap({ ...editMap, [it.product_id]: { ...ed, price: e.target.value } })}
                                className="w-24 px-2 py-1 rounded-lg border border-slate-200 text-[11px]"
                              />
                              <input
                                type="number"
                                placeholder="Cost ₹"
                                value={ed.cost ?? ""}
                                onChange={(e) => setEditMap({ ...editMap, [it.product_id]: { ...ed, cost: e.target.value } })}
                                className="w-20 px-2 py-1 rounded-lg border border-slate-200 text-[11px]"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  editRecMut.mutate({
                                    recId: rec.id,
                                    body: {
                                      selected_price: ed.price ? Number(ed.price) : undefined,
                                      cost_price: ed.cost ? Number(ed.cost) : undefined,
                                    },
                                  })
                                }
                                className="px-2 py-1 rounded-lg bg-slate-800 text-white text-[10px] font-bold"
                              >
                                Save
                              </button>
                            </div>
                            <div className="text-[10px] text-slate-500">Comp: ₹{rec.competitor_price ?? "-"}</div>
                          </div>
                        ) : (
                          <span className="text-slate-400">Not analyzed yet</span>
                        )}
                      </td>
                      <td className="p-2.5 whitespace-nowrap space-y-1">
                        {rec?.profit_verified ? (
                          <>
                            <div className="text-emerald-700 font-bold">Profit: ₹{rec.expected_gross_profit} ({rec.expected_margin_pct}%)</div>
                            <div className="text-[10px] text-slate-600">Contrib: ₹{rec.expected_contribution_profit}</div>
                            <div className="text-[10px] text-slate-500">Min Floor: ₹{rec.min_profitable_price}</div>
                          </>
                        ) : (
                          <div className="text-[11px] text-amber-700 font-semibold">Unverified (Add Cost ₹)</div>
                        )}
                      </td>
                      <td className="p-2.5 whitespace-nowrap">
                        <div>Stock: <strong>{it.stock_quantity}</strong></div>
                        {rec && <div className="text-[11px] font-bold text-[#2563EB]">Conf: {rec.confidence_score}%</div>}
                      </td>
                      <td className="p-2.5 space-y-1.5">
                        <Badge tone={it.status === "Published" || it.status === "Approved" ? "green" : it.status === "Missing" || it.status === "Needs Review" ? "red" : "amber"}>
                          {it.status}
                        </Badge>
                        <div className="flex flex-wrap gap-1">
                          <button
                            type="button"
                            onClick={() => generateSingleMut.mutate(it.product_id)}
                            className="px-2 py-1 rounded-lg bg-purple-50 text-[#7C3AED] border border-purple-200 text-[10px] font-bold hover:bg-purple-100"
                            title="Generate / Regenerate AI Price"
                          >
                            <RefreshCw className="w-3 h-3 inline mr-0.5" /> AI
                          </button>
                          {rec && rec.status !== "applied" && (
                            <>
                              <button
                                type="button"
                                onClick={() => approveMut.mutate(rec.id)}
                                className="px-2 py-1 rounded-lg bg-emerald-600 text-white text-[10px] font-bold hover:bg-emerald-700"
                              >
                                <Check className="w-3 h-3 inline" /> Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => rejectMut.mutate(rec.id)}
                                className="px-2 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold"
                              >
                                <X className="w-3 h-3 inline" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>Showing page {page} ({overview?.total ?? 0} matching products)</span>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Prev</Button>
              <Button size="sm" variant="outline" disabled={items.length < 25} onClick={() => setPage((p) => p + 1)}>Next</Button>
            </div>
          </div>
        </Card>
      )}

      {/* TAB 2: INTELLIGENT PROFIT CALCULATOR */}
      {subTab === "calculator" && (
        <Card className="p-5 sm:p-6 max-w-3xl space-y-4">
          <h3 className="text-lg font-extrabold text-[#102A56] flex items-center gap-2">
            <Calculator className="w-5 h-5 text-[#2563EB]" /> Intelligent Product Profit &amp; Margin Calculator
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { k: "cost_price", l: "Purchase Cost (₹)" },
              { k: "selling_price", l: "Selling Price (₹)" },
              { k: "mrp", l: "Manufacturer MRP (₹)" },
              { k: "packaging_cost", l: "Packaging Cost (₹)" },
              { k: "other_variable_cost", l: "Other Variable Cost (₹)" },
              { k: "payment_fee_pct", l: "Payment Fee (%)" },
              { k: "shipping_subsidy", l: "Shipping Subsidy (₹)" },
              { k: "min_margin_pct", l: "Min Margin (%)" },
            ].map((f) => (
              <div key={f.k}>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">{f.l}</label>
                <input
                  type="number"
                  value={(calcForm as any)[f.k]}
                  onChange={(e) => setCalcForm({ ...calcForm, [f.k]: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-bold"
                />
              </div>
            ))}
          </div>
          <Button size="sm" onClick={() => calcMut.mutate()} disabled={calcMut.isPending}>
            Calculate Exact Profit &amp; Contribution
          </Button>
          {calcResult && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2">
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
                <div className="text-[11px] font-bold text-emerald-700">Gross Profit</div>
                <div className="text-xl font-extrabold text-emerald-900">
                  {calcResult.profit_verified ? `₹${calcResult.gross_profit} (${calcResult.gross_margin_pct}%)` : "Unverified"}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200">
                <div className="text-[11px] font-bold text-blue-700">Net Contribution Profit</div>
                <div className="text-xl font-extrabold text-[#102A56]">
                  {calcResult.profit_verified ? `₹${calcResult.contribution_profit} (${calcResult.contribution_margin_pct}%)` : "Unverified"}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200">
                <div className="text-[11px] font-bold text-amber-800">Min Profitable Price</div>
                <div className="text-xl font-extrabold text-amber-900">
                  {calcResult.min_profitable_price ? `₹${calcResult.min_profitable_price}` : "Need Cost"}
                </div>
              </div>
            </div>
          )}
        </Card>
      )}

      {/* TAB 3: CATEGORY MARGIN RULES */}
      {subTab === "rules" && (
        <Card className="p-5 space-y-3">
          <h3 className="text-lg font-extrabold text-[#102A56]">Category-Specific Margin &amp; Variable Cost Rules</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 uppercase font-bold">
                <tr>
                  <th className="p-2.5">Category</th>
                  <th className="p-2.5">Target Margin %</th>
                  <th className="p-2.5">Min Margin %</th>
                  <th className="p-2.5">Packaging (₹)</th>
                  <th className="p-2.5">Payment Fee %</th>
                  <th className="p-2.5">GST %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(configsData?.configs || []).map((c: any) => (
                  <tr key={c.category_slug}>
                    <td className="p-2.5 font-bold text-[#102A56]">{c.category_name}</td>
                    <td className="p-2.5 text-emerald-700 font-bold">{c.target_margin_pct}%</td>
                    <td className="p-2.5 text-amber-700 font-bold">{c.min_margin_pct}%</td>
                    <td className="p-2.5">₹{c.packaging_cost}</td>
                    <td className="p-2.5">{c.payment_fee_pct}%</td>
                    <td className="p-2.5">{c.default_gst_rate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* TAB 4: PROFIT & REVENUE REPORTS */}
      {subTab === "reports" && (
        <Card className="p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-lg font-extrabold text-[#102A56]">Inventory Valuation, Profit &amp; Revenue Reports</h3>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => downloadReport("csv")}>
                <Download className="w-3.5 h-3.5" /> Export Excel / CSV
              </Button>
              <Button size="sm" onClick={() => downloadReport("pdf")}>
                <FileText className="w-3.5 h-3.5" /> Export PDF Report
              </Button>
            </div>
          </div>

          {reportsData?.summary && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-xl bg-slate-50 border">
                <div className="text-[11px] font-bold text-slate-500">Inventory Value (At Cost)</div>
                <div className="text-lg font-extrabold text-[#102A56]">₹{Number(reportsData.summary.total_inventory_cost_value).toLocaleString("en-IN")}</div>
              </div>
              <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200">
                <div className="text-[11px] font-bold text-blue-700">Expected Revenue (From Stock)</div>
                <div className="text-lg font-extrabold text-[#102A56]">₹{Number(reportsData.summary.expected_sales_revenue_from_stock).toLocaleString("en-IN")}</div>
              </div>
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
                <div className="text-[11px] font-bold text-emerald-700">Expected Verified Gross Profit</div>
                <div className="text-lg font-extrabold text-emerald-900">₹{Number(reportsData.summary.expected_verified_gross_profit).toLocaleString("en-IN")}</div>
              </div>
              <div className="p-3.5 rounded-xl bg-purple-50 border border-purple-200">
                <div className="text-[11px] font-bold text-purple-700">Actual Recorded Sales Revenue</div>
                <div className="text-lg font-extrabold text-purple-900">₹{Number(reportsData.summary.actual_sales_revenue).toLocaleString("en-IN")}</div>
              </div>
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200">
                <div className="text-[11px] font-bold text-amber-800">Products Needing Price Revision</div>
                <div className="text-lg font-extrabold text-amber-900">{reportsData.summary.products_requiring_revision}</div>
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
