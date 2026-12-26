"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, Download, Upload, Plus, Check, Shield, HeartPulse, Ticket, Factory, Tag, IndianRupee, Package } from "lucide-react";
import { apiFetch, API_BASE } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { Badge, Button, Card } from "@/components/ui/DesignSystem";

export function OrderItemFulfilmentCard({
  order,
  onUpdated,
}: {
  order: any;
  onUpdated: () => void;
}) {
  const [msg, setMsg] = useState("");
  const [edits, setEdits] = useState<Record<number, { status: string; packed: string; shipped: string; delivered: string; cancelled: string }>>({});

  const updateItem = useMutation({
    mutationFn: ({ itemId, payload }: { itemId: number; payload: any }) =>
      apiFetch(`/admin/orders/${order.id}/items/${itemId}/status`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    onSuccess: (res: any) => {
      setMsg(`Item #${res.item_id} updated to ${res.item_status} (Order: ${res.order_status})`);
      onUpdated();
    },
    onError: (e: any) => setMsg(e.message || "Update failed"),
  });

  const generateInv = useMutation({
    mutationFn: () => apiFetch(`/admin/invoices/generate/${order.id}`, { method: "POST" }),
    onSuccess: (res: any) => {
      setMsg(`Invoice ${res.invoice_number} ready.`);
      onUpdated();
    },
    onError: (e: any) => setMsg(e.message || "Invoice generation failed"),
  });

  return (
    <div className="mt-4 pt-4 border-t border-slate-100 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-extrabold uppercase tracking-wider text-[#102A56]">
          Item-Level Fulfilment &amp; Invoice
        </div>
        <Button size="sm" variant="outline" onClick={() => generateInv.mutate()} disabled={generateInv.isPending}>
          <FileText className="w-3.5 h-3.5" /> Generate Invoice
        </Button>
      </div>
      {msg && <div className="text-xs font-semibold text-[#2563EB] bg-blue-50 px-3 py-1.5 rounded-lg">{msg}</div>}
      <div className="space-y-2">
        {(order.items || []).map((it: any) => {
          const cur = edits[it.id] || {
            status: it.item_status || "pending",
            packed: String(it.packed_qty ?? 0),
            shipped: String(it.shipped_qty ?? 0),
            delivered: String(it.delivered_qty ?? 0),
            cancelled: String(it.cancelled_qty ?? 0),
          };
          return (
            <div key={it.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-[#102A56]">{it.product_name}</span>
                  <span className="text-slate-500 ml-2">SKU: {it.sku} · Ordered: {it.quantity}</span>
                </div>
                <Badge tone={it.item_status === "delivered" ? "green" : it.item_status === "cancelled" ? "red" : "blue"}>
                  {it.item_status || "pending"}
                </Badge>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={cur.status}
                  onChange={(e) => setEdits({ ...edits, [it.id]: { ...cur, status: e.target.value } })}
                  className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold"
                >
                  {["pending", "confirmed", "processing", "packed", "shipped", "out_for_delivery", "delivered", "cancelled", "returned"].map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
                <label className="flex items-center gap-1">
                  Packed:
                  <input type="number" min={0} max={it.quantity} value={cur.packed} onChange={(e) => setEdits({ ...edits, [it.id]: { ...cur, packed: e.target.value } })} className="w-12 px-1.5 py-1 rounded border border-slate-200 bg-white" />
                </label>
                <label className="flex items-center gap-1">
                  Shipped:
                  <input type="number" min={0} max={it.quantity} value={cur.shipped} onChange={(e) => setEdits({ ...edits, [it.id]: { ...cur, shipped: e.target.value } })} className="w-12 px-1.5 py-1 rounded border border-slate-200 bg-white" />
                </label>
                <label className="flex items-center gap-1">
                  Delivered:
                  <input type="number" min={0} max={it.quantity} value={cur.delivered} onChange={(e) => setEdits({ ...edits, [it.id]: { ...cur, delivered: e.target.value } })} className="w-12 px-1.5 py-1 rounded border border-slate-200 bg-white" />
                </label>
                <label className="flex items-center gap-1">
                  Cancelled:
                  <input type="number" min={0} max={it.quantity} value={cur.cancelled} onChange={(e) => setEdits({ ...edits, [it.id]: { ...cur, cancelled: e.target.value } })} className="w-12 px-1.5 py-1 rounded border border-slate-200 bg-white" />
                </label>
                <Button
                  size="sm"
                  onClick={() =>
                    updateItem.mutate({
                      itemId: it.id,
                      payload: {
                        item_status: cur.status,
                        packed_qty: Number(cur.packed || 0),
                        shipped_qty: Number(cur.shipped || 0),
                        delivered_qty: Number(cur.delivered || 0),
                        cancelled_qty: Number(cur.cancelled || 0),
                      },
                    })
                  }
                >
                  Save Item
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function InvoicesPanel() {
  const qc = useQueryClient();
  const { accessToken } = useAuthStore();
  const [q, setQ] = useState("");
  const [orderIdInput, setOrderIdInput] = useState("");
  const [msg, setMsg] = useState("");

  const { data } = useQuery({
    queryKey: ["admin-invoices", q],
    queryFn: () => apiFetch(`/admin/invoices${q ? `?q=${encodeURIComponent(q)}` : ""}`),
  });

  const genMut = useMutation({
    mutationFn: (oid: number) => apiFetch(`/admin/invoices/generate/${oid}`, { method: "POST" }),
    onSuccess: (res: any) => {
      setMsg(`Invoice ${res.invoice_number} generated.`);
      setOrderIdInput("");
      qc.invalidateQueries({ queryKey: ["admin-invoices"] });
    },
    onError: (e: any) => setMsg(e.message || "Error generating invoice"),
  });

  const creditMut = useMutation({
    mutationFn: (id: number) => apiFetch(`/admin/invoices/${id}/credit-note`, { method: "POST" }),
    onSuccess: (res: any) => {
      setMsg(`Credit Note ${res.credit_note_number} issued.`);
      qc.invalidateQueries({ queryKey: ["admin-invoices"] });
    },
  });

  const downloadPdf = async (id: number, invNum: string) => {
    const res = await fetch(`${API_BASE}/admin/invoices/${id}/pdf`, {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${invNum}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Card className="p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-[#102A56]">Invoice Generation &amp; Billing Management</h2>
          <p className="text-xs text-slate-500">Immutable tax invoices for Adhya Fancy General Store (#108, Pillappa Building, Yaranadahalli)</p>
        </div>
        <div className="flex items-center gap-2">
          <input
            placeholder="Order ID..."
            value={orderIdInput}
            onChange={(e) => setOrderIdInput(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 text-sm w-32"
          />
          <Button size="sm" onClick={() => orderIdInput && genMut.mutate(Number(orderIdInput))}>
            <Plus className="w-4 h-4" /> Generate
          </Button>
        </div>
      </div>
      <input
        placeholder="Search by invoice number (e.g. INV-2026)..."
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className="w-full max-w-md px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
      />
      {msg && <div className="text-xs font-bold text-[#2563EB] bg-blue-50 px-3 py-2 rounded-xl">{msg}</div>}
      <div className="overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs font-bold uppercase text-slate-500">
            <tr>
              <th className="p-3">Invoice #</th>
              <th className="p-3">Order ID</th>
              <th className="p-3">Type</th>
              <th className="p-3">Taxable</th>
              <th className="p-3">GST (CGST+SGST)</th>
              <th className="p-3">Total</th>
              <th className="p-3">Status</th>
              <th className="p-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(data?.invoices || []).map((inv: any) => (
              <tr key={inv.id}>
                <td className="p-3 font-bold text-[#102A56]">{inv.invoice_number}</td>
                <td className="p-3">#{inv.order_id}</td>
                <td className="p-3 capitalize">{inv.invoice_type}</td>
                <td className="p-3">₹{Number(inv.taxable_amount).toLocaleString("en-IN")}</td>
                <td className="p-3">₹{(Number(inv.cgst_amount) + Number(inv.sgst_amount)).toLocaleString("en-IN")}</td>
                <td className="p-3 font-bold">₹{Number(inv.total_amount).toLocaleString("en-IN")}</td>
                <td className="p-3">
                  <Badge tone={inv.status === "issued" ? "green" : "amber"}>{inv.status}</Badge>
                  {inv.credit_note_number && <div className="text-[11px] text-slate-500">{inv.credit_note_number}</div>}
                </td>
                <td className="p-3 flex items-center gap-2">
                  <Button size="sm" variant="outline" onClick={() => downloadPdf(inv.id, inv.invoice_number)}>
                    <Download className="w-3.5 h-3.5" /> PDF
                  </Button>
                  {inv.status === "issued" && (
                    <Button size="sm" variant="outline" onClick={() => creditMut.mutate(inv.id)}>
                      Credit Note
                    </Button>
                  )}
                </td>
              </tr>
            ))}
            {(data?.invoices || []).length === 0 && (
              <tr><td colSpan={8} className="p-6 text-center text-slate-500">No invoices generated yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export function PricingManagerPanel() {
  const qc = useQueryClient();
  const { accessToken } = useAuthStore();
  const [filterMode, setFilterMode] = useState<"all" | "pending" | "priced">("all");
  const [search, setSearch] = useState("");
  const [edits, setEdits] = useState<Record<number, { mrp?: string; retail?: string; wholesale?: string }>>({});
  const [preview, setPreview] = useState<any>(null);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvPreview, setCsvPreview] = useState<any>(null);
  const [msg, setMsg] = useState("");
  const [errMsg, setErrMsg] = useState("");

  const { data: prods } = useQuery({
    queryKey: ["cm-products-pricing"],
    queryFn: () => apiFetch("/catalogue-manager/products"),
  });

  const { data: historyData } = useQuery({
    queryKey: ["admin-price-history"],
    queryFn: () => apiFetch("/admin/price-history?limit=30"),
  });

  const allItems: any[] = prods?.items || [];
  const pendingCount = allItems.filter((p) => Number(p.shop_selling_price || 0) <= 0).length;
  const filteredItems = allItems.filter((p) => {
    const sp = Number(p.shop_selling_price || 0);
    if (filterMode === "pending" && sp > 0) return false;
    if (filterMode === "priced" && sp <= 0) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (p.name || "").toLowerCase().includes(q) || (p.sku || "").toLowerCase().includes(q);
    }
    return true;
  });

  const editedEntries = Object.entries(edits).filter(([, v]) => v.retail && Number(v.retail) > 0);

  const mut = useMutation({
    mutationFn: (confirm: boolean) =>
      apiFetch("/admin/pricing/bulk-update", {
        method: "POST",
        body: JSON.stringify({
          confirm,
          publish_priced: true,
          items: editedEntries.map(([pid, v]) => ({
            product_id: Number(pid),
            mrp: v.mrp ? Number(v.mrp) : undefined,
            selling_price: Number(v.retail),
            wholesale_price: v.wholesale ? Number(v.wholesale) : undefined,
          })),
        }),
      }),
    onSuccess: (res: any) => {
      setErrMsg("");
      if (res.confirmed) {
        setMsg(`Updated ${res.affected_count} product price(s), published priced drafts, and refreshed live storefront.`);
        setPreview(null);
        setEdits({});
        qc.invalidateQueries({ queryKey: ["cm-products-pricing"] });
        qc.invalidateQueries({ queryKey: ["admin-price-history"] });
        qc.invalidateQueries({ queryKey: ["products"] });
        qc.invalidateQueries({ queryKey: ["storefront-bff"] });
      } else {
        setPreview(res);
      }
    },
    onError: (e: any) => setErrMsg(e.message || "Price update failed"),
  });

  const csvMut = useMutation({
    mutationFn: async (confirm: boolean) => {
      if (!csvFile) throw new Error("Choose a CSV file first.");
      const formData = new FormData();
      formData.append("file", csvFile);
      const res = await fetch(`${API_BASE}/admin/pricing/import-csv?confirm=${confirm ? "true" : "false"}&publish_priced=true`, {
        method: "POST",
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
        body: formData,
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.detail || "CSV import failed");
      return body;
    },
    onSuccess: (res: any) => {
      setErrMsg("");
      if (res.confirmed) {
        setMsg(`CSV Applied: ${res.affected_count} product(s) updated live (${res.error_count} row error(s)).`);
        setCsvPreview(null);
        setCsvFile(null);
        qc.invalidateQueries({ queryKey: ["cm-products-pricing"] });
        qc.invalidateQueries({ queryKey: ["admin-price-history"] });
        qc.invalidateQueries({ queryKey: ["products"] });
        qc.invalidateQueries({ queryKey: ["storefront-bff"] });
      } else {
        setCsvPreview(res);
      }
    },
    onError: (e: any) => setErrMsg(e.message || "CSV import failed"),
  });

  const downloadCsv = async (pendingOnly: boolean) => {
    try {
      const res = await fetch(`${API_BASE}/admin/pricing/export-csv?price_pending_only=${pendingOnly ? "true" : "false"}`, {
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      });
      if (!res.ok) throw new Error("Failed to export pricing CSV");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = pendingOnly ? "adhya_price_pending.csv" : "adhya_product_pricing.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e: any) {
      setErrMsg(e.message || "Export failed");
    }
  };

  return (
    <Card className="p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-[#102A56] flex items-center gap-2">
            <IndianRupee className="w-5 h-5 text-[#2563EB]" /> Individual &amp; Bulk Product Pricing Management
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {allItems.length} total products • <strong className="text-amber-600">{pendingCount} price pending</strong> • All confirmed changes sync immediately to the live storefront.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => downloadCsv(false)}>
            <Download className="w-3.5 h-3.5" /> Export All Pricing CSV
          </Button>
          <Button size="sm" variant="outline" onClick={() => downloadCsv(true)}>
            <Download className="w-3.5 h-3.5" /> Export Price-Pending ({pendingCount})
          </Button>
        </div>
      </div>

      {/* CSV Bulk Upload */}
      <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="text-xs font-extrabold text-[#102A56] flex items-center gap-1.5">
            <Upload className="w-4 h-4 text-[#7C3AED]" /> Bulk Price Import via CSV (Preview → Confirm)
          </div>
          <p className="text-[11px] text-slate-500">
            Fill <code>new_selling_price</code> (and optional <code>new_mrp</code>, <code>new_wholesale_price</code>) in the exported sheet, then upload.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => {
              setCsvFile(e.target.files?.[0] || null);
              setCsvPreview(null);
            }}
            className="text-xs"
          />
          <Button size="sm" variant="outline" disabled={!csvFile || csvMut.isPending} onClick={() => csvMut.mutate(false)}>
            Preview CSV
          </Button>
          {csvPreview && csvPreview.affected_count > 0 && (
            <Button size="sm" disabled={csvMut.isPending} onClick={() => csvMut.mutate(true)}>
              <Check className="w-3.5 h-3.5" /> Confirm {csvPreview.affected_count} CSV Prices
            </Button>
          )}
        </div>
      </div>

      {csvPreview && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs space-y-1">
          <div className="font-bold text-amber-900">
            CSV Preview: {csvPreview.affected_count} valid update(s), {csvPreview.skipped_count} skipped, {csvPreview.error_count} error(s).
          </div>
          {(csvPreview.errors || []).slice(0, 5).map((e: any, idx: number) => (
            <div key={idx} className="text-red-700">Row {e.row} ({e.sku}): {e.error}</div>
          ))}
        </div>
      )}

      {msg && <div className="text-xs font-bold text-[#16A34A] bg-emerald-50 px-3 py-2 rounded-xl">{msg}</div>}
      {errMsg && <div className="text-xs font-bold text-red-700 bg-red-50 px-3 py-2 rounded-xl">{errMsg}</div>}

      {/* Filter & Inline Multi-Row Quick Editor */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1.5">
          {(["all", "pending", "priced"] as const).map((m) => (
            <button
              key={m}
              onClick={() => setFilterMode(m)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                filterMode === m ? "bg-[#102A56] text-white border-[#102A56]" : "bg-white text-slate-600 border-slate-200"
              }`}
            >
              {m === "all" ? `All (${allItems.length})` : m === "pending" ? `Price Pending (${pendingCount})` : `Priced (${allItems.length - pendingCount})`}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            placeholder="Search SKU or product name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs w-60"
          />
          <Button size="sm" variant="outline" disabled={editedEntries.length === 0 || mut.isPending} onClick={() => mut.mutate(false)}>
            Preview ({editedEntries.length})
          </Button>
          {preview && (
            <Button size="sm" disabled={mut.isPending} onClick={() => mut.mutate(true)}>
              <Check className="w-4 h-4" /> Confirm &amp; Publish ({preview.affected_count})
            </Button>
          )}
        </div>
      </div>

      {preview && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs">
          <strong>Batch Preview ({preview.affected_count} item(s)):</strong>{" "}
          {(preview.changes || []).map((c: any) => `${c.sku}: ₹${c.old_selling_price} → ₹${c.new_selling_price}`).join(" | ")}
        </div>
      )}

      <div className="overflow-x-auto max-h-[420px] border border-slate-200 rounded-xl">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 text-slate-600 uppercase font-bold sticky top-0">
            <tr>
              <th className="p-2.5">SKU &amp; Product</th>
              <th className="p-2.5">Current (MRP / Retail)</th>
              <th className="p-2.5">New MRP (₹)</th>
              <th className="p-2.5">New Retail (₹)</th>
              <th className="p-2.5">Wholesale (₹)</th>
              <th className="p-2.5">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredItems.slice(0, 80).map((p: any) => {
              const e = edits[p.id] || {};
              return (
                <tr key={p.id} className="hover:bg-slate-50/70">
                  <td className="p-2.5">
                    <div className="font-mono text-[11px] text-slate-500">{p.sku}</div>
                    <div className="font-semibold text-[#102A56] line-clamp-1">{p.name}</div>
                  </td>
                  <td className="p-2.5 whitespace-nowrap">
                    ₹{Number(p.mrp || 0)} / <strong>₹{Number(p.shop_selling_price || 0)}</strong>
                  </td>
                  <td className="p-2.5">
                    <input
                      type="number"
                      min="0"
                      placeholder={String(p.mrp || "")}
                      value={e.mrp ?? ""}
                      onChange={(ev) => setEdits({ ...edits, [p.id]: { ...e, mrp: ev.target.value } })}
                      className="w-24 px-2 py-1 rounded-lg border border-slate-200 text-xs"
                    />
                  </td>
                  <td className="p-2.5">
                    <input
                      type="number"
                      min="1"
                      placeholder={String(p.shop_selling_price || "Set ₹")}
                      value={e.retail ?? ""}
                      onChange={(ev) => setEdits({ ...edits, [p.id]: { ...e, retail: ev.target.value } })}
                      className="w-24 px-2 py-1 rounded-lg border border-blue-200 text-xs font-bold"
                    />
                  </td>
                  <td className="p-2.5">
                    <input
                      type="number"
                      min="0"
                      placeholder="Optional"
                      value={e.wholesale ?? ""}
                      onChange={(ev) => setEdits({ ...edits, [p.id]: { ...e, wholesale: ev.target.value } })}
                      className="w-24 px-2 py-1 rounded-lg border border-slate-200 text-xs"
                    />
                  </td>
                  <td className="p-2.5">
                    <Badge tone={Number(p.shop_selling_price || 0) > 0 ? "green" : "amber"}>
                      {Number(p.shop_selling_price || 0) > 0 ? p.publication_status : "price pending"}
                    </Badge>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="pt-4 border-t border-slate-100 space-y-2">
        <h3 className="text-sm font-extrabold text-[#102A56]">Recent Price Change History</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-500 uppercase font-bold">
              <tr>
                <th className="p-2.5">Product</th>
                <th className="p-2.5">Old Price</th>
                <th className="p-2.5">New Price</th>
                <th className="p-2.5">Difference</th>
                <th className="p-2.5">Reason / Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(historyData?.history || []).map((h: any) => (
                <tr key={h.id}>
                  <td className="p-2.5 font-semibold text-[#102A56]">{h.product_name || `#${h.product_id}`} {h.sku ? `(${h.sku})` : ""}</td>
                  <td className="p-2.5">₹{Number(h.old_price ?? 0).toFixed(2)}</td>
                  <td className="p-2.5 font-bold text-[#2563EB]">₹{Number(h.new_price ?? 0).toFixed(2)}</td>
                  <td className={`p-2.5 font-bold ${Number(h.price_difference) < 0 ? "text-emerald-600" : "text-amber-600"}`}>
                    {Number(h.price_difference) >= 0 ? "+" : ""}₹{Number(h.price_difference ?? 0).toFixed(2)}
                  </td>
                  <td className="p-2.5 text-slate-500">{h.source_name || "Admin Update"}</td>
                </tr>
              ))}
              {(historyData?.history || []).length === 0 && (
                <tr><td colSpan={5} className="p-4 text-center text-slate-400">No price changes recorded yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </Card>
  );
}

export function BulkInventoryPanel({ items }: { items: any[] }) {
  const qc = useQueryClient();
  const { accessToken } = useAuthStore();
  const [search, setSearch] = useState("");
  const [stockFilter, setStockFilter] = useState<"all" | "zero" | "low">("all");
  const [edits, setEdits] = useState<Record<number, { qty?: string; reorder?: string }>>({});
  const [quickAction, setQuickAction] = useState<{ item: any; mode: "add" | "remove" } | null>(null);
  const [quickQty, setQuickQty] = useState("10");
  const [quickReason, setQuickReason] = useState("");
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvPreview, setCsvPreview] = useState<any>(null);
  const [msg, setMsg] = useState("");
  const [errMsg, setErrMsg] = useState("");

  const { data: moveData } = useQuery({
    queryKey: ["admin-inv-movements"],
    queryFn: () => apiFetch("/inventory/movements?limit=40"),
  });

  const filtered = items.filter((i) => {
    if (stockFilter === "zero" && i.quantity_available > 0) return false;
    if (stockFilter === "low" && i.quantity_available > (i.reorder_level ?? 5)) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (i.product_name || "").toLowerCase().includes(q) || (i.sku || "").toLowerCase().includes(q);
    }
    return true;
  });

  const pendingEdits = Object.entries(edits).filter(([, v]) => v.qty !== undefined && v.qty !== "");

  const adjustMut = useMutation({
    mutationFn: ({ inventory_id, delta, reason }: { inventory_id: number; delta: number; reason: string }) =>
      apiFetch("/inventory/adjust", {
        method: "POST",
        body: JSON.stringify({
          inventory_id,
          quantity_delta: delta,
          movement_type: delta > 0 ? "purchase_in" : "adjustment",
          note: reason || (delta > 0 ? "Stock added by Admin" : "Stock removed by Admin"),
        }),
      }),
    onSuccess: (res: any) => {
      setErrMsg("");
      setMsg(`Stock updated! New On-Hand: ${res.quantity_on_hand}, Available: ${res.quantity_available}.`);
      setQuickAction(null);
      setQuickQty("10");
      setQuickReason("");
      qc.invalidateQueries({ queryKey: ["admin-inv"] });
      qc.invalidateQueries({ queryKey: ["admin-inv-movements"] });
      qc.invalidateQueries({ queryKey: ["products"] });
      qc.invalidateQueries({ queryKey: ["storefront-bff"] });
    },
    onError: (e: any) => setErrMsg(e.message || "Stock adjustment failed"),
  });

  const bulkMut = useMutation({
    mutationFn: () =>
      apiFetch("/inventory/bulk-adjust", {
        method: "POST",
        body: JSON.stringify({
          items: pendingEdits.map(([invId, v]) => ({
            inventory_id: Number(invId),
            set_quantity: Number(v.qty),
            reorder_level: v.reorder ? Number(v.reorder) : undefined,
            note: "Admin bulk stock update",
          })),
        }),
      }),
    onSuccess: (res: any) => {
      setErrMsg("");
      setMsg(`Updated stock for ${res.updated_count} item(s). Customer availability synced live.`);
      setEdits({});
      qc.invalidateQueries({ queryKey: ["admin-inv"] });
      qc.invalidateQueries({ queryKey: ["admin-inv-movements"] });
      qc.invalidateQueries({ queryKey: ["products"] });
      qc.invalidateQueries({ queryKey: ["storefront-bff"] });
    },
    onError: (e: any) => setErrMsg(e.message || "Bulk stock update failed"),
  });

  const csvMut = useMutation({
    mutationFn: async (confirm: boolean) => {
      if (!csvFile) throw new Error("Choose an inventory CSV file first.");
      const fd = new FormData();
      fd.append("file", csvFile);
      const res = await fetch(`${API_BASE}/inventory/import-csv?confirm=${confirm ? "true" : "false"}`, {
        method: "POST",
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
        body: fd,
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.detail || "Inventory CSV import failed");
      return body;
    },
    onSuccess: (res: any) => {
      setErrMsg("");
      if (res.confirmed) {
        setMsg(`CSV Stock Applied: ${res.affected_count} item(s) updated live (${res.error_count} error(s)).`);
        setCsvPreview(null);
        setCsvFile(null);
        qc.invalidateQueries({ queryKey: ["admin-inv"] });
        qc.invalidateQueries({ queryKey: ["admin-inv-movements"] });
        qc.invalidateQueries({ queryKey: ["products"] });
      } else {
        setCsvPreview(res);
      }
    },
    onError: (e: any) => setErrMsg(e.message || "CSV import failed"),
  });

  const downloadStockCsv = async () => {
    try {
      const res = await fetch(`${API_BASE}/inventory/export-csv`, {
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      });
      if (!res.ok) throw new Error("Failed to export inventory CSV");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "adhya_inventory_report.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e: any) {
      setErrMsg(e.message || "Export failed");
    }
  };

  const zeroCount = items.filter((i) => i.quantity_available <= 0).length;

  return (
    <Card className="p-4 sm:p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-bold text-brand-navy flex items-center gap-2 text-base sm:text-lg">
            <Package className="w-5 h-5 text-[#2563EB]" /> Inventory &amp; Stock Management ({items.length} SKUs)
          </h2>
          <p className="text-xs text-slate-500">
            {zeroCount} out-of-stock SKUs • Atomic row locking active (oversell protected).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={downloadStockCsv}>
            <Download className="w-3.5 h-3.5" /> Export Stock CSV
          </Button>
          <Button size="sm" disabled={pendingEdits.length === 0 || bulkMut.isPending} onClick={() => bulkMut.mutate()}>
            <Check className="w-3.5 h-3.5" /> Save Bulk ({pendingEdits.length})
          </Button>
        </div>
      </div>

      {/* Quick Add / Remove Stock Modal Bar */}
      {quickAction && (
        <div className={`p-4 rounded-2xl border space-y-3 ${quickAction.mode === "add" ? "bg-emerald-50 border-emerald-200" : "bg-rose-50 border-rose-200"}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs sm:text-sm font-extrabold text-[#102A56]">
              {quickAction.mode === "add" ? "+ Add Stock" : "- Remove Stock"} — {quickAction.item.product_name} ({quickAction.item.sku})
            </div>
            <button type="button" onClick={() => setQuickAction(null)} className="text-xs font-bold text-slate-500 hover:text-slate-800">Cancel</button>
          </div>
          <div className="text-xs text-slate-600">
            Current On-Hand: <strong>{quickAction.item.quantity_on_hand}</strong> • Available: <strong>{quickAction.item.quantity_available}</strong>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="number"
              min="1"
              placeholder="Quantity"
              value={quickQty}
              onChange={(e) => setQuickQty(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-bold"
            />
            <input
              type="text"
              placeholder={quickAction.mode === "add" ? "Reason (e.g. Supplier delivery)" : "Reason (e.g. Damaged products)"}
              value={quickReason}
              onChange={(e) => setQuickReason(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
            />
            <Button
              size="sm"
              disabled={!quickQty || Number(quickQty) <= 0 || adjustMut.isPending}
              onClick={() =>
                adjustMut.mutate({
                  inventory_id: quickAction.item.inventory_id,
                  delta: quickAction.mode === "add" ? Math.abs(Number(quickQty)) : -Math.abs(Number(quickQty)),
                  reason: quickReason,
                })
              }
            >
              Confirm {quickAction.mode === "add" ? `+${quickQty}` : `-${quickQty}`}
            </Button>
          </div>
        </div>
      )}

      {/* CSV Bulk Stock Import */}
      <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs">
          <div className="font-extrabold text-[#102A56] flex items-center gap-1.5">
            <Upload className="w-4 h-4 text-[#2563EB]" /> Bulk Stock CSV Import (Preview → Confirm)
          </div>
          <p className="text-[11px] text-slate-500">Fill <code>new_on_hand</code> or <code>quantity_delta</code> and <code>reason</code> in exported CSV.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input type="file" accept=".csv,text/csv" onChange={(e) => { setCsvFile(e.target.files?.[0] || null); setCsvPreview(null); }} className="text-xs max-w-[200px]" />
          <Button size="sm" variant="outline" disabled={!csvFile || csvMut.isPending} onClick={() => csvMut.mutate(false)}>Preview CSV</Button>
          {csvPreview && csvPreview.affected_count > 0 && (
            <Button size="sm" disabled={csvMut.isPending} onClick={() => csvMut.mutate(true)}>Confirm ({csvPreview.affected_count})</Button>
          )}
        </div>
      </div>

      {csvPreview && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs space-y-1">
          <div className="font-bold text-amber-900">CSV Preview: {csvPreview.affected_count} update(s), {csvPreview.skipped_count} skipped, {csvPreview.error_count} error(s).</div>
          {(csvPreview.errors || []).slice(0, 5).map((e: any, idx: number) => (
            <div key={idx} className="text-red-700">Row {e.row} ({e.sku}): {e.error}</div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1">
          {(["all", "zero", "low"] as const).map((f) => (
            <button
              key={f}
              onClick={() => setStockFilter(f)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border ${
                stockFilter === f ? "bg-[#102A56] text-white border-[#102A56]" : "bg-white text-slate-600 border-slate-200"
              }`}
            >
              {f === "all" ? "All" : f === "zero" ? `Out (${zeroCount})` : "Low Stock"}
            </button>
          ))}
        </div>
        <input
          type="text"
          placeholder="Search SKU or product..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs flex-1 min-w-[180px] max-w-xs"
        />
      </div>

      {msg && <div className="text-xs font-bold text-[#16A34A] bg-emerald-50 px-3 py-2 rounded-xl">{msg}</div>}
      {errMsg && <div className="text-xs font-bold text-red-700 bg-red-50 px-3 py-2 rounded-xl">{errMsg}</div>}

      {/* Mobile Touch-First Inventory Cards (< md) */}
      <div className="md:hidden space-y-3">
        {filtered.slice(0, 50).map((i: any) => (
          <div key={i.inventory_id} className="p-3.5 rounded-2xl border border-slate-200 bg-white space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="font-mono text-[11px] text-slate-500">{i.sku}</div>
                <div className="font-bold text-sm text-[#102A56]">{i.product_name}</div>
              </div>
              <Badge tone={i.quantity_available <= 0 ? "red" : i.quantity_available <= (i.reorder_level ?? 5) ? "amber" : "green"}>
                Avail: {i.quantity_available}
              </Badge>
            </div>
            <div className="text-[11px] text-slate-500">On Hand: {i.quantity_on_hand} • Reserved: {i.quantity_reserved} • Alert ≤ {i.reorder_level ?? 5}</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => { setQuickAction({ item: i, mode: "add" }); setQuickQty("10"); setQuickReason(""); }}
                className="py-2 rounded-xl bg-emerald-600 text-white text-xs font-extrabold"
              >
                + Add Stock
              </button>
              <button
                type="button"
                onClick={() => { setQuickAction({ item: i, mode: "remove" }); setQuickQty("1"); setQuickReason(""); }}
                className="py-2 rounded-xl bg-rose-600 text-white text-xs font-extrabold"
              >
                - Remove Stock
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Desktop Table (>= md) */}
      <div className="hidden md:block overflow-x-auto max-h-[420px] border border-slate-200 rounded-xl">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 text-slate-600 uppercase font-bold sticky top-0">
            <tr>
              <th className="p-2.5">SKU</th>
              <th className="p-2.5">Product</th>
              <th className="p-2.5">On Hand</th>
              <th className="p-2.5">Reserved</th>
              <th className="p-2.5">Available</th>
              <th className="p-2.5">Quick +/-</th>
              <th className="p-2.5">Set Qty</th>
              <th className="p-2.5">Alert ≤</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.slice(0, 100).map((i: any) => {
              const e = edits[i.inventory_id] || {};
              return (
                <tr key={i.inventory_id} className="hover:bg-slate-50/70">
                  <td className="p-2.5 font-mono text-[11px]">{i.sku}</td>
                  <td className="p-2.5 font-medium text-[#102A56]">{i.product_name} ({i.variant_title})</td>
                  <td className="p-2.5">{i.quantity_on_hand}</td>
                  <td className="p-2.5">{i.quantity_reserved}</td>
                  <td className="p-2.5">
                    <Badge tone={i.quantity_available <= 0 ? "red" : i.quantity_available <= (i.reorder_level ?? 5) ? "amber" : "green"}>
                      {i.quantity_available}
                    </Badge>
                  </td>
                  <td className="p-2.5 whitespace-nowrap">
                    <div className="flex gap-1">
                      <button type="button" onClick={() => { setQuickAction({ item: i, mode: "add" }); setQuickQty("10"); setQuickReason(""); }} className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold hover:bg-emerald-100">+ Add</button>
                      <button type="button" onClick={() => { setQuickAction({ item: i, mode: "remove" }); setQuickQty("1"); setQuickReason(""); }} className="px-2 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-bold hover:bg-rose-100">- Rem</button>
                    </div>
                  </td>
                  <td className="p-2.5">
                    <input
                      type="number"
                      min="0"
                      placeholder={String(i.quantity_on_hand)}
                      value={e.qty ?? ""}
                      onChange={(ev) => setEdits({ ...edits, [i.inventory_id]: { ...e, qty: ev.target.value } })}
                      className="w-20 px-2 py-1 rounded-lg border border-blue-200 text-xs font-bold"
                    />
                  </td>
                  <td className="p-2.5">
                    <input
                      type="number"
                      min="0"
                      placeholder={String(i.reorder_level ?? 5)}
                      value={e.reorder ?? ""}
                      onChange={(ev) => setEdits({ ...edits, [i.inventory_id]: { ...e, reorder: ev.target.value } })}
                      className="w-16 px-2 py-1 rounded-lg border border-slate-200 text-xs"
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Stock Movement History Ledger */}
      <div className="pt-4 border-t border-slate-100 space-y-2">
        <h3 className="text-sm font-extrabold text-[#102A56]">Stock Movement History</h3>
        <div className="overflow-x-auto max-h-[260px] border border-slate-200 rounded-xl">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-500 uppercase font-bold sticky top-0">
              <tr>
                <th className="p-2">SKU &amp; Product</th>
                <th className="p-2">Prev</th>
                <th className="p-2">Change</th>
                <th className="p-2">New Stock</th>
                <th className="p-2">Type &amp; Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(moveData?.movements || []).map((m: any) => (
                <tr key={m.id}>
                  <td className="p-2 font-semibold text-[#102A56]">{m.sku} — {m.product_name}</td>
                  <td className="p-2">{m.previous_stock}</td>
                  <td className={`p-2 font-bold ${m.quantity_delta >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                    {m.quantity_delta >= 0 ? `+${m.quantity_delta}` : m.quantity_delta}
                  </td>
                  <td className="p-2 font-bold">{m.updated_stock}</td>
                  <td className="p-2 text-slate-500">{m.movement_type}{m.reason ? ` • ${m.reason}` : ""}</td>
                </tr>
              ))}
              {(moveData?.movements || []).length === 0 && (
                <tr><td colSpan={5} className="p-4 text-center text-slate-400">No stock movements recorded yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </Card>
  );
}

export function CouponsPanel() {
  const qc = useQueryClient();
  const [form, setForm] = useState({ code: "", discount_type: "percentage", discount_value: "10", min_order_value: "299" });
  const { data } = useQuery({ queryKey: ["admin-coupons"], queryFn: () => apiFetch("/admin/coupons") });

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch("/admin/coupons", {
        method: "POST",
        body: JSON.stringify({
          code: form.code,
          discount_type: form.discount_type,
          discount_value: Number(form.discount_value),
          min_order_value: Number(form.min_order_value),
        }),
      }),
    onSuccess: () => {
      setForm({ code: "", discount_type: "percentage", discount_value: "10", min_order_value: "299" });
      qc.invalidateQueries({ queryKey: ["admin-coupons"] });
    },
  });

  const toggleMut = useMutation({
    mutationFn: (id: number) => apiFetch(`/admin/coupons/${id}/toggle`, { method: "PATCH" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-coupons"] }),
  });

  return (
    <Card className="p-6 space-y-5">
      <h2 className="text-xl font-extrabold text-[#102A56] flex items-center gap-2">
        <Ticket className="w-5 h-5 text-[#7C3AED]" /> Coupons &amp; Promotions
      </h2>
      <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
        <input placeholder="Code (e.g. FESTIVE15)" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
        <select value={form.discount_type} onChange={(e) => setForm({ ...form, discount_type: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-200 text-sm">
          <option value="percentage">Percentage (%)</option>
          <option value="fixed">Fixed (₹)</option>
        </select>
        <input placeholder="Value" type="number" value={form.discount_value} onChange={(e) => setForm({ ...form, discount_value: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
        <input placeholder="Min Order (₹)" type="number" value={form.min_order_value} onChange={(e) => setForm({ ...form, min_order_value: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
        <Button size="sm" onClick={() => form.code && createMut.mutate()}>Create Coupon</Button>
      </div>
      <div className="space-y-2">
        {(data?.coupons || []).map((c: any) => (
          <div key={c.id} className="flex items-center justify-between p-3 rounded-xl border border-slate-200 text-sm">
            <div>
              <span className="font-extrabold text-[#102A56]">{c.code}</span>
              <span className="text-slate-500 ml-3">
                {c.discount_type === "percentage" ? `${c.discount_value}% off` : `₹${c.discount_value} off`} · Min ₹{c.min_order_value} · Used {c.times_used}x
              </span>
            </div>
            <Button size="sm" variant="outline" onClick={() => toggleMut.mutate(c.id)}>
              {c.is_active ? "Active (Disable)" : "Disabled (Enable)"}
            </Button>
          </div>
        ))}
      </div>
    </Card>
  );
}

export function SuppliersAndBrandsPanel({ mode }: { mode: "suppliers" | "brands" }) {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");

  const { data: supData } = useQuery({ queryKey: ["admin-suppliers"], queryFn: () => apiFetch("/admin/suppliers"), enabled: mode === "suppliers" });
  const { data: brandData } = useQuery({ queryKey: ["admin-brands"], queryFn: () => apiFetch("/admin/brands"), enabled: mode === "brands" });

  const createSup = useMutation({
    mutationFn: () => apiFetch("/admin/suppliers", { method: "POST", body: JSON.stringify({ name, phone }) }),
    onSuccess: () => { setName(""); setPhone(""); qc.invalidateQueries({ queryKey: ["admin-suppliers"] }); },
  });

  const createBrand = useMutation({
    mutationFn: () => apiFetch("/admin/brands", { method: "POST", body: JSON.stringify({ name }) }),
    onSuccess: () => { setName(""); qc.invalidateQueries({ queryKey: ["admin-brands"] }); },
  });

  return (
    <Card className="p-6 space-y-4">
      <h2 className="text-xl font-extrabold text-[#102A56] flex items-center gap-2">
        {mode === "suppliers" ? <Factory className="w-5 h-5 text-[#2563EB]" /> : <Tag className="w-5 h-5 text-[#2563EB]" />}
        {mode === "suppliers" ? "Suppliers & Purchase Management" : "Brand Directory"}
      </h2>
      <div className="flex flex-wrap gap-2">
        <input placeholder={mode === "suppliers" ? "Supplier Name" : "Brand Name"} value={name} onChange={(e) => setName(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
        {mode === "suppliers" && <input placeholder="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-200 text-sm" />}
        <Button size="sm" onClick={() => name && (mode === "suppliers" ? createSup.mutate() : createBrand.mutate())}>Add {mode === "suppliers" ? "Supplier" : "Brand"}</Button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {mode === "suppliers"
          ? (supData?.suppliers || []).map((s: any) => (
              <div key={s.id} className="p-3 rounded-xl border border-slate-200 text-sm">
                <div className="font-bold text-[#102A56]">{s.name}</div>
                <div className="text-xs text-slate-500">{s.phone || "No phone"}</div>
              </div>
            ))
          : (brandData?.brands || []).map((b: any) => (
              <div key={b.id} className="p-3 rounded-xl border border-slate-200 text-sm">
                <div className="font-bold text-[#102A56]">{b.name}</div>
                <div className="text-xs text-slate-500">{b.slug}</div>
              </div>
            ))}
      </div>
    </Card>
  );
}

export function ReportsAndHealthPanel({ mode }: { mode: "reports" | "audit" | "health" }) {
  const { accessToken } = useAuthStore();
  const { data: logs } = useQuery({ queryKey: ["admin-audit"], queryFn: () => apiFetch("/admin/audit-logs?limit=40"), enabled: mode === "audit" });
  const { data: health } = useQuery({ queryKey: ["admin-health"], queryFn: () => apiFetch("/admin/system-health"), enabled: mode === "health" });

  const downloadCsv = async (report: string) => {
    const res = await fetch(`${API_BASE}/admin/reports/export?report=${report}&fmt=csv`, {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `adhya_${report}_report.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (mode === "reports") {
    return (
      <Card className="p-6 space-y-4">
        <h2 className="text-xl font-extrabold text-[#102A56]">Business Reports &amp; CSV Exports</h2>
        <div className="flex flex-wrap gap-3">
          <Button size="sm" onClick={() => downloadCsv("sales")}><Download className="w-4 h-4" /> Export Sales &amp; Orders CSV</Button>
          <Button size="sm" variant="outline" onClick={() => downloadCsv("inventory")}><Download className="w-4 h-4" /> Export Inventory Valuation CSV</Button>
        </div>
      </Card>
    );
  }

  if (mode === "health") {
    return (
      <Card className="p-6 space-y-4">
        <h2 className="text-xl font-extrabold text-[#102A56] flex items-center gap-2">
          <HeartPulse className="w-5 h-5 text-[#16A34A]" /> System Health &amp; Infrastructure
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200"><div className="text-xs text-slate-500">Backend</div><div className="font-extrabold text-emerald-700">{health?.backend || "checking..."}</div></div>
          <div className="p-4 rounded-xl bg-blue-50 border border-blue-200"><div className="text-xs text-slate-500">PostgreSQL</div><div className="font-extrabold text-[#2563EB]">{health?.database || "checking..."}</div></div>
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200"><div className="text-xs text-slate-500">Active Products</div><div className="font-extrabold text-[#102A56]">{health?.products_count ?? "—"}</div></div>
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200"><div className="text-xs text-slate-500">Timezone / Currency</div><div className="font-extrabold text-[#102A56]">{health?.timezone} / {health?.currency}</div></div>
        </div>
      </Card>
    );
  }

  return (
    <Card className="p-6 space-y-4">
      <h2 className="text-xl font-extrabold text-[#102A56] flex items-center gap-2">
        <Shield className="w-5 h-5 text-[#2563EB]" /> Security &amp; Administrative Audit Logs
      </h2>
      <div className="overflow-x-auto max-h-[500px] overflow-y-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 font-bold uppercase text-slate-500">
            <tr><th className="p-2.5">ID</th><th className="p-2.5">Action</th><th className="p-2.5">Resource</th><th className="p-2.5">Actor</th><th className="p-2.5">Timestamp</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(logs?.logs || []).map((l: any) => (
              <tr key={l.id}>
                <td className="p-2.5">#{l.id}</td>
                <td className="p-2.5 font-bold text-[#102A56]">{l.action}</td>
                <td className="p-2.5">{l.resource_type} #{l.resource_id}</td>
                <td className="p-2.5">User #{l.actor_user_id}</td>
                <td className="p-2.5">{new Date(l.created_at).toLocaleString("en-IN")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
