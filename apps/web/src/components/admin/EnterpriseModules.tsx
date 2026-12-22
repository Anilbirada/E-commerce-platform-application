"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, Download, Plus, Check, Shield, HeartPulse, Ticket, Factory, Tag, IndianRupee } from "lucide-react";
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
  const [productId, setProductId] = useState("");
  const [mrp, setMrp] = useState("");
  const [retail, setRetail] = useState("");
  const [wholesale, setWholesale] = useState("");
  const [preview, setPreview] = useState<any>(null);
  const [msg, setMsg] = useState("");

  const { data: prods } = useQuery({
    queryKey: ["cm-products-pricing"],
    queryFn: () => apiFetch("/catalogue-manager/products"),
  });

  const { data: historyData } = useQuery({
    queryKey: ["admin-price-history"],
    queryFn: () => apiFetch("/admin/price-history?limit=30"),
  });

  const mut = useMutation({
    mutationFn: (confirm: boolean) =>
      apiFetch("/admin/pricing/bulk-update", {
        method: "POST",
        body: JSON.stringify({
          confirm,
          items: [{
            product_id: Number(productId),
            mrp: mrp ? Number(mrp) : undefined,
            selling_price: Number(retail),
            wholesale_price: wholesale ? Number(wholesale) : undefined,
          }],
        }),
      }),
    onSuccess: (res: any) => {
      if (res.confirmed) {
        setMsg(`Updated ${res.affected_count} product price(s) and recorded price history.`);
        setPreview(null);
        qc.invalidateQueries({ queryKey: ["cm-products-pricing"] });
        qc.invalidateQueries({ queryKey: ["admin-price-history"] });
        qc.invalidateQueries({ queryKey: ["products"] });
        qc.invalidateQueries({ queryKey: ["storefront-bff"] });
      } else {
        setPreview(res);
      }
    },
    onError: (e: any) => setMsg(e.message || "Price update failed"),
  });

  return (
    <Card className="p-6 space-y-5">
      <h2 className="text-xl font-extrabold text-[#102A56] flex items-center gap-2">
        <IndianRupee className="w-5 h-5 text-[#2563EB]" /> Advanced Product Pricing Management
      </h2>
      <div className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
        <div className="md:col-span-2">
          <label className="text-xs font-bold text-slate-600">Select Product</label>
          <select value={productId} onChange={(e) => setProductId(e.target.value)} className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-sm">
            <option value="">Choose product...</option>
            {(prods?.items || []).slice(0, 100).map((p: any) => (
              <option key={p.id} value={p.id}>{p.sku} — {p.name} (₹{p.shop_selling_price})</option>
            ))}
          </select>
        </div>
        <div>
          <label className="text-xs font-bold text-slate-600">MRP (₹)</label>
          <input type="number" value={mrp} onChange={(e) => setMrp(e.target.value)} className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-sm" />
        </div>
        <div>
          <label className="text-xs font-bold text-slate-600">Retail Price (₹)</label>
          <input type="number" value={retail} onChange={(e) => setRetail(e.target.value)} className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-sm" />
        </div>
        <div>
          <label className="text-xs font-bold text-slate-600">Wholesale Price (₹)</label>
          <input type="number" value={wholesale} onChange={(e) => setWholesale(e.target.value)} className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-sm" />
        </div>
      </div>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={!productId || !retail} onClick={() => mut.mutate(false)}>
          Preview Price Change
        </Button>
        {preview && (
          <Button size="sm" onClick={() => mut.mutate(true)}>
            <Check className="w-4 h-4" /> Confirm &amp; Save Price History
          </Button>
        )}
      </div>
      {preview && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs">
          Affected: {preview.affected_count} item(s). {(preview.changes || []).map((c: any) => `${c.sku}: ₹${c.old_selling_price} → ₹${c.new_selling_price}`).join(", ")}
        </div>
      )}
      {msg && <div className="text-xs font-bold text-[#16A34A] bg-emerald-50 px-3 py-2 rounded-xl">{msg}</div>}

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
