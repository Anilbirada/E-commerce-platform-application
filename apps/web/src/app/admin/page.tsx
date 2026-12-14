"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, Boxes, ClipboardList, Printer, Settings, Shield, Plus, Database, Download, RotateCcw, Check, MapPin, Trash2 } from "lucide-react";
import { apiFetch, API_BASE } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { Badge, Button, Card, ErrorState, LoadingState } from "@/components/ui/DesignSystem";

export default function AdminPortalPage() {
  const qc = useQueryClient();
  const { user } = useAuthStore();
  const { accessToken } = useAuthStore();
  const [tab, setTab] = useState<"dashboard" | "catalogue" | "products" | "inventory" | "orders" | "printing" | "delivery" | "settings">("dashboard");
  const [pinForm, setPinForm] = useState({ pin_code: "", area_name: "", city: "", state: "Karnataka", base_charge: "40", estimated_days: "1-3 days" });
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<any>(null);
  const [imgProductId, setImgProductId] = useState("");
  const [imgFile, setImgFile] = useState<File | null>(null);
  const [imgPrimary, setImgPrimary] = useState(true);
  const [imgMsg, setImgMsg] = useState("");

  // New Product Form State
  const [prodForm, setProdForm] = useState({
    name: "",
    sku: "",
    category_id: "",
    mrp: "",
    selling_price: "",
    wholesale_price: "",
    initial_stock: "10",
  });

  // Settings Form State
  const [bizForm, setBizForm] = useState({
    store_display_name: "",
    contact_number: "",
    whatsapp_number: "",
    business_email: "",
    physical_address: "",
    gstin: "",
  });

  const { data: dash, isLoading, error, refetch } = useQuery({
    queryKey: ["admin-dashboard"],
    queryFn: () => apiFetch("/admin/dashboard"),
    enabled: !!user?.is_staff,
  });

  const { data: catsData } = useQuery({
    queryKey: ["categories"],
    queryFn: () => apiFetch("/categories"),
  });

  const { data: invData } = useQuery({
    queryKey: ["admin-inventory"],
    queryFn: () => apiFetch("/inventory"),
    enabled: !!user?.is_staff && tab === "inventory",
  });

  const { data: ordersData } = useQuery({
    queryKey: ["admin-orders"],
    queryFn: () => apiFetch("/admin/orders"),
    enabled: !!user?.is_staff && tab === "orders",
  });

  const { data: printData } = useQuery({
    queryKey: ["admin-printing"],
    queryFn: () => apiFetch("/printing/staff/orders"),
    enabled: !!user?.is_staff && tab === "printing",
  });

  const { data: cmProducts } = useQuery({
    queryKey: ["cm-products"],
    queryFn: () => apiFetch("/catalogue-manager/products"),
    enabled: !!user?.is_staff && tab === "catalogue",
  });

  const { data: cmBatches } = useQuery({
    queryKey: ["cm-batches"],
    queryFn: () => apiFetch("/catalogue-manager/batches"),
    enabled: !!user?.is_staff && tab === "catalogue",
  });

  const { data: deliveryAreas } = useQuery({
    queryKey: ["admin-delivery-areas"],
    queryFn: () => apiFetch("/delivery/areas"),
    enabled: !!user?.is_staff && tab === "delivery",
  });

  const addDeliveryArea = useMutation({
    mutationFn: () =>
      apiFetch("/delivery/areas", {
        method: "POST",
        body: JSON.stringify({
          pin_code: pinForm.pin_code.trim(),
          area_name: pinForm.area_name.trim(),
          city: pinForm.city.trim(),
          state: pinForm.state.trim(),
          base_charge: Number(pinForm.base_charge || 40),
          estimated_days: pinForm.estimated_days.trim(),
        }),
      }),
    onSuccess: () => {
      setPinForm({ pin_code: "", area_name: "", city: "", state: "Karnataka", base_charge: "40", estimated_days: "1-3 days" });
      qc.invalidateQueries({ queryKey: ["admin-delivery-areas"] });
    },
  });

  const removeDeliveryArea = useMutation({
    mutationFn: (pin: string) => apiFetch(`/delivery/areas/${pin}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-delivery-areas"] }),
  });

  const { data: imgDash } = useQuery({
    queryKey: ["cm-image-dashboard"],
    queryFn: () => apiFetch("/catalogue-manager/image-dashboard"),
    enabled: !!user?.is_staff && tab === "catalogue",
  });

  const approveProduct = useMutation({
    mutationFn: (id: number) =>
      apiFetch(`/catalogue-manager/products/${id}/approve`, {
        method: "POST",
        body: JSON.stringify({ publish: true }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["cm-products"] }),
  });

  const rollbackBatch = useMutation({
    mutationFn: (batchId: number) =>
      apiFetch(`/catalogue-manager/import/${batchId}/rollback`, { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["cm-batches"] });
      qc.invalidateQueries({ queryKey: ["cm-products"] });
    },
  });

  const handleCsvUpload = async (commit: boolean) => {
    if (!csvFile) return;
    const fd = new FormData();
    fd.append("file", csvFile);
    const res = await fetch(`${API_BASE}/catalogue-manager/import/csv?commit=${commit}`, {
      method: "POST",
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      body: fd,
    });
    const data = await res.json();
    setImportPreview(data);
    if (commit) {
      qc.invalidateQueries({ queryKey: ["cm-batches"] });
      qc.invalidateQueries({ queryKey: ["cm-products"] });
    }
  };

  const handleImageUpload = async () => {
    if (!imgProductId || !imgFile) return;
    setImgMsg("");
    const fd = new FormData();
    fd.append("file", imgFile);
    const res = await fetch(
      `${API_BASE}/catalogue-manager/products/${imgProductId}/images/upload?is_primary=${imgPrimary}`,
      {
        method: "POST",
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
        body: fd,
      }
    );
    const data = await res.json();
    if (res.ok) {
      setImgMsg(`Uploaded image: ${data.image_url}`);
      setImgFile(null);
      qc.invalidateQueries({ queryKey: ["cm-products"] });
      qc.invalidateQueries({ queryKey: ["products"] });
    } else {
      setImgMsg(data.detail || "Upload failed");
    }
  };

  const createProduct = useMutation({
    mutationFn: () =>
      apiFetch("/products", {
        method: "POST",
        body: JSON.stringify({
          name: prodForm.name,
          sku: prodForm.sku,
          category_id: Number(prodForm.category_id),
          mrp: Number(prodForm.mrp),
          selling_price: Number(prodForm.selling_price),
          wholesale_price: prodForm.wholesale_price ? Number(prodForm.wholesale_price) : undefined,
          variants: [
            {
              sku: prodForm.sku,
              title: "Standard",
              mrp: Number(prodForm.mrp),
              selling_price: Number(prodForm.selling_price),
              initial_stock: Number(prodForm.initial_stock),
            },
          ],
        }),
      }),
    onSuccess: () => {
      setProdForm({ name: "", sku: "", category_id: "", mrp: "", selling_price: "", wholesale_price: "", initial_stock: "10" });
      qc.invalidateQueries({ queryKey: ["admin-dashboard"] });
      qc.invalidateQueries({ queryKey: ["products"] });
      qc.invalidateQueries({ queryKey: ["category-products"] });
      qc.invalidateQueries({ queryKey: ["storefront-bff"] });
      qc.invalidateQueries({ queryKey: ["cm-products"] });
    },
  });

  const updateOrderStatus = useMutation({
    mutationFn: ({ id, order_status }: { id: number; order_status: string }) =>
      apiFetch(`/admin/orders/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ order_status }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-orders"] }),
  });

  const updateSettings = useMutation({
    mutationFn: () =>
      apiFetch("/settings", {
        method: "PATCH",
        body: JSON.stringify(
          Object.fromEntries(Object.entries(bizForm).filter(([, v]) => v.trim() !== ""))
        ),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["public-settings"] }),
  });

  if (!user?.is_staff) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16 text-center">
        <Card className="p-8 space-y-3">
          <Shield className="w-12 h-12 text-brand-error mx-auto" />
          <h1 className="text-xl font-bold text-brand-navy">Staff Access Required</h1>
          <p className="text-sm text-brand-muted">
            Please sign in with an authorized staff or administrator account to access the Admin Portal.
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-brand-navy">Enterprise Admin Portal</h1>
          <p className="text-xs text-brand-muted">
            Roles: {user.roles?.join(", ")} • Real-time PostgreSQL Operations
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {[
            { id: "dashboard", label: "Dashboard", icon: BarChart3 },
            { id: "catalogue", label: "Catalogue Manager", icon: Database },
            { id: "products", label: "Add Product", icon: Plus },
            { id: "inventory", label: "Inventory", icon: Boxes },
            { id: "orders", label: "Orders", icon: ClipboardList },
            { id: "printing", label: "Print Jobs", icon: Printer },
            { id: "delivery", label: "Delivery PINs", icon: MapPin },
            { id: "settings", label: "Business Settings", icon: Settings },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <Button
                key={t.id}
                size="sm"
                variant={tab === t.id ? "primary" : "outline"}
                onClick={() => setTab(t.id as any)}
              >
                <Icon className="w-4 h-4" /> {t.label}
              </Button>
            );
          })}
        </div>
      </div>

      {tab === "dashboard" && (
        isLoading ? <LoadingState label="Loading analytics..." /> :
        error ? <ErrorState message={(error as Error).message} onRetry={() => refetch()} /> : (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <Card className="p-5">
                <div className="text-xs text-brand-muted">Total Revenue</div>
                <div className="text-2xl font-bold text-brand-navy mt-1">₹{Number(dash?.revenue?.total || 0).toLocaleString("en-IN")}</div>
              </Card>
              <Card className="p-5">
                <div className="text-xs text-brand-muted">Total Orders</div>
                <div className="text-2xl font-bold text-brand-navy mt-1">{dash?.orders?.total || 0}</div>
                <div className="text-xs text-amber-600 mt-1">{dash?.orders?.pending || 0} pending</div>
              </Card>
              <Card className="p-5">
                <div className="text-xs text-brand-muted">Active Products</div>
                <div className="text-2xl font-bold text-brand-navy mt-1">{dash?.catalogue?.total_products || 0}</div>
                <div className="text-xs text-brand-error mt-1">{dash?.catalogue?.low_stock_products || 0} low stock</div>
              </Card>
              <Card className="p-5">
                <div className="text-xs text-brand-muted">Service Jobs</div>
                <div className="text-2xl font-bold text-brand-navy mt-1">
                  {(dash?.services?.printing_jobs || 0) + (dash?.services?.customization_jobs || 0)}
                </div>
                <div className="text-xs text-brand-muted mt-1">{dash?.services?.b2b_requests || 0} B2B RFQs</div>
              </Card>
            </div>

            <Card className="p-5">
              <h2 className="font-bold text-brand-navy mb-3">Recent Orders</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-brand-muted border-b">
                    <tr>
                      <th className="py-2">Order #</th>
                      <th className="py-2">Total</th>
                      <th className="py-2">Order Status</th>
                      <th className="py-2">Payment</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(dash?.recent_orders || []).map((o: any) => (
                      <tr key={o.id} className="border-b last:border-0">
                        <td className="py-2.5 font-semibold">{o.order_number}</td>
                        <td className="py-2.5">₹{o.total_amount}</td>
                        <td className="py-2.5"><Badge tone="blue">{o.order_status}</Badge></td>
                        <td className="py-2.5"><Badge tone={o.payment_status === "paid" ? "green" : "amber"}>{o.payment_status}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        )
      )}

      {tab === "catalogue" && (
        <div className="space-y-6">
          {imgDash?.summary && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <Card className="p-4">
                <div className="text-xs text-brand-muted">Total Products</div>
                <div className="text-2xl font-bold text-brand-navy">{imgDash.summary.total_products}</div>
              </Card>
              <Card className="p-4">
                <div className="text-xs text-brand-muted">Images Imported</div>
                <div className="text-2xl font-bold text-brand-primary">{imgDash.summary.total_images_imported}</div>
              </Card>
              <Card className="p-4">
                <div className="text-xs text-brand-muted">Mapped Products</div>
                <div className="text-2xl font-bold text-emerald-600">{imgDash.summary.successfully_mapped_products}</div>
              </Card>
              <Card className="p-4">
                <div className="text-xs text-brand-muted">Missing Images</div>
                <div className="text-2xl font-bold text-amber-600">{imgDash.summary.products_with_missing_images}</div>
              </Card>
            </div>
          )}

          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-lg text-brand-navy">Real Product Catalogue Manager</h2>
                <p className="text-xs text-brand-muted">
                  CSV Bulk Import (Preview &amp; Commit), Batch Rollback, Reference Price Tracking &amp; Approval Queue
                </p>
              </div>
              <a
                href={`${API_BASE}/catalogue-manager/export`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold hover:bg-slate-50"
              >
                <Download className="w-4 h-4" /> Export CSV
              </a>
            </div>

            <div className="flex flex-wrap items-center gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
              <input type="file" accept=".csv" onChange={(e) => setCsvFile(e.target.files?.[0] || null)} className="text-xs" />
              <Button size="sm" variant="outline" onClick={() => handleCsvUpload(false)} disabled={!csvFile}>
                Preview CSV
              </Button>
              <Button size="sm" onClick={() => handleCsvUpload(true)} disabled={!csvFile}>
                Commit Import
              </Button>
            </div>
            {importPreview && (
              <div className="p-3 rounded-xl bg-blue-50 text-xs text-brand-navy">
                Preview/Result: {JSON.stringify(importPreview)}
              </div>
            )}

            <div className="p-4 rounded-xl bg-blue-50/50 border border-blue-100 space-y-3">
              <div className="font-bold text-sm text-brand-navy">Upload Product Photograph</div>
              <div className="flex flex-wrap items-center gap-3">
                <select
                  value={imgProductId}
                  onChange={(e) => setImgProductId(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs min-w-[220px]"
                >
                  <option value="">Select Product</option>
                  {(cmProducts?.items || []).map((p: any) => (
                    <option key={p.id} value={p.id}>
                      {p.sku} — {p.name} ({p.image_count} imgs)
                    </option>
                  ))}
                </select>
                <input type="file" accept=".jpg,.jpeg,.png,.webp" onChange={(e) => setImgFile(e.target.files?.[0] || null)} className="text-xs" />
                <label className="flex items-center gap-1.5 text-xs font-medium">
                  <input type="checkbox" checked={imgPrimary} onChange={(e) => setImgPrimary(e.target.checked)} />
                  Set as Primary
                </label>
                <Button size="sm" onClick={handleImageUpload} disabled={!imgProductId || !imgFile}>
                  Upload Photo
                </Button>
              </div>
              {imgMsg && <p className="text-xs font-semibold text-brand-primary">{imgMsg}</p>}
            </div>
          </Card>

          <Card className="p-5 space-y-3">
            <h3 className="font-bold text-brand-navy">Import Batches</h3>
            <div className="space-y-2">
              {(cmBatches?.batches || []).map((b: any) => (
                <div key={b.id} className="p-3 rounded-xl border border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <strong>{b.batch_code}</strong> ({b.source_format}) — Imported: {b.imported_count}, Duplicates: {b.skipped_duplicate_count}, Status: <Badge tone={b.status === "rolled_back" ? "red" : "green"}>{b.status}</Badge>
                  </div>
                  {b.status !== "rolled_back" && (
                    <Button size="sm" variant="outline" onClick={() => rollbackBatch.mutate(b.id)}>
                      <RotateCcw className="w-3.5 h-3.5" /> Rollback
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-5 space-y-3">
            <h3 className="font-bold text-brand-navy">Catalogue Provenance &amp; Approval ({cmProducts?.items?.length || 0} products)</h3>
            <div className="overflow-x-auto max-h-[420px]">
              <table className="w-full text-xs text-left">
                <thead className="text-brand-muted border-b sticky top-0 bg-white">
                  <tr>
                    <th className="py-2">SKU</th>
                    <th className="py-2">Product</th>
                    <th className="py-2">MRP / Ref / Shop</th>
                    <th className="py-2">Source</th>
                    <th className="py-2">Status</th>
                    <th className="py-2">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {(cmProducts?.items || []).slice(0, 50).map((p: any) => (
                    <tr key={p.id} className="border-b last:border-0">
                      <td className="py-2 font-mono">{p.sku}</td>
                      <td className="py-2 font-medium">{p.name}</td>
                      <td className="py-2">₹{p.mrp} / ₹{p.online_reference_price ?? "-"} / <strong>₹{p.shop_selling_price}</strong></td>
                      <td className="py-2">{p.source_name || "-"}</td>
                      <td className="py-2"><Badge tone={p.publication_status === "published" ? "green" : "amber"}>{p.verification_status} / {p.publication_status}</Badge></td>
                      <td className="py-2">
                        {p.publication_status !== "published" && (
                          <Button size="sm" variant="outline" onClick={() => approveProduct.mutate(p.id)}>
                            <Check className="w-3 h-3" /> Approve
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {tab === "products" && (
        <Card className="p-6 max-w-2xl space-y-4">
          <h2 className="font-bold text-lg text-brand-navy">Add New Product</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input placeholder="Product Name" value={prodForm.name} onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })} className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm" />
            <input placeholder="SKU (e.g., STN-PEN-01)" value={prodForm.sku} onChange={(e) => setProdForm({ ...prodForm, sku: e.target.value })} className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm" />
            <select value={prodForm.category_id} onChange={(e) => setProdForm({ ...prodForm, category_id: e.target.value })} className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm">
              <option value="">Select Category</option>
              {(catsData?.categories || []).map((c: any) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <input type="number" placeholder="MRP (₹)" value={prodForm.mrp} onChange={(e) => setProdForm({ ...prodForm, mrp: e.target.value })} className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm" />
            <input type="number" placeholder="Selling Price (₹)" value={prodForm.selling_price} onChange={(e) => setProdForm({ ...prodForm, selling_price: e.target.value })} className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm" />
            <input type="number" placeholder="Wholesale Price (₹)" value={prodForm.wholesale_price} onChange={(e) => setProdForm({ ...prodForm, wholesale_price: e.target.value })} className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm" />
            <input type="number" placeholder="Initial Stock" value={prodForm.initial_stock} onChange={(e) => setProdForm({ ...prodForm, initial_stock: e.target.value })} className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm" />
          </div>
          <Button onClick={() => createProduct.mutate()} disabled={createProduct.isPending}>
            {createProduct.isPending ? "Saving..." : "Create Product"}
          </Button>
          {createProduct.isSuccess && <p className="text-xs text-brand-success font-medium">Product created and stocked!</p>}
          {createProduct.isError && <p className="text-xs text-brand-error">{(createProduct.error as Error).message}</p>}
        </Card>
      )}

      {tab === "inventory" && (
        <Card className="p-5">
          <h2 className="font-bold text-brand-navy mb-3">Inventory & Stock Levels</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-brand-muted border-b">
                <tr>
                  <th className="py-2">SKU</th>
                  <th className="py-2">Product</th>
                  <th className="py-2">On Hand</th>
                  <th className="py-2">Reserved</th>
                  <th className="py-2">Available</th>
                </tr>
              </thead>
              <tbody>
                {(invData?.items || []).map((i: any) => (
                  <tr key={i.inventory_id} className="border-b last:border-0">
                    <td className="py-2.5 font-mono text-xs">{i.sku}</td>
                    <td className="py-2.5 font-medium">{i.product_name} ({i.variant_title})</td>
                    <td className="py-2.5">{i.quantity_on_hand}</td>
                    <td className="py-2.5">{i.quantity_reserved}</td>
                    <td className="py-2.5 font-bold">{i.quantity_available}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === "orders" && (
        <Card className="p-5 space-y-3">
          <h2 className="font-bold text-brand-navy">Order Management</h2>
          {(ordersData?.orders || []).map((o: any) => (
            <div key={o.id} className="p-3 rounded-xl border border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-semibold text-sm">{o.order_number} — ₹{o.total_amount}</div>
                <div className="text-xs text-brand-muted">Status: {o.order_status} • Payment: {o.payment_status}</div>
              </div>
              <select
                value={o.order_status}
                onChange={(e) => updateOrderStatus.mutate({ id: o.id, order_status: e.target.value })}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
              >
                {["pending", "confirmed", "processing", "packed", "shipped", "out_for_delivery", "delivered", "cancelled"].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          ))}
        </Card>
      )}

      {tab === "printing" && (
        <Card className="p-5 space-y-3">
          <h2 className="font-bold text-brand-navy">Printing Staff Queue</h2>
          {(printData?.orders || []).map((p: any) => (
            <div key={p.id} className="p-3 rounded-xl border border-slate-100 flex items-center justify-between">
              <div>
                <div className="font-semibold text-sm">{p.print_order_number} — {p.color_mode.toUpperCase()} {p.paper_size} ({p.copies} copies)</div>
                <div className="text-xs text-brand-muted">Status: {p.status} • Quote: ₹{p.quoted_amount ?? "Manual"}</div>
              </div>
              <Badge tone="blue">{p.status}</Badge>
            </div>
          ))}
        </Card>
      )}

      {tab === "delivery" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Card className="lg:col-span-5 p-6 space-y-4">
            <h2 className="font-bold text-lg text-brand-navy">Add Serviceable PIN Code</h2>
            <p className="text-xs text-brand-muted">Only configured 6-digit Indian PIN codes are accepted for home delivery.</p>
            <div className="space-y-3">
              <input
                maxLength={6}
                placeholder="6-digit PIN Code (e.g. 560001)"
                value={pinForm.pin_code}
                onChange={(e) => setPinForm({ ...pinForm, pin_code: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
              />
              <input
                placeholder="Area / Locality Name"
                value={pinForm.area_name}
                onChange={(e) => setPinForm({ ...pinForm, area_name: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  placeholder="City"
                  value={pinForm.city}
                  onChange={(e) => setPinForm({ ...pinForm, city: e.target.value })}
                  className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
                <input
                  placeholder="State"
                  value={pinForm.state}
                  onChange={(e) => setPinForm({ ...pinForm, state: e.target.value })}
                  className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="number"
                  placeholder="Delivery Fee (₹)"
                  value={pinForm.base_charge}
                  onChange={(e) => setPinForm({ ...pinForm, base_charge: e.target.value })}
                  className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
                <input
                  placeholder="Est. Days (e.g. 1-2 days)"
                  value={pinForm.estimated_days}
                  onChange={(e) => setPinForm({ ...pinForm, estimated_days: e.target.value })}
                  className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              {addDeliveryArea.isError && (
                <p className="text-xs text-brand-error font-medium">
                  {(addDeliveryArea.error as Error)?.message || "Invalid PIN code."}
                </p>
              )}
              <Button onClick={() => addDeliveryArea.mutate()} disabled={addDeliveryArea.isPending} className="w-full">
                {addDeliveryArea.isPending ? "Saving..." : "Add Serviceable PIN"}
              </Button>
            </div>
          </Card>

          <Card className="lg:col-span-7 p-6 space-y-4">
            <h2 className="font-bold text-lg text-brand-navy">
              Configured Delivery Areas ({deliveryAreas?.areas?.length || 0})
            </h2>
            <div className="divide-y divide-slate-100">
              {(deliveryAreas?.areas || []).map((a: any) => (
                <div key={a.pin_code} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-bold text-sm text-brand-navy">
                      {a.pin_code} — {a.area_name}
                    </div>
                    <div className="text-xs text-brand-muted">
                      {a.city}, {a.state} • Fee: ₹{a.base_charge} • {a.estimated_days}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => removeDeliveryArea.mutate(a.pin_code)}
                    className="text-red-600 border-red-200 hover:bg-red-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {tab === "settings" && (
        <Card className="p-6 max-w-2xl space-y-4">
          <h2 className="font-bold text-lg text-brand-navy">Client Business Onboarding Configuration</h2>
          <p className="text-xs text-brand-muted">Update store details dynamically without modifying source code.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input placeholder="Store Display Name" value={bizForm.store_display_name} onChange={(e) => setBizForm({ ...bizForm, store_display_name: e.target.value })} className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm" />
            <input placeholder="Contact Number" value={bizForm.contact_number} onChange={(e) => setBizForm({ ...bizForm, contact_number: e.target.value })} className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm" />
            <input placeholder="WhatsApp Number" value={bizForm.whatsapp_number} onChange={(e) => setBizForm({ ...bizForm, whatsapp_number: e.target.value })} className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm" />
            <input placeholder="Business Email" value={bizForm.business_email} onChange={(e) => setBizForm({ ...bizForm, business_email: e.target.value })} className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm" />
            <input placeholder="GSTIN (Optional)" value={bizForm.gstin} onChange={(e) => setBizForm({ ...bizForm, gstin: e.target.value })} className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm" />
            <input placeholder="Physical Shop Address" value={bizForm.physical_address} onChange={(e) => setBizForm({ ...bizForm, physical_address: e.target.value })} className="sm:col-span-2 px-3 py-2.5 rounded-xl border border-slate-200 text-sm" />
          </div>
          <Button onClick={() => updateSettings.mutate()} disabled={updateSettings.isPending}>
            Save Business Settings
          </Button>
          {updateSettings.isSuccess && <p className="text-xs text-brand-success font-medium">Business settings saved!</p>}
        </Card>
      )}
    </div>
  );
}
