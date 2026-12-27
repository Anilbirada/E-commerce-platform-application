"use client";

import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Flame,
  Star,
  ArrowUp,
  ArrowDown,
  Trash2,
  Plus,
  CheckCircle2,
  AlertTriangle,
  Eye,
  Save,
  RefreshCw,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Badge, Button, Card, ErrorState, LoadingState } from "@/components/ui/DesignSystem";
import { ProductVisual } from "@/components/ui/ProductVisual";

export function AdminTrendingPanel() {
  const qc = useQueryClient();
  const [period, setPeriod] = useState<"today" | "week" | "month" | "all">("month");
  const [subTab, setSubTab] = useState<"action" | "curated" | "auto" | "preview">("action");
  const [actionPage, setActionPage] = useState(1);
  const [statusMsg, setStatusMsg] = useState("");
  const [errMsg, setErrMsg] = useState("");

  // Config form
  const [cfgForm, setCfgForm] = useState({
    mode: "hybrid",
    homepage_enabled: true,
    display_limit: 30,
    default_period: "month",
    section_title: "Trending Products",
    section_subtitle:
      "Discover popular products, customer favourites and the latest picks from ADHYA FANCY GENERAL STORE.",
  });

  // Add curated form
  const [curForm, setCurForm] = useState({
    product_id: "",
    priority: "10",
    is_featured: true,
    is_trending: true,
    start_date: "",
    end_date: "",
  });

  // Inline quick stock/price edits keyed by product_id
  const [quickEdits, setQuickEdits] = useState<Record<number, { stock: string; price: string }>>({});

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["admin-trending-overview", period, actionPage],
    queryFn: () =>
      apiFetch(`/admin/trending/overview?period=${period}&action_page=${actionPage}&action_page_size=20`),
  });

  const { data: previewData, refetch: refetchPreview } = useQuery({
    queryKey: ["admin-trending-preview", cfgForm.default_period, cfgForm.display_limit],
    queryFn: () =>
      apiFetch(`/trending-products?period=${cfgForm.default_period}&page=1&page_size=${cfgForm.display_limit}&in_stock_only=true`),
    enabled: subTab === "preview",
  });

  useEffect(() => {
    if (data?.config) {
      setCfgForm({
        mode: data.config.mode || "hybrid",
        homepage_enabled: data.config.homepage_enabled !== false,
        display_limit: Number(data.config.display_limit || 30),
        default_period: data.config.default_period || "month",
        section_title: data.config.section_title || "Trending Products",
        section_subtitle: data.config.section_subtitle || "",
      });
    }
  }, [data?.config]);

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ["admin-trending-overview"] });
    qc.invalidateQueries({ queryKey: ["admin-trending-preview"] });
    qc.invalidateQueries({ queryKey: ["trending-products-home"] });
    qc.invalidateQueries({ queryKey: ["trending-products-page"] });
    qc.invalidateQueries({ queryKey: ["products"] });
    qc.invalidateQueries({ queryKey: ["storefront-bff"] });
  };

  const saveConfig = useMutation({
    mutationFn: () =>
      apiFetch("/admin/trending/config", {
        method: "PATCH",
        body: JSON.stringify(cfgForm),
      }),
    onSuccess: () => {
      setErrMsg("");
      setStatusMsg("Trending configuration saved and published to storefront immediately.");
      invalidateAll();
    },
    onError: (e: any) => setErrMsg(e.message || "Failed to save config"),
  });

  const addCurated = useMutation({
    mutationFn: (payload: any) =>
      apiFetch("/admin/trending/curated", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setErrMsg("");
      setStatusMsg("Curated trending product saved.");
      setCurForm({ product_id: "", priority: "10", is_featured: true, is_trending: true, start_date: "", end_date: "" });
      invalidateAll();
    },
    onError: (e: any) => setErrMsg(e.message || "Failed to add curated product"),
  });

  const removeCurated = useMutation({
    mutationFn: (productId: number) =>
      apiFetch(`/admin/trending/curated/${productId}`, { method: "DELETE" }),
    onSuccess: () => {
      setStatusMsg("Removed from curated list.");
      invalidateAll();
    },
    onError: (e: any) => setErrMsg(e.message || "Failed to remove item"),
  });

  const reorderCurated = useMutation({
    mutationFn: (productIds: number[]) =>
      apiFetch("/admin/trending/curated/reorder", {
        method: "POST",
        body: JSON.stringify({ product_ids: productIds }),
      }),
    onSuccess: () => {
      setStatusMsg("Curated display order updated.");
      invalidateAll();
    },
    onError: (e: any) => setErrMsg(e.message || "Failed to reorder"),
  });

  const quickFixStock = useMutation({
    mutationFn: (payload: { product_id: number; quantity_on_hand: number; selling_price?: number }) =>
      apiFetch("/admin/trending/quick-fix-stock", {
        method: "POST",
        body: JSON.stringify({ ...payload, publish: true }),
      }),
    onSuccess: (res: any) => {
      setErrMsg("");
      setStatusMsg(`Updated Product #${res.product_id} (Stock: ${res.available_stock}, Price: ₹${res.selling_price}). Now live in Trending!`);
      invalidateAll();
    },
    onError: (e: any) => setErrMsg(e.message || "Failed to update stock/price"),
  });

  if (isLoading) return <LoadingState label="Loading Trending Products manager..." />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={() => refetch()} />;

  const summary = data?.summary || {};
  const curated: any[] = data?.curated || [];
  const autoRanked: any[] = data?.auto_ranked || [];
  const needingAction: any[] = data?.needing_action?.items || [];
  const needingTotal: number = data?.needing_action?.total || 0;

  const moveCurated = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= curated.length) return;
    const ids = curated.map((c) => c.product_id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    reorderCurated.mutate(ids);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold text-[#102A56] flex items-center gap-2">
            <Flame className="w-6 h-6 text-fuchsia-600" /> Homepage Management — Trending Products
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Control dynamic rankings, Admin-curated featured items, display limits (min 30 target), and resolve stock/price gaps.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value as any)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
          >
            <option value="today">Metrics: Today</option>
            <option value="week">Metrics: This Week</option>
            <option value="month">Metrics: This Month</option>
            <option value="all">Metrics: All Time</option>
          </select>
          <Button size="sm" variant="outline" onClick={() => refetch()}>
            <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? "animate-spin" : ""}`} /> Refresh
          </Button>
        </div>
      </div>

      {statusMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {statusMsg}
        </div>
      )}
      {errMsg && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" /> {errMsg}
        </div>
      )}

      {/* Eligibility KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <Card className="p-4">
          <div className="text-[11px] font-bold text-slate-500 uppercase">Published</div>
          <div className="text-2xl font-extrabold text-[#102A56]">{summary.total_published ?? 0}</div>
        </Card>
        <Card className="p-4">
          <div className="text-[11px] font-bold text-slate-500 uppercase">Verified Price</div>
          <div className="text-2xl font-extrabold text-blue-700">{summary.total_verified_price ?? 0}</div>
        </Card>
        <Card className="p-4">
          <div className="text-[11px] font-bold text-slate-500 uppercase">In Stock</div>
          <div className="text-2xl font-extrabold text-emerald-700">{summary.total_in_stock ?? 0}</div>
        </Card>
        <Card className={`p-4 border-2 ${(summary.total_eligible ?? 0) >= 30 ? "border-emerald-300 bg-emerald-50/40" : "border-amber-300 bg-amber-50/40"}`}>
          <div className="text-[11px] font-bold text-slate-600 uppercase">Eligible Trending</div>
          <div className="text-2xl font-extrabold text-[#102A56]">
            {summary.total_eligible ?? 0} <span className="text-xs font-semibold text-slate-500">/ {summary.target_minimum ?? 30} target</span>
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-[11px] font-bold text-slate-500 uppercase">Need Action</div>
          <div className="text-2xl font-extrabold text-amber-700">{summary.needs_admin_action ?? 0}</div>
        </Card>
      </div>

      {/* Homepage Section Settings */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-extrabold text-[#102A56]">Homepage Display Configuration</h3>
          <label className="inline-flex items-center gap-2 text-xs font-bold text-[#102A56] cursor-pointer">
            <input
              type="checkbox"
              checked={cfgForm.homepage_enabled}
              onChange={(e) => setCfgForm((f) => ({ ...f, homepage_enabled: e.target.checked }))}
              className="accent-fuchsia-700"
            />
            Visible on Homepage
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Ranking Mode</label>
            <select
              value={cfgForm.mode}
              onChange={(e) => setCfgForm((f) => ({ ...f, mode: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            >
              <option value="hybrid">Hybrid (Curated + Automatic)</option>
              <option value="auto">Automatic Only (Real Activity)</option>
              <option value="curated">Manually Curated Only</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Display Limit (Target ≥ 30)</label>
            <input
              type="number"
              min={1}
              max={60}
              value={cfgForm.display_limit}
              onChange={(e) => setCfgForm((f) => ({ ...f, display_limit: Math.max(1, Math.min(60, Number(e.target.value) || 30)) }))}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Default Time Period</label>
            <select
              value={cfgForm.default_period}
              onChange={(e) => setCfgForm((f) => ({ ...f, default_period: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            >
              <option value="today">Today</option>
              <option value="week">This Week</option>
              <option value="month">This Month</option>
              <option value="all">All Time</option>
            </select>
          </div>
          <div className="flex items-end">
            <Button
              size="sm"
              disabled={saveConfig.isPending}
              onClick={() => saveConfig.mutate()}
              className="w-full bg-gradient-to-r from-fuchsia-700 to-purple-700 text-white border-0"
            >
              <Save className="w-4 h-4" /> Save Settings
            </Button>
          </div>
        </div>
      </Card>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: "action", label: `Needs Stock / Price (${needingTotal})` },
          { id: "curated", label: `Admin Curated (${curated.length})` },
          { id: "auto", label: `Automatic Rankings (${autoRanked.length})` },
          { id: "preview", label: "Homepage Preview" },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setSubTab(t.id as any);
              if (t.id === "preview") refetchPreview();
            }}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
              subTab === t.id
                ? "bg-[#102A56] text-white shadow-sm"
                : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: PRODUCTS NEEDING STOCK / PRICE ACTION */}
      {subTab === "action" && (
        <Card className="p-5 space-y-4">
          <div>
            <h3 className="text-base font-extrabold text-[#102A56]">
              Products Requiring Inventory or Price Completion
            </h3>
            <p className="text-xs text-slate-500">
              Enter actual verified store stock (and price if missing) to automatically make products eligible for the Homepage Trending Products section.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3">ID / SKU</th>
                  <th className="py-2 pr-3">Product</th>
                  <th className="py-2 pr-3">Missing</th>
                  <th className="py-2 pr-3">Price (₹)</th>
                  <th className="py-2 pr-3">Stock Qty</th>
                  <th className="py-2">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {needingAction.map((item) => {
                  const edit = quickEdits[item.product_id] || {
                    stock: String(item.available_stock || ""),
                    price: item.selling_price > 0 ? String(item.selling_price) : "",
                  };
                  return (
                    <tr key={item.product_id}>
                      <td className="py-2.5 pr-3 font-mono text-slate-500">
                        #{item.product_id}
                        <div className="text-[10px]">{item.sku}</div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="font-bold text-[#102A56]">{item.name}</div>
                        <div className="text-[10px] text-slate-500">{item.category_name}</div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="flex flex-wrap gap-1">
                          {(item.reasons || []).map((r: string) => (
                            <Badge key={r} tone="amber">{r}</Badge>
                          ))}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <input
                          type="number"
                          min={1}
                          value={edit.price}
                          onChange={(e) =>
                            setQuickEdits((prev) => ({
                              ...prev,
                              [item.product_id]: { ...edit, price: e.target.value },
                            }))
                          }
                          placeholder="₹"
                          className="w-20 px-2 py-1 rounded-lg border border-slate-200"
                        />
                      </td>
                      <td className="py-2.5 pr-3">
                        <input
                          type="number"
                          min={0}
                          value={edit.stock}
                          onChange={(e) =>
                            setQuickEdits((prev) => ({
                              ...prev,
                              [item.product_id]: { ...edit, stock: e.target.value },
                            }))
                          }
                          placeholder="Qty"
                          className="w-20 px-2 py-1 rounded-lg border border-slate-200"
                        />
                      </td>
                      <td className="py-2.5">
                        <Button
                          size="sm"
                          disabled={quickFixStock.isPending || !edit.stock}
                          onClick={() =>
                            quickFixStock.mutate({
                              product_id: item.product_id,
                              quantity_on_hand: Number(edit.stock),
                              selling_price: edit.price ? Number(edit.price) : undefined,
                            })
                          }
                        >
                          Save
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {needingTotal > 20 && (
            <div className="flex items-center justify-between pt-2 text-xs">
              <span>Page {actionPage} of {Math.ceil(needingTotal / 20)}</span>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={actionPage <= 1} onClick={() => setActionPage((p) => p - 1)}>Prev</Button>
                <Button size="sm" variant="outline" disabled={actionPage * 20 >= needingTotal} onClick={() => setActionPage((p) => p + 1)}>Next</Button>
              </div>
            </div>
          )}
        </Card>
      )}

      {/* TAB 2: ADMIN CURATED */}
      {subTab === "curated" && (
        <div className="space-y-4">
          <Card className="p-5 space-y-3">
            <h3 className="text-sm font-extrabold text-[#102A56]">Add Product to Curated Trending / Featured</h3>
            <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5">
              <input
                type="number"
                placeholder="Product ID"
                value={curForm.product_id}
                onChange={(e) => setCurForm((f) => ({ ...f, product_id: e.target.value }))}
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
              <input
                type="number"
                placeholder="Priority (1=top)"
                value={curForm.priority}
                onChange={(e) => setCurForm((f) => ({ ...f, priority: e.target.value }))}
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
              <input
                type="datetime-local"
                value={curForm.start_date}
                onChange={(e) => setCurForm((f) => ({ ...f, start_date: e.target.value }))}
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs"
                title="Start date (optional)"
              />
              <input
                type="datetime-local"
                value={curForm.end_date}
                onChange={(e) => setCurForm((f) => ({ ...f, end_date: e.target.value }))}
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs"
                title="End date (optional)"
              />
              <label className="flex items-center gap-1.5 text-xs font-semibold px-2">
                <input
                  type="checkbox"
                  checked={curForm.is_featured}
                  onChange={(e) => setCurForm((f) => ({ ...f, is_featured: e.target.checked }))}
                />
                Featured
              </label>
              <Button
                size="sm"
                disabled={!curForm.product_id || addCurated.isPending}
                onClick={() =>
                  addCurated.mutate({
                    product_id: Number(curForm.product_id),
                    priority: Number(curForm.priority || 100),
                    is_featured: curForm.is_featured,
                    is_trending: curForm.is_trending,
                    start_date: curForm.start_date ? new Date(curForm.start_date).toISOString() : null,
                    end_date: curForm.end_date ? new Date(curForm.end_date).toISOString() : null,
                    is_active: true,
                  })
                }
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </Button>
            </div>
          </Card>

          <Card className="p-5">
            {curated.length === 0 ? (
              <p className="text-xs text-slate-500">
                No manually curated products yet. The storefront automatically uses the real activity ranking algorithm.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {curated.map((c, idx) => (
                  <div key={c.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-bold text-[#102A56]">
                        #{idx + 1} · {c.name} <span className="text-slate-400 font-mono">(#{c.product_id})</span>
                      </div>
                      <div className="text-slate-500">
                        Priority: {c.priority} · ₹{c.selling_price} · Stock: {c.available_stock} ·{" "}
                        {c.is_eligible ? "Eligible" : "Ineligible (check stock/price)"}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button size="sm" variant="outline" disabled={idx === 0} onClick={() => moveCurated(idx, -1)}>
                        <ArrowUp className="w-3.5 h-3.5" />
                      </Button>
                      <Button size="sm" variant="outline" disabled={idx === curated.length - 1} onClick={() => moveCurated(idx, 1)}>
                        <ArrowDown className="w-3.5 h-3.5" />
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => removeCurated.mutate(c.product_id)}>
                        <Trash2 className="w-3.5 h-3.5 text-red-600" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 3: AUTOMATIC TRENDING METRICS */}
      {subTab === "auto" && (
        <Card className="p-5 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3">Rank</th>
                <th className="py-2 pr-3">Product</th>
                <th className="py-2 pr-3">Price / Stock</th>
                <th className="py-2 pr-3">Units Sold</th>
                <th className="py-2 pr-3">Buyers</th>
                <th className="py-2 pr-3">Carts</th>
                <th className="py-2 pr-3">Wishlists</th>
                <th className="py-2 pr-3">Views</th>
                <th className="py-2 pr-3">Score</th>
                <th className="py-2">Curate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {autoRanked.map((p, idx) => (
                <tr key={p.product_id}>
                  <td className="py-2.5 pr-3 font-extrabold text-fuchsia-700">#{idx + 1}</td>
                  <td className="py-2.5 pr-3">
                    <div className="font-bold text-[#102A56]">{p.name}</div>
                    <div className="text-[10px] text-slate-500">{p.sku} · {p.category_name}</div>
                  </td>
                  <td className="py-2.5 pr-3">₹{p.selling_price} · {p.available_stock} qty</td>
                  <td className="py-2.5 pr-3 font-bold">{p.metrics?.completed_units ?? 0}</td>
                  <td className="py-2.5 pr-3">{p.metrics?.unique_buyers ?? 0}</td>
                  <td className="py-2.5 pr-3">{p.metrics?.cart_adds ?? 0}</td>
                  <td className="py-2.5 pr-3">{p.metrics?.wishlist_count ?? 0}</td>
                  <td className="py-2.5 pr-3">{p.metrics?.view_count ?? 0}</td>
                  <td className="py-2.5 pr-3 font-extrabold text-blue-700">{p.metrics?.trending_score ?? 0}</td>
                  <td className="py-2.5">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        addCurated.mutate({
                          product_id: p.product_id,
                          priority: (curated.length + 1) * 10,
                          is_featured: true,
                          is_trending: true,
                          is_active: true,
                        })
                      }
                    >
                      <Star className="w-3.5 h-3.5" /> Pin
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {/* TAB 4: HOMEPAGE PREVIEW */}
      {subTab === "preview" && (
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-extrabold text-[#102A56] flex items-center gap-2">
              <Eye className="w-4 h-4 text-fuchsia-700" /> Live Homepage Placement Preview
            </h3>
            <span className="text-xs font-semibold text-slate-500">
              Showing {previewData?.items?.length || 0} eligible products
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
            {(previewData?.items || []).map((p: any, idx: number) => (
              <div key={p.id} className="rounded-2xl border border-slate-200 p-2.5 bg-white space-y-1.5">
                <div className="aspect-square rounded-xl overflow-hidden bg-slate-50">
                  <ProductVisual imageUrl={p.images?.[0]?.url} productName={p.name} />
                </div>
                <div className="text-[10px] font-bold text-fuchsia-700">
                  #{idx + 1} · {p.trending_meta?.source === "curated" ? "Curated" : "Auto"}
                </div>
                <div className="text-xs font-bold text-[#102A56] line-clamp-2">{p.name}</div>
                <div className="text-xs font-extrabold text-emerald-700">
                  ₹{Number(p.selling_price).toLocaleString("en-IN")} · {p.available_stock} in stock
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
