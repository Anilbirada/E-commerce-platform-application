"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Search, Upload, Star, Trash2, Edit3, Archive, Eye, X, Check, ArrowLeft, ArrowRight } from "lucide-react";
import { apiFetch, API_BASE } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { Badge, Button, Card } from "@/components/ui/DesignSystem";
import { resolveMediaUrl } from "@/components/ui/ProductVisual";

const EMPTY_FORM = {
  id: null as number | null,
  name: "",
  sku: "",
  barcode: "",
  brand_id: "",
  category_id: "",
  subcategory_id: "",
  short_description: "",
  description: "",
  product_type: "physical",
  model_number: "",
  colour: "",
  size: "",
  warranty_info: "",
  mrp: "",
  selling_price: "",
  wholesale_price: "",
  gst_rate: "18.00",
  initial_stock: "0",
  unit_of_measurement: "piece",
  status: "active",
};

export function ProductManager({ categories }: { categories: any[] }) {
  const qc = useQueryClient();
  const { accessToken } = useAuthStore();
  const [mode, setMode] = useState<"list" | "form">("list");
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [page, setPage] = useState(1);
  const [form, setForm] = useState(EMPTY_FORM);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [existingImages, setExistingImages] = useState<any[]>([]);
  const [primaryIdx, setPrimaryIdx] = useState(0);
  const [msg, setMsg] = useState("");
  const [errMsg, setErrMsg] = useState("");
  const [uploading, setUploading] = useState(false);

  const { data: brandsData } = useQuery({
    queryKey: ["admin-brands"],
    queryFn: () => apiFetch("/admin/brands"),
  });

  const { data: prodData, isLoading } = useQuery({
    queryKey: ["admin-products-list", search, catFilter, page],
    queryFn: () => {
      const p = new URLSearchParams();
      if (search.trim()) p.set("q", search.trim());
      if (catFilter) p.set("category_slug", catFilter);
      p.set("page", String(page));
      p.set("page_size", "20");
      return apiFetch(`/products?${p.toString()}`);
    },
  });

  const selectedParent = categories.find((c) => String(c.id) === String(form.category_id));
  const subcats = selectedParent?.subcategories || [];

  const handleFilePick = (files: FileList | null) => {
    if (!files) return;
    setErrMsg("");
    const allowed = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
    const valid: File[] = [];
    for (const f of Array.from(files)) {
      if (!allowed.includes(f.type)) {
        setErrMsg(`Unsupported file "${f.name}". Allowed: JPG, JPEG, PNG, WebP.`);
        continue;
      }
      if (f.size > 10 * 1024 * 1024) {
        setErrMsg(`File "${f.name}" exceeds 10 MB limit.`);
        continue;
      }
      valid.push(f);
    }
    const totalCount = existingImages.length + pendingFiles.length + valid.length;
    if (totalCount > 5) {
      setErrMsg("Maximum 5 images allowed per product.");
      const room = Math.max(0, 5 - existingImages.length - pendingFiles.length);
      setPendingFiles((prev) => [...prev, ...valid.slice(0, room)]);
      return;
    }
    setPendingFiles((prev) => [...prev, ...valid]);
  };

  const uploadImagesForProduct = async (productId: number) => {
    if (!pendingFiles.length) return;
    setUploading(true);
    try {
      for (let i = 0; i < pendingFiles.length; i++) {
        const fd = new FormData();
        fd.append("file", pendingFiles[i]);
        const isPrimary = existingImages.length === 0 && i === primaryIdx;
        const res = await fetch(
          `${API_BASE}/catalogue-manager/products/${productId}/images/upload?is_primary=${isPrimary}`,
          {
            method: "POST",
            headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
            body: fd,
          }
        );
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(d.detail || `Failed uploading ${pendingFiles[i].name}`);
        }
      }
    } finally {
      setUploading(false);
    }
  };

  const saveProduct = async (publishStatus: "active" | "draft") => {
    setMsg("");
    setErrMsg("");
    if (!form.name.trim() || !form.sku.trim()) {
      setErrMsg("Product Name and SKU are required.");
      return;
    }
    const targetCatId = Number(form.subcategory_id || form.category_id);
    if (!targetCatId) {
      setErrMsg("Please select a Category.");
      return;
    }
    const mrpVal = Number(form.mrp || 0);
    const sellVal = Number(form.selling_price || 0);
    if (mrpVal < 0 || sellVal < 0) {
      setErrMsg("Prices cannot be negative.");
      return;
    }

    try {
      let pid = form.id;
      if (pid) {
        await apiFetch(`/products/${pid}`, {
          method: "PATCH",
          body: JSON.stringify({
            name: form.name.trim(),
            category_id: targetCatId,
            brand_id: form.brand_id ? Number(form.brand_id) : null,
            short_description: form.short_description || null,
            description: form.description || null,
            mrp: mrpVal,
            selling_price: sellVal,
            wholesale_price: form.wholesale_price ? Number(form.wholesale_price) : null,
            gst_rate: Number(form.gst_rate || 18),
            status: publishStatus,
          }),
        });
      } else {
        const created = await apiFetch("/products", {
          method: "POST",
          body: JSON.stringify({
            name: form.name.trim(),
            sku: form.sku.trim(),
            barcode: form.barcode || null,
            category_id: targetCatId,
            brand_id: form.brand_id ? Number(form.brand_id) : null,
            short_description: form.short_description || null,
            description: form.description || null,
            product_type: form.product_type,
            mrp: mrpVal,
            selling_price: sellVal,
            wholesale_price: form.wholesale_price ? Number(form.wholesale_price) : null,
            gst_rate: Number(form.gst_rate || 18),
            unit_of_measurement: form.unit_of_measurement,
            warranty_info: form.warranty_info || null,
            specifications: {
              model_number: form.model_number,
              colour: form.colour,
              size: form.size,
            },
            variants: [
              {
                sku: form.sku.trim(),
                title: form.size || form.colour || "Standard",
                colour: form.colour || null,
                size: form.size || null,
                model_name: form.model_number || null,
                mrp: mrpVal,
                selling_price: sellVal,
                wholesale_price: form.wholesale_price ? Number(form.wholesale_price) : null,
                initial_stock: Number(form.initial_stock || 0),
              },
            ],
          }),
        });
        pid = created.id;
      }

      if (pid && pendingFiles.length > 0) {
        await uploadImagesForProduct(pid);
      }

      setMsg(`Product "${form.name}" saved successfully!`);
      setPendingFiles([]);
      setMode("list");
      setForm(EMPTY_FORM);
      qc.invalidateQueries({ queryKey: ["admin-products-list"] });
      qc.invalidateQueries({ queryKey: ["products"] });
      qc.invalidateQueries({ queryKey: ["admin-dashboard"] });
    } catch (e: any) {
      setErrMsg(e.message || "Failed to save product.");
    }
  };

  const archiveMut = useMutation({
    mutationFn: (id: number) =>
      apiFetch(`/products/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "archived" }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-products-list"] }),
  });

  const deleteExistingImg = useMutation({
    mutationFn: (imgId: number) => apiFetch(`/catalogue-manager/images/${imgId}`, { method: "DELETE" }),
    onSuccess: (_d, imgId) => setExistingImages((prev) => prev.filter((i) => i.id !== imgId)),
  });

  const setPrimaryExistingImg = useMutation({
    mutationFn: ({ pid, imgId }: { pid: number; imgId: number }) =>
      apiFetch(`/catalogue-manager/products/${pid}/images/${imgId}/primary`, { method: "PATCH" }),
    onSuccess: (_d, { imgId }) =>
      setExistingImages((prev) => prev.map((i) => ({ ...i, is_primary: i.id === imgId }))),
  });

  const reorderExistingImgs = useMutation({
    mutationFn: ({ pid, imageIds }: { pid: number; imageIds: number[] }) =>
      apiFetch(`/catalogue-manager/products/${pid}/images/reorder`, {
        method: "PATCH",
        body: JSON.stringify({ image_ids: imageIds }),
      }),
    onSuccess: (_d, { imageIds }) => {
      setExistingImages((prev) => {
        const byId = new Map(prev.map((i) => [i.id, i]));
        return imageIds
          .map((id, idx) => {
            const item = byId.get(id);
            return item ? { ...item, is_primary: idx === 0 } : null;
          })
          .filter(Boolean);
      });
    },
  });

  const moveImage = (idx: number, dir: -1 | 1) => {
    if (!form.id) return;
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= existingImages.length) return;
    const copy = [...existingImages];
    const [moved] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, moved);
    reorderExistingImgs.mutate({ pid: form.id, imageIds: copy.map((i) => i.id) });
  };

  const openEdit = (p: any) => {
    setErrMsg("");
    setMsg("");
    setPendingFiles([]);
    setExistingImages(p.images || []);
    setForm({
      ...EMPTY_FORM,
      id: p.id,
      name: p.name || "",
      sku: p.sku || "",
      brand_id: p.brand_id ? String(p.brand_id) : "",
      category_id: p.category_id ? String(p.category_id) : "",
      short_description: p.short_description || "",
      description: p.description || "",
      model_number: p.model_number || "",
      warranty_info: p.warranty_info || "",
      mrp: String(p.mrp ?? ""),
      selling_price: String(p.selling_price ?? ""),
      wholesale_price: p.wholesale_price ? String(p.wholesale_price) : "",
      gst_rate: String(p.gst_rate ?? "18.00"),
      status: p.status || "active",
    });
    setMode("form");
  };

  if (mode === "form") {
    return (
      <Card className="p-6 space-y-6">
        <div className="flex items-center justify-between border-b pb-4">
          <div>
            <h2 className="text-xl font-extrabold text-[#102A56]">
              {form.id ? `Edit Product — ${form.sku}` : "Add New Product"}
            </h2>
            <p className="text-xs text-slate-500">Complete sections A–G and upload up to 5 product images</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => { setMode("list"); setForm(EMPTY_FORM); }}>
            <X className="w-4 h-4" /> Cancel
          </Button>
        </div>

        {errMsg && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700">{errMsg}</div>}

        {/* SECTION A: BASIC INFO */}
        <div className="space-y-3">
          <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#2563EB]">Section A — Basic Information</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input placeholder="Product Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm md:col-span-2" />
            <input placeholder="SKU *" disabled={!!form.id} value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm disabled:bg-slate-100" />
            <input placeholder="Barcode (Optional)" value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm" />
            <select value={form.brand_id} onChange={(e) => setForm({ ...form, brand_id: e.target.value })} className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm">
              <option value="">Select Brand (Optional)</option>
              {(brandsData?.brands || []).map((b: any) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
            <select value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value, subcategory_id: "" })} className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm">
              <option value="">Select Category *</option>
              {categories.map((c: any) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            {subcats.length > 0 && (
              <select value={form.subcategory_id} onChange={(e) => setForm({ ...form, subcategory_id: e.target.value })} className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm">
                <option value="">Select Subcategory</option>
                {subcats.map((s: any) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            )}
            <input placeholder="Short Description" value={form.short_description} onChange={(e) => setForm({ ...form, short_description: e.target.value })} className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm md:col-span-3" />
            <textarea placeholder="Full Description" rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm md:col-span-3" />
          </div>
        </div>

        {/* SECTION B: UP TO 5 PRODUCT IMAGES */}
        <div className="space-y-3">
          <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#2563EB]">
            Section B — Product Images (Max 5: JPG, JPEG, PNG, WebP)
          </h3>
          <label
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); handleFilePick(e.dataTransfer.files); }}
            className="flex flex-col items-center justify-center p-6 border-2 border-dashed border-blue-300 rounded-2xl bg-[#EFF6FF]/50 cursor-pointer hover:bg-[#EFF6FF] transition"
          >
            <Upload className="w-7 h-7 text-[#2563EB] mb-2" />
            <span className="text-sm font-bold text-[#102A56]">Drag &amp; drop or click to browse up to 5 images</span>
            <span className="text-xs text-slate-500 mt-1">
              {existingImages.length + pendingFiles.length} / 5 image slots used
            </span>
            <input type="file" multiple accept=".jpg,.jpeg,.png,.webp" className="hidden" onChange={(e) => handleFilePick(e.target.files)} />
          </label>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {existingImages.map((img, idx) => (
              <div key={img.id} className={`relative rounded-xl border p-2 bg-white ${img.is_primary ? "border-[#2563EB] ring-2 ring-[#2563EB]/20" : "border-slate-200"}`}>
                <img src={resolveMediaUrl(img.url) || img.url} alt={img.alt_text || "Product"} className="w-full h-28 object-contain rounded-lg" />
                <div className="flex items-center justify-between mt-2 text-[11px] gap-1">
                  <button
                    type="button"
                    onClick={() => form.id && setPrimaryExistingImg.mutate({ pid: form.id, imgId: img.id })}
                    className={`font-bold flex items-center gap-1 ${img.is_primary ? "text-[#2563EB]" : "text-slate-500"}`}
                  >
                    <Star className={`w-3 h-3 ${img.is_primary ? "fill-current" : ""}`} /> {img.is_primary ? "Primary" : "Primary"}
                  </button>
                  <div className="flex items-center gap-1">
                    {idx > 0 && (
                      <button type="button" onClick={() => moveImage(idx, -1)} aria-label="Move image left" className="p-0.5 rounded hover:bg-slate-100 text-slate-500">
                        <ArrowLeft className="w-3 h-3" />
                      </button>
                    )}
                    {idx < existingImages.length - 1 && (
                      <button type="button" onClick={() => moveImage(idx, 1)} aria-label="Move image right" className="p-0.5 rounded hover:bg-slate-100 text-slate-500">
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    )}
                    <button type="button" onClick={() => deleteExistingImg.mutate(img.id)} className="text-red-500 hover:text-red-700" aria-label="Delete image">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
            {pendingFiles.map((f, idx) => (
              <div key={`${f.name}-${idx}`} className={`relative rounded-xl border p-2 bg-white ${existingImages.length === 0 && primaryIdx === idx ? "border-[#2563EB]" : "border-slate-200"}`}>
                <img src={URL.createObjectURL(f)} alt={f.name} className="w-full h-28 object-contain rounded-lg" />
                <div className="flex items-center justify-between mt-2 text-[11px]">
                  <button type="button" onClick={() => setPrimaryIdx(idx)} className="font-bold text-[#2563EB]">
                    {existingImages.length === 0 && primaryIdx === idx ? "Primary" : "Make Primary"}
                  </button>
                  <button type="button" onClick={() => setPendingFiles((prev) => prev.filter((_, i) => i !== idx))} className="text-red-500">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* SECTION C, D, E, F: SPECS, PRICING, INVENTORY */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-3">
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#2563EB]">Section C &amp; F — Specifications &amp; Variant</h3>
            <div className="grid grid-cols-2 gap-3">
              <input placeholder="Model Number" value={form.model_number} onChange={(e) => setForm({ ...form, model_number: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
              <input placeholder="Colour" value={form.colour} onChange={(e) => setForm({ ...form, colour: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
              <input placeholder="Size (e.g. 2.4/2.6)" value={form.size} onChange={(e) => setForm({ ...form, size: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
              <input placeholder="Warranty Info" value={form.warranty_info} onChange={(e) => setForm({ ...form, warranty_info: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#2563EB]">Section D &amp; E — Pricing &amp; Inventory</h3>
            <div className="grid grid-cols-2 gap-3">
              <input type="number" placeholder="MRP (₹) *" value={form.mrp} onChange={(e) => setForm({ ...form, mrp: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
              <input type="number" placeholder="Retail Price (₹) *" value={form.selling_price} onChange={(e) => setForm({ ...form, selling_price: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
              <input type="number" placeholder="Wholesale Price (₹)" value={form.wholesale_price} onChange={(e) => setForm({ ...form, wholesale_price: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-200 text-sm" />
              <input type="number" placeholder="Initial Stock" disabled={!!form.id} value={form.initial_stock} onChange={(e) => setForm({ ...form, initial_stock: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-200 text-sm disabled:bg-slate-100" />
            </div>
          </div>
        </div>

        {/* SECTION G: PUBLISHING */}
        <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t">
          <Button variant="outline" disabled={uploading} onClick={() => saveProduct("draft")}>
            Save as Draft
          </Button>
          <Button disabled={uploading} onClick={() => saveProduct("active")}>
            <Check className="w-4 h-4" /> {uploading ? "Uploading Images..." : form.id ? "Save Changes" : "Publish Product"}
          </Button>
        </div>
      </Card>
    );
  }

  const items = prodData?.items || [];
  const total = prodData?.total || 0;

  return (
    <Card className="p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-[#102A56]">Product Catalogue Management ({total} Products)</h2>
          <p className="text-xs text-slate-500">Add, edit, upload up to 5 images, set retail/wholesale prices, or archive products</p>
        </div>
        <Button onClick={() => { setForm(EMPTY_FORM); setExistingImages([]); setPendingFiles([]); setMode("form"); }}>
          <Plus className="w-4 h-4" /> Add Product
        </Button>
      </div>

      {msg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-700">{msg}</div>}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search by product name, SKU, or model..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm"
          />
        </div>
        <select value={catFilter} onChange={(e) => { setCatFilter(e.target.value); setPage(1); }} className="px-3 py-2 rounded-xl border border-slate-200 text-sm">
          <option value="">All Categories</option>
          {categories.map((c: any) => (
            <option key={c.id} value={c.slug}>{c.name}</option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs font-bold uppercase text-slate-500">
            <tr>
              <th className="p-3">Image</th>
              <th className="p-3">Product &amp; SKU</th>
              <th className="p-3">Category</th>
              <th className="p-3">Brand</th>
              <th className="p-3">Retail Price</th>
              <th className="p-3">Stock</th>
              <th className="p-3">Status</th>
              <th className="p-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {isLoading ? (
              <tr><td colSpan={8} className="p-6 text-center text-slate-500">Loading products...</td></tr>
            ) : items.map((p: any) => (
              <tr key={p.id} className="hover:bg-slate-50/70">
                <td className="p-3">
                  <div className="w-12 h-12 rounded-lg border bg-white p-0.5 overflow-hidden">
                    {p.images?.[0]?.url ? (
                      <img src={resolveMediaUrl(p.images[0].url) || p.images[0].url} alt={p.name} className="w-full h-full object-contain" />
                    ) : (
                      <div className="w-full h-full bg-slate-100" />
                    )}
                  </div>
                </td>
                <td className="p-3">
                  <div className="font-bold text-[#102A56] line-clamp-1">{p.name}</div>
                  <div className="text-xs text-slate-500 font-mono">{p.sku} ({p.images?.length || 0}/5 imgs)</div>
                </td>
                <td className="p-3 text-xs">{p.category_name || "—"}</td>
                <td className="p-3 text-xs">{p.brand_name || "—"}</td>
                <td className="p-3 font-bold">
                  {Number(p.selling_price) > 0 ? `₹${Number(p.selling_price).toLocaleString("en-IN")}` : <span className="text-amber-600 text-xs">Unpriced</span>}
                </td>
                <td className="p-3 text-xs">{p.available_stock ?? 0}</td>
                <td className="p-3"><Badge tone={p.status === "active" ? "green" : "amber"}>{p.status}</Badge></td>
                <td className="p-3">
                  <div className="flex items-center gap-1.5">
                    <a href={`/products/${p.slug}`} target="_blank" rel="noreferrer" className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100" title="View">
                      <Eye className="w-3.5 h-3.5" />
                    </a>
                    <button type="button" onClick={() => openEdit(p)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-[#2563EB]" title="Edit">
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button type="button" onClick={() => archiveMut.mutate(p.id)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-red-50 text-red-600" title="Archive">
                      <Archive className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {total > 20 && (
        <div className="flex items-center justify-between pt-2 text-xs">
          <span className="text-slate-500">Page {page} of {Math.ceil(total / 20)}</span>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
            <Button size="sm" variant="outline" disabled={page >= Math.ceil(total / 20)} onClick={() => setPage((p) => p + 1)}>Next</Button>
          </div>
        </div>
      )}
    </Card>
  );
}
