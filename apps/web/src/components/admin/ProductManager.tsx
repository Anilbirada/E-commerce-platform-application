"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Search, Upload, Star, Trash2, Edit3, Archive, Eye, X, Check, ArrowLeft, ArrowRight, Sparkles, RefreshCw } from "lucide-react";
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
  cost_price: "",
  gst_rate: "18.00",
  initial_stock: "0",
  low_stock_threshold: "5",
  unit_of_measurement: "piece",
  status: "active",
  publication_status: "published",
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
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiNotice, setAiNotice] = useState("");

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
      p.set("include_drafts", "true");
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

  const handleAiDescription = async (action: string) => {
    if (!form.name.trim()) {
      setErrMsg("Enter a Product Name first so Adhya Smart Assist can write a description.");
      return;
    }
    setErrMsg("");
    setAiNotice("");
    setAiLoading(true);
    try {
      const catName = selectedParent?.name || "";
      const subName = subcats.find((s: any) => String(s.id) === String(form.subcategory_id))?.name || "";
      const brandName = (brandsData?.brands || []).find((b: any) => String(b.id) === String(form.brand_id))?.name || "";
      const res = await apiFetch("/ai/generate-description", {
        method: "POST",
        body: JSON.stringify({
          name: form.name.trim(),
          category_name: catName || undefined,
          subcategory_name: subName || undefined,
          brand_name: brandName || undefined,
          model_number: form.model_number || undefined,
          colour: form.colour || undefined,
          size: form.size || undefined,
          warranty_info: form.warranty_info || undefined,
          current_description: form.description || undefined,
          action,
        }),
      });
      setForm((prev) => ({
        ...prev,
        short_description: res.short_description || prev.short_description,
        description: res.description || prev.description,
      }));
      setAiNotice("Draft generated by Adhya Smart Assist — please review or edit before saving.");
    } catch (e: any) {
      setErrMsg(e.message || "AI generator temporarily unavailable — you can still edit the description manually.");
    } finally {
      setAiLoading(false);
    }
  };

  const DECIMAL_RE = /^\d+(\.\d{1,2})?$/;
  const INT_RE = /^\d+$/;

  const validateSectionDE = (nextForm: typeof EMPTY_FORM, isPublishing: boolean): Record<string, string> => {
    const errs: Record<string, string> = {};
    const mrpStr = nextForm.mrp.trim();
    const sellStr = nextForm.selling_price.trim();
    const wsStr = nextForm.wholesale_price.trim();
    const costStr = nextForm.cost_price.trim();
    const stockStr = nextForm.initial_stock.trim();
    const thrStr = nextForm.low_stock_threshold.trim();

    if (mrpStr !== "") {
      if (!DECIMAL_RE.test(mrpStr)) errs.mrp = "Enter a valid non-negative price (e.g. 199 or 199.50).";
      else if (isPublishing && Number(mrpStr) <= 0) errs.mrp = "MRP must be greater than ₹0 when publishing.";
    } else if (isPublishing) {
      errs.mrp = "MRP is required to publish.";
    }

    if (sellStr !== "") {
      if (!DECIMAL_RE.test(sellStr)) errs.selling_price = "Enter a valid non-negative price (e.g. 149).";
      else if (isPublishing && Number(sellStr) <= 0) errs.selling_price = "Selling price must be greater than ₹0 before publishing.";
    } else if (isPublishing) {
      errs.selling_price = "Selling price is required to publish.";
    }

    if (!errs.mrp && !errs.selling_price && mrpStr !== "" && sellStr !== "") {
      const m = Number(mrpStr);
      const s = Number(sellStr);
      if (m > 0 && s > m) {
        errs.selling_price = `Selling price (₹${s}) cannot exceed MRP (₹${m}).`;
      }
    }

    if (wsStr !== "" && !DECIMAL_RE.test(wsStr)) {
      errs.wholesale_price = "Enter a valid non-negative wholesale price (e.g. 120).";
    }
    if (costStr !== "" && !DECIMAL_RE.test(costStr)) {
      errs.cost_price = "Enter a valid non-negative purchase cost (e.g. 85.50).";
    }

    if (stockStr === "") {
      errs.initial_stock = "Stock quantity is required (enter 0 or higher).";
    } else if (!INT_RE.test(stockStr)) {
      errs.initial_stock = "Enter a whole number 0 or higher (no decimals, letters, or negatives).";
    }

    if (thrStr !== "" && !INT_RE.test(thrStr)) {
      errs.low_stock_threshold = "Enter a whole number 0 or higher (e.g. 10).";
    }
    return errs;
  };

  const updateField = (key: keyof typeof EMPTY_FORM, val: string) => {
    const next = { ...form, [key]: val };
    setForm(next);
    const liveErrs = validateSectionDE(next, false);
    setFieldErrors((prev) => ({ ...prev, [key]: liveErrs[key] || "", ...(key === "mrp" || key === "selling_price" ? { selling_price: liveErrs.selling_price || "" } : {}) }));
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
    const willPublish = publishStatus === "active" && (form.publication_status || "published") === "published";
    const errs = validateSectionDE(form, willPublish);
    setFieldErrors(errs);
    if (Object.values(errs).some(Boolean)) {
      setErrMsg("Please fix the highlighted Pricing & Inventory validation errors before saving.");
      return;
    }

    const mrpVal = form.mrp.trim() ? Number(form.mrp.trim()) : 0;
    const sellVal = form.selling_price.trim() ? Number(form.selling_price.trim()) : 0;
    const wsVal = form.wholesale_price.trim() ? Number(form.wholesale_price.trim()) : null;
    const costVal = form.cost_price.trim() ? Number(form.cost_price.trim()) : null;
    const stockVal = Number(form.initial_stock.trim());
    const lowStockVal = form.low_stock_threshold.trim() ? Number(form.low_stock_threshold.trim()) : 5;

    try {
      let pid = form.id;
      if (pid) {
        await apiFetch(`/products/${pid}`, {
          method: "PATCH",
          body: JSON.stringify({
            name: form.name.trim(),
            sku: form.sku.trim(),
            barcode: form.barcode || null,
            category_id: targetCatId,
            brand_id: form.brand_id ? Number(form.brand_id) : null,
            short_description: form.short_description || null,
            description: form.description || null,
            model_number: form.model_number || null,
            colour: form.colour || null,
            size: form.size || null,
            warranty_info: form.warranty_info || null,
            mrp: mrpVal,
            selling_price: sellVal,
            wholesale_price: wsVal,
            cost_price: costVal,
            gst_rate: Number(form.gst_rate || 18),
            stock_quantity: stockVal,
            low_stock_threshold: lowStockVal,
            status: publishStatus === "draft" ? "active" : publishStatus,
            publication_status: publishStatus === "draft" ? "draft" : form.publication_status || "published",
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
            wholesale_price: wsVal,
            cost_price: costVal ?? 0,
            low_stock_threshold: lowStockVal,
            publication_status: publishStatus === "draft" ? "draft" : form.publication_status || "published",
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
                wholesale_price: wsVal,
                initial_stock: stockVal,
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
    setAiNotice("");
    setPendingFiles([]);
    setExistingImages(p.images || []);
    const primaryVar = p.variants?.[0];
    const specs = p.specifications || {};
    // Resolve parent category vs subcategory
    let parentCatId = p.category_id ? String(p.category_id) : "";
    let subCatId = "";
    for (const c of categories) {
      const matchSub = (c.subcategories || []).find((s: any) => Number(s.id) === Number(p.category_id));
      if (matchSub) {
        parentCatId = String(c.id);
        subCatId = String(matchSub.id);
        break;
      }
    }
    setFieldErrors({});
    setForm({
      ...EMPTY_FORM,
      id: p.id,
      name: p.name || "",
      sku: p.sku || "",
      barcode: primaryVar?.barcode || "",
      brand_id: p.brand_id ? String(p.brand_id) : "",
      category_id: parentCatId,
      subcategory_id: subCatId,
      short_description: p.short_description || "",
      description: p.description || "",
      model_number: p.model_number || primaryVar?.model_name || specs.model_number || "",
      colour: primaryVar?.colour || specs.colour || "",
      size: primaryVar?.size || specs.size || "",
      warranty_info: p.warranty_info || "",
      mrp: p.mrp !== undefined && p.mrp !== null ? String(p.mrp) : "",
      selling_price: p.selling_price !== undefined && p.selling_price !== null ? String(p.selling_price) : "",
      wholesale_price: p.wholesale_price !== undefined && p.wholesale_price !== null ? String(p.wholesale_price) : "",
      cost_price: p.cost_price !== undefined && p.cost_price !== null ? String(p.cost_price) : "",
      gst_rate: String(p.gst_rate ?? "18.00"),
      initial_stock: String(primaryVar?.available_stock ?? p.available_stock ?? 0),
      low_stock_threshold: String(p.low_stock_threshold ?? 5),
      status: p.status || "active",
      publication_status: p.publication_status || "published",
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
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#2563EB]">Section A — Basic Information</h3>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-50 text-[#7C3AED] text-xs font-bold border border-purple-200">
                <Sparkles className="w-3.5 h-3.5" /> Adhya Smart Assist
              </span>
              <button
                type="button"
                disabled={aiLoading}
                onClick={() => handleAiDescription("generate")}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white hover:bg-purple-50 text-[#7C3AED] text-xs font-extrabold border border-purple-300 shadow-sm transition-colors disabled:opacity-50"
              >
                {aiLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                {aiLoading ? "Writing..." : "Write for Me"}
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Product Name *</label>
              <input placeholder="Product Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">SKU *</label>
              <input placeholder="SKU *" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Barcode (Optional)</label>
              <input placeholder="Barcode (Optional)" value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Brand</label>
              <select value={form.brand_id} onChange={(e) => setForm({ ...form, brand_id: e.target.value })} className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm">
                <option value="">Select Brand (Optional)</option>
                {(brandsData?.brands || []).map((b: any) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Category *</label>
              <select value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value, subcategory_id: "" })} className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm">
                <option value="">Select Category *</option>
                {categories.map((c: any) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            {subcats.length > 0 && (
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Subcategory</label>
                <select value={form.subcategory_id} onChange={(e) => setForm({ ...form, subcategory_id: e.target.value })} className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm">
                  <option value="">Select Subcategory</option>
                  {subcats.map((s: any) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
            )}
            <div className="md:col-span-3">
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Short Description</label>
              <input placeholder="Short Description" value={form.short_description} onChange={(e) => setForm({ ...form, short_description: e.target.value })} className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div className="md:col-span-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-[11px] font-bold text-slate-600">
                  Full Description ({form.description.length} / 4096)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: "rewrite", label: "Rewrite" },
                    { id: "shorter", label: "Shorter" },
                    { id: "attractive", label: "More Attractive" },
                    { id: "seo", label: "Improve SEO" },
                    { id: "translate_kn", label: "ಕನ್ನಡ" },
                    { id: "translate_hi", label: "हिन्दी" },
                    { id: "translate_en", label: "English" },
                  ].map((act) => (
                    <button
                      key={act.id}
                      type="button"
                      disabled={aiLoading}
                      onClick={() => handleAiDescription(act.id)}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-purple-100 text-[11px] font-bold text-slate-700 hover:text-[#7C3AED] transition-colors disabled:opacity-50"
                    >
                      {act.label}
                    </button>
                  ))}
                </div>
              </div>
              <textarea placeholder="Full Description — or click '✨ Write for Me' above" rows={4} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm" />
              {aiNotice && <div className="text-[11px] font-semibold text-[#7C3AED] bg-purple-50 px-3 py-1.5 rounded-lg">{aiNotice}</div>}
            </div>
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
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Model Number</label>
                <input placeholder="Model Number" value={form.model_number} onChange={(e) => setForm({ ...form, model_number: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Colour / Finish</label>
                <input placeholder="Colour" value={form.colour} onChange={(e) => setForm({ ...form, colour: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Size</label>
                <input placeholder="Size (e.g. 2.4/2.6)" value={form.size} onChange={(e) => setForm({ ...form, size: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Warranty Info</label>
                <input placeholder="Warranty Info" value={form.warranty_info} onChange={(e) => setForm({ ...form, warranty_info: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#2563EB]">Section D &amp; E — Pricing &amp; Inventory</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-bold text-[#102A56] mb-1">MRP (₹) *</label>
                <div className={`flex items-center rounded-xl border bg-white px-3 transition-all focus-within:ring-2 focus-within:ring-blue-100 ${fieldErrors.mrp ? "border-red-400 focus-within:border-red-500" : "border-slate-300 focus-within:border-[#2563EB]"}`}>
                  <span className="text-sm font-bold text-slate-500 mr-1.5 select-none">₹</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="Enter MRP (e.g. 199)"
                    value={form.mrp}
                    onChange={(e) => updateField("mrp", e.target.value)}
                    className="w-full py-2.5 text-sm font-semibold text-[#102A56] bg-transparent outline-none"
                  />
                </div>
                {fieldErrors.mrp && <p className="text-[11px] font-semibold text-red-600 mt-1">{fieldErrors.mrp}</p>}
              </div>

              <div>
                <label className="block text-xs font-bold text-[#102A56] mb-1">Selling Price (₹) *</label>
                <div className={`flex items-center rounded-xl border bg-white px-3 transition-all focus-within:ring-2 focus-within:ring-blue-100 ${fieldErrors.selling_price ? "border-red-400 focus-within:border-red-500" : "border-blue-300 focus-within:border-[#2563EB]"}`}>
                  <span className="text-sm font-bold text-[#2563EB] mr-1.5 select-none">₹</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="Enter Selling Price (e.g. 149)"
                    value={form.selling_price}
                    onChange={(e) => updateField("selling_price", e.target.value)}
                    className="w-full py-2.5 text-sm font-bold text-[#102A56] bg-transparent outline-none"
                  />
                </div>
                {fieldErrors.selling_price && <p className="text-[11px] font-semibold text-red-600 mt-1">{fieldErrors.selling_price}</p>}
              </div>

              <div>
                <label className="block text-xs font-bold text-[#102A56] mb-1">Wholesale Price (₹)</label>
                <div className={`flex items-center rounded-xl border bg-white px-3 transition-all focus-within:ring-2 focus-within:ring-blue-100 ${fieldErrors.wholesale_price ? "border-red-400 focus-within:border-red-500" : "border-slate-300 focus-within:border-[#2563EB]"}`}>
                  <span className="text-sm font-bold text-slate-500 mr-1.5 select-none">₹</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="Enter Wholesale Price (e.g. 120)"
                    value={form.wholesale_price}
                    onChange={(e) => updateField("wholesale_price", e.target.value)}
                    className="w-full py-2.5 text-sm font-semibold text-[#102A56] bg-transparent outline-none"
                  />
                </div>
                {fieldErrors.wholesale_price && <p className="text-[11px] font-semibold text-red-600 mt-1">{fieldErrors.wholesale_price}</p>}
              </div>

              <div>
                <label className="block text-xs font-bold text-[#102A56] mb-1">Purchase Cost (₹)</label>
                <div className={`flex items-center rounded-xl border bg-white px-3 transition-all focus-within:ring-2 focus-within:ring-blue-100 ${fieldErrors.cost_price ? "border-red-400 focus-within:border-red-500" : "border-amber-300 focus-within:border-[#2563EB]"}`}>
                  <span className="text-sm font-bold text-amber-600 mr-1.5 select-none">₹</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="Enter Purchase Cost (e.g. 85.50)"
                    value={form.cost_price}
                    onChange={(e) => updateField("cost_price", e.target.value)}
                    className="w-full py-2.5 text-sm font-semibold text-[#102A56] bg-transparent outline-none"
                  />
                </div>
                {fieldErrors.cost_price && <p className="text-[11px] font-semibold text-red-600 mt-1">{fieldErrors.cost_price}</p>}
              </div>

              <div>
                <label className="block text-xs font-bold text-[#102A56] mb-1">Stock Quantity *</label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="Enter Stock Quantity (e.g. 100)"
                  value={form.initial_stock}
                  onChange={(e) => updateField("initial_stock", e.target.value)}
                  className={`w-full px-3 py-2.5 rounded-xl border bg-white text-sm font-bold text-[#102A56] outline-none transition-all focus:ring-2 focus:ring-blue-100 ${fieldErrors.initial_stock ? "border-red-400 focus:border-red-500" : "border-emerald-400 focus:border-[#2563EB]"}`}
                />
                {fieldErrors.initial_stock && <p className="text-[11px] font-semibold text-red-600 mt-1">{fieldErrors.initial_stock}</p>}
              </div>

              <div>
                <label className="block text-xs font-bold text-[#102A56] mb-1">Low-Stock Alert Threshold</label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="Enter Alert Threshold (e.g. 10)"
                  value={form.low_stock_threshold}
                  onChange={(e) => updateField("low_stock_threshold", e.target.value)}
                  className={`w-full px-3 py-2.5 rounded-xl border bg-white text-sm font-semibold text-[#102A56] outline-none transition-all focus:ring-2 focus:ring-blue-100 ${fieldErrors.low_stock_threshold ? "border-red-400 focus:border-red-500" : "border-slate-300 focus:border-[#2563EB]"}`}
                />
                {fieldErrors.low_stock_threshold && <p className="text-[11px] font-semibold text-red-600 mt-1">{fieldErrors.low_stock_threshold}</p>}
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-[#102A56] mb-1">Publication Status</label>
                <select value={form.publication_status} onChange={(e) => setForm({ ...form, publication_status: e.target.value })} className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-[#102A56] focus:border-[#2563EB] focus:ring-2 focus:ring-blue-100 outline-none">
                  <option value="published">Published (Live)</option>
                  <option value="draft">Draft (Hidden)</option>
                  <option value="unpublished">Unpublished</option>
                </select>
              </div>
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
