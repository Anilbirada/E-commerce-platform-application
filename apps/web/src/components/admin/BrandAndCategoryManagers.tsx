"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Plus, Edit3, Trash2, Search, Upload, Check, X, Layers, Tag, MapPin, Download, Settings, Eye,
} from "lucide-react";
import { apiFetch, API_BASE } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { Badge, Button, Card } from "@/components/ui/DesignSystem";
import { resolveMediaUrl } from "@/components/ui/ProductVisual";

/* ============================================================================
   1. COMPLETE BRAND MANAGEMENT PANEL (Feature 1)
   ============================================================================ */
export function BrandManagerPanel() {
  const qc = useQueryClient();
  const { accessToken } = useAuthStore();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [editing, setEditing] = useState<any | null>(null);
  const [viewProductsBrand, setViewProductsBrand] = useState<any | null>(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const { data } = useQuery({
    queryKey: ["admin-brands-full"],
    queryFn: () => apiFetch("/brands?include_inactive=true"),
  });

  const { data: brandProds } = useQuery({
    queryKey: ["brand-products", viewProductsBrand?.id],
    queryFn: () => apiFetch(`/brands/${viewProductsBrand.id}/products`),
    enabled: Boolean(viewProductsBrand?.id),
  });

  const createBrand = useMutation({
    mutationFn: () =>
      apiFetch("/brands", {
        method: "POST",
        body: JSON.stringify({ name: newName.trim(), description: newDesc.trim() || undefined }),
      }),
    onSuccess: () => {
      setNewName("");
      setNewDesc("");
      setErr("");
      setMsg("Brand created successfully.");
      qc.invalidateQueries({ queryKey: ["admin-brands-full"] });
      qc.invalidateQueries({ queryKey: ["admin-brands"] });
    },
    onError: (e: any) => setErr(e.message),
  });

  const updateBrand = useMutation({
    mutationFn: (payload: { id: number; name?: string; description?: string; is_active?: boolean }) =>
      apiFetch(`/brands/${payload.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: payload.name,
          description: payload.description,
          is_active: payload.is_active,
        }),
      }),
    onSuccess: () => {
      setEditing(null);
      setErr("");
      setMsg("Brand updated and synced live to customer storefront.");
      qc.invalidateQueries({ queryKey: ["admin-brands-full"] });
      qc.invalidateQueries({ queryKey: ["products"] });
      qc.invalidateQueries({ queryKey: ["storefront-bff"] });
    },
    onError: (e: any) => setErr(e.message),
  });

  const uploadLogo = async (brandId: number, file: File) => {
    setErr("");
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`${API_BASE}/brands/${brandId}/logo`, {
      method: "POST",
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      body: fd,
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setErr(d.detail || "Logo upload failed");
      return;
    }
    setMsg("Brand logo updated.");
    qc.invalidateQueries({ queryKey: ["admin-brands-full"] });
  };

  const brands = (data?.brands || []).filter((b: any) => {
    const matchQ = !search.trim() || b.name.toLowerCase().includes(search.trim().toLowerCase());
    const matchStatus =
      statusFilter === "all" || (statusFilter === "active" ? b.is_active : !b.is_active);
    return matchQ && matchStatus;
  });

  return (
    <div className="space-y-5">
      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-extrabold text-[#102A56] flex items-center gap-2">
              <Tag className="w-5 h-5 text-[#2563EB]" /> Brand Management ({brands.length})
            </h2>
            <p className="text-xs text-slate-500">Add, rename, upload logos, activate/deactivate brands — updates reflect live across all products.</p>
          </div>
        </div>
        {msg && <div className="p-3 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-bold">{msg}</div>}
        {err && <div className="p-3 rounded-xl bg-red-50 text-red-700 text-xs font-bold">{err}</div>}

        {/* Add Brand Form */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-2xl border border-slate-200/80">
          <input
            placeholder="New Brand Name *"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
          />
          <input
            placeholder="Brand Description (Optional)"
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm md:col-span-2"
          />
          <Button
            size="sm"
            disabled={!newName.trim() || createBrand.isPending}
            onClick={() => createBrand.mutate()}
          >
            <Plus className="w-4 h-4" /> Add Brand
          </Button>
        </div>

        {/* Search & Filter */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              placeholder="Search brands..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="inactive">Inactive Only</option>
          </select>
        </div>

        {/* Brands Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs font-bold uppercase text-slate-500">
              <tr>
                <th className="p-3">Logo</th>
                <th className="p-3">Brand Name &amp; Description</th>
                <th className="p-3">Products</th>
                <th className="p-3">Status</th>
                <th className="p-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {brands.map((b: any) => {
                const isEdit = editing?.id === b.id;
                return (
                  <tr key={b.id} className="hover:bg-slate-50/70">
                    <td className="p-3">
                      <div className="w-11 h-11 rounded-xl border bg-white flex items-center justify-center overflow-hidden p-1">
                        {b.logo_url ? (
                          <img src={resolveMediaUrl(b.logo_url) || b.logo_url} alt={b.name} className="w-full h-full object-contain" />
                        ) : (
                          <Tag className="w-4 h-4 text-slate-400" />
                        )}
                      </div>
                    </td>
                    <td className="p-3">
                      {isEdit ? (
                        <div className="space-y-1.5">
                          <input
                            value={editing.name}
                            onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-blue-300 text-sm font-bold"
                          />
                          <input
                            value={editing.description || ""}
                            onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                            placeholder="Description"
                            className="w-full px-2.5 py-1 rounded-lg border border-slate-200 text-xs"
                          />
                        </div>
                      ) : (
                        <>
                          <div className="font-bold text-[#102A56]">{b.name}</div>
                          <div className="text-xs text-slate-500">{b.description || b.slug}</div>
                        </>
                      )}
                    </td>
                    <td className="p-3">
                      <button
                        type="button"
                        onClick={() => setViewProductsBrand(b)}
                        className="text-xs font-bold text-[#2563EB] hover:underline inline-flex items-center gap-1"
                      >
                        <Eye className="w-3.5 h-3.5" /> {b.product_count} products
                      </button>
                    </td>
                    <td className="p-3">
                      <Badge tone={b.is_active ? "green" : "amber"}>{b.is_active ? "Active" : "Inactive"}</Badge>
                    </td>
                    <td className="p-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isEdit ? (
                          <>
                            <Button
                              size="sm"
                              onClick={() =>
                                updateBrand.mutate({ id: b.id, name: editing.name, description: editing.description })
                              }
                            >
                              <Check className="w-3.5 h-3.5" /> Save
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => setEditing(null)}>
                              <X className="w-3.5 h-3.5" />
                            </Button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => setEditing({ ...b })}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-xs font-bold text-[#2563EB] inline-flex items-center gap-1"
                            >
                              <Edit3 className="w-3.5 h-3.5" /> Edit
                            </button>
                            <label className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer inline-flex items-center gap-1">
                              <Upload className="w-3.5 h-3.5" /> Logo
                              <input
                                type="file"
                                accept=".jpg,.jpeg,.png,.webp"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) uploadLogo(b.id, f);
                                }}
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => updateBrand.mutate({ id: b.id, is_active: !b.is_active })}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-amber-50 text-xs font-semibold text-slate-700"
                            >
                              {b.is_active ? "Deactivate" : "Activate"}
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
      </Card>

      {viewProductsBrand && (
        <Card className="p-5 space-y-3 border-blue-200 bg-blue-50/30">
          <div className="flex items-center justify-between">
            <h3 className="font-extrabold text-sm text-[#102A56]">
              Products Linked to &quot;{viewProductsBrand.name}&quot;
            </h3>
            <button type="button" onClick={() => setViewProductsBrand(null)} className="text-xs font-bold text-slate-500">
              Close
            </button>
          </div>
          {(brandProds?.products || []).length === 0 ? (
            <p className="text-xs text-slate-500">No products currently assigned to this brand.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(brandProds?.products || []).map((p: any) => (
                <div key={p.id} className="p-2.5 rounded-xl bg-white border border-slate-200 text-xs">
                  <div className="font-bold text-[#102A56] truncate">{p.name}</div>
                  <div className="text-slate-500 font-mono">{p.sku} · ₹{p.selling_price}</div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

/* ============================================================================
   2. COMPLETE CATEGORY & SUBCATEGORY MANAGER (Feature 2)
   ============================================================================ */
export function CategorySubcategoryManagerPanel() {
  const qc = useQueryClient();
  const { accessToken } = useAuthStore();
  const [search, setSearch] = useState("");
  const [newName, setNewName] = useState("");
  const [newParentId, setNewParentId] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [editing, setEditing] = useState<any | null>(null);
  const [reassignTarget, setReassignTarget] = useState<{ cat: any; toId: string } | null>(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const { data } = useQuery({
    queryKey: ["admin-categories-full"],
    queryFn: () => apiFetch("/categories?include_inactive=true"),
  });

  const roots = data?.categories || [];

  const createCat = useMutation({
    mutationFn: () =>
      apiFetch("/categories", {
        method: "POST",
        body: JSON.stringify({
          name: newName.trim(),
          parent_id: newParentId ? Number(newParentId) : undefined,
          description: newDesc.trim() || undefined,
        }),
      }),
    onSuccess: () => {
      setNewName("");
      setNewDesc("");
      setErr("");
      setMsg(newParentId ? "Subcategory created and synced live." : "Category created and synced live.");
      qc.invalidateQueries({ queryKey: ["admin-categories-full"] });
      qc.invalidateQueries({ queryKey: ["categories"] });
    },
    onError: (e: any) => setErr(e.message),
  });

  const updateCat = useMutation({
    mutationFn: (payload: any) =>
      apiFetch(`/categories/${payload.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: payload.name,
          description: payload.description,
          parent_id: payload.parent_id,
          display_order: payload.display_order,
          is_active: payload.is_active,
        }),
      }),
    onSuccess: () => {
      setEditing(null);
      setErr("");
      setMsg("Category/subcategory updated live.");
      qc.invalidateQueries({ queryKey: ["admin-categories-full"] });
      qc.invalidateQueries({ queryKey: ["categories"] });
    },
    onError: (e: any) => setErr(e.message),
  });

  const removeCat = useMutation({
    mutationFn: ({ id, reassignTo }: { id: number; reassignTo?: number }) =>
      apiFetch(
        reassignTo ? `/categories/${id}?reassign_to_category_id=${reassignTo}` : `/categories/${id}`,
        { method: "DELETE" }
      ),
    onSuccess: (res: any) => {
      setReassignTarget(null);
      setErr("");
      setMsg(res?.message || "Subcategory removed.");
      qc.invalidateQueries({ queryKey: ["admin-categories-full"] });
      qc.invalidateQueries({ queryKey: ["categories"] });
    },
    onError: (e: any) => setErr(e.message),
  });

  const uploadCatImg = async (catId: number, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`${API_BASE}/categories/${catId}/image`, {
      method: "POST",
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      body: fd,
    });
    if (res.ok) {
      setMsg("Category image uploaded.");
      qc.invalidateQueries({ queryKey: ["admin-categories-full"] });
      qc.invalidateQueries({ queryKey: ["categories"] });
    }
  };

  return (
    <Card className="p-6 space-y-5">
      <div>
        <h2 className="text-xl font-extrabold text-[#102A56] flex items-center gap-2">
          <Layers className="w-5 h-5 text-[#2563EB]" /> Categories &amp; Subcategories Manager
        </h2>
        <p className="text-xs text-slate-500">Add, edit, reorder, upload images, or safely remove/reassign subcategories with live storefront sync.</p>
      </div>
      {msg && <div className="p-3 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-bold">{msg}</div>}
      {err && <div className="p-3 rounded-xl bg-red-50 text-red-700 text-xs font-bold">{err}</div>}

      {/* Add Category / Subcategory */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-2xl border border-slate-200/80">
        <select
          value={newParentId}
          onChange={(e) => setNewParentId(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
        >
          <option value="">Top-Level Category</option>
          {roots.map((r: any) => (
            <option key={r.id} value={r.id}>Subcategory of: {r.name}</option>
          ))}
        </select>
        <input
          placeholder={newParentId ? "New Subcategory Name *" : "New Category Name *"}
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
        />
        <input
          placeholder="Description (Optional)"
          value={newDesc}
          onChange={(e) => setNewDesc(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
        />
        <Button size="sm" disabled={!newName.trim() || createCat.isPending} onClick={() => createCat.mutate()}>
          <Plus className="w-4 h-4" /> {newParentId ? "Add Subcategory" : "Add Category"}
        </Button>
      </div>

      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          placeholder="Filter categories or subcategories..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm"
        />
      </div>

      {/* Reassign modal if subcategory has products */}
      {reassignTarget && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-3">
          <div className="text-xs font-bold text-amber-900">
            &quot;{reassignTarget.cat.name}&quot; has {reassignTarget.cat.product_count} product(s). Choose a target category to safely reassign them before archiving:
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={reassignTarget.toId}
              onChange={(e) => setReassignTarget({ ...reassignTarget, toId: e.target.value })}
              className="px-3 py-2 rounded-xl border border-amber-300 bg-white text-sm"
            >
              <option value="">Select Target Category</option>
              {roots
                .filter((r: any) => r.id !== reassignTarget.cat.id)
                .map((r: any) => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))}
            </select>
            <Button
              size="sm"
              disabled={!reassignTarget.toId}
              onClick={() => removeCat.mutate({ id: reassignTarget.cat.id, reassignTo: Number(reassignTarget.toId) })}
            >
              Reassign &amp; Archive
            </Button>
            <Button size="sm" variant="outline" onClick={() => setReassignTarget(null)}>Cancel</Button>
          </div>
        </div>
      )}

      {/* Tree list */}
      <div className="space-y-3">
        {roots
          .filter((r: any) => {
            if (!search.trim()) return true;
            const q = search.trim().toLowerCase();
            return (
              r.name.toLowerCase().includes(q) ||
              (r.subcategories || []).some((s: any) => s.name.toLowerCase().includes(q))
            );
          })
          .map((cat: any) => (
            <div key={cat.id} className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
              <div className="p-4 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  {editing?.id === cat.id ? (
                    <input
                      value={editing.name}
                      onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                      className="px-2.5 py-1 rounded-lg border border-blue-300 text-sm font-bold"
                    />
                  ) : (
                    <div>
                      <div className="font-extrabold text-sm text-[#102A56]">{cat.name}</div>
                      <div className="text-xs text-slate-500">
                        {cat.product_count} products · {(cat.subcategories || []).length} subcategories
                      </div>
                    </div>
                  )}
                  <Badge tone={cat.is_active ? "green" : "amber"}>{cat.is_active ? "Active" : "Inactive"}</Badge>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {editing?.id === cat.id ? (
                    <>
                      <Button size="sm" onClick={() => updateCat.mutate(editing)}>Save</Button>
                      <Button size="sm" variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
                    </>
                  ) : (
                    <>
                      <button type="button" onClick={() => setEditing({ ...cat })} className="px-2.5 py-1 rounded-lg border text-xs font-bold text-[#2563EB] hover:bg-blue-50">
                        Edit
                      </button>
                      <label className="px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer hover:bg-slate-100">
                        Image
                        <input type="file" accept=".jpg,.jpeg,.png,.webp" className="hidden" onChange={(e) => e.target.files?.[0] && uploadCatImg(cat.id, e.target.files[0])} />
                      </label>
                      <button
                        type="button"
                        onClick={() => updateCat.mutate({ id: cat.id, is_active: !cat.is_active })}
                        className="px-2.5 py-1 rounded-lg border text-xs font-semibold hover:bg-amber-50"
                      >
                        {cat.is_active ? "Deactivate" : "Activate"}
                      </button>
                    </>
                  )}
                </div>
              </div>

              {(cat.subcategories || []).length > 0 && (
                <div className="divide-y divide-slate-100 px-4">
                  {cat.subcategories.map((sub: any) => (
                    <div key={sub.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 pl-4">
                      <div className="flex items-center gap-2">
                        {editing?.id === sub.id ? (
                          <input
                            value={editing.name}
                            onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                            className="px-2 py-1 rounded-lg border border-blue-300 text-xs font-bold"
                          />
                        ) : (
                          <span className="text-sm font-semibold text-slate-700">↳ {sub.name}</span>
                        )}
                        <span className="text-xs text-slate-400">({sub.product_count} products)</span>
                        <Badge tone={sub.is_active ? "green" : "amber"}>{sub.is_active ? "Active" : "Inactive"}</Badge>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {editing?.id === sub.id ? (
                          <>
                            <Button size="sm" onClick={() => updateCat.mutate(editing)}>Save</Button>
                            <Button size="sm" variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
                          </>
                        ) : (
                          <>
                            <button type="button" onClick={() => setEditing({ ...sub })} className="px-2 py-1 rounded-lg border text-xs font-bold text-[#2563EB] hover:bg-blue-50">
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => updateCat.mutate({ id: sub.id, is_active: !sub.is_active })}
                              className="px-2 py-1 rounded-lg border text-xs font-semibold hover:bg-amber-50"
                            >
                              {sub.is_active ? "Disable" : "Enable"}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (sub.product_count > 0) {
                                  setReassignTarget({ cat: sub, toId: String(cat.id) });
                                } else {
                                  removeCat.mutate({ id: sub.id });
                                }
                              }}
                              className="px-2 py-1 rounded-lg border border-red-200 text-xs font-bold text-red-600 hover:bg-red-50 inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" /> Remove
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
      </div>
    </Card>
  );
}

/* ============================================================================
   3. DELIVERY POLICY (₹500 MIN) & BENGALURU 5-ZONE / 110-LOCALITY MANAGER
   ============================================================================ */
export function DeliveryPolicyAndZonesPanel() {
  const qc = useQueryClient();
  const { accessToken } = useAuthStore();
  const [zoneFilter, setZoneFilter] = useState<string>("");
  const [locSearch, setLocSearch] = useState("");
  const [minVal, setMinVal] = useState("");
  const [delCharge, setDelCharge] = useState("");
  const [newLoc, setNewLoc] = useState({ zone_id: "", locality_name: "", pincode: "" });
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const { data: settingsData } = useQuery({
    queryKey: ["delivery-settings"],
    queryFn: () => apiFetch("/delivery/settings"),
  });

  const { data: zonesData } = useQuery({
    queryKey: ["bengaluru-zones-admin"],
    queryFn: () => apiFetch("/delivery/bengaluru/zones?include_inactive=true"),
  });

  const { data: locsData } = useQuery({
    queryKey: ["bengaluru-localities-admin", zoneFilter, locSearch],
    queryFn: () => {
      const p = new URLSearchParams();
      p.set("include_inactive", "true");
      if (zoneFilter) p.set("zone_id", zoneFilter);
      if (locSearch.trim()) p.set("q", locSearch.trim());
      return apiFetch(`/delivery/bengaluru/localities?${p.toString()}`);
    },
  });

  const savePolicy = useMutation({
    mutationFn: (payload: any) =>
      apiFetch("/delivery/settings", { method: "PATCH", body: JSON.stringify(payload) }),
    onSuccess: () => {
      setErr("");
      setMsg("Delivery policy updated and audit-logged.");
      qc.invalidateQueries({ queryKey: ["delivery-settings"] });
      qc.invalidateQueries({ queryKey: ["cart"] });
    },
    onError: (e: any) => setErr(e.message),
  });

  const addLocality = useMutation({
    mutationFn: () =>
      apiFetch("/delivery/admin/localities", {
        method: "POST",
        body: JSON.stringify({
          zone_id: Number(newLoc.zone_id),
          locality_name: newLoc.locality_name.trim(),
          pincode: newLoc.pincode.trim(),
        }),
      }),
    onSuccess: () => {
      setNewLoc({ zone_id: "", locality_name: "", pincode: "" });
      setErr("");
      setMsg("Bengaluru locality added.");
      qc.invalidateQueries({ queryKey: ["bengaluru-localities-admin"] });
      qc.invalidateQueries({ queryKey: ["bengaluru-zones-admin"] });
    },
    onError: (e: any) => setErr(e.message),
  });

  const toggleLocality = useMutation({
    mutationFn: ({ id, is_active }: { id: number; is_active: boolean }) =>
      apiFetch(`/delivery/admin/localities/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_active }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["bengaluru-localities-admin"] });
      qc.invalidateQueries({ queryKey: ["bengaluru-zones-admin"] });
    },
  });

  const exportCsv = async () => {
    const res = await fetch(`${API_BASE}/delivery/admin/localities/export-csv`, {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "bengaluru_localities_master.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const importCsv = async (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`${API_BASE}/delivery/admin/localities/import-csv`, {
      method: "POST",
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      body: fd,
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      setMsg(`CSV imported: ${d.created} created, ${d.updated} updated.`);
      qc.invalidateQueries({ queryKey: ["bengaluru-localities-admin"] });
      qc.invalidateQueries({ queryKey: ["bengaluru-zones-admin"] });
    } else {
      setErr(d.detail || "CSV import failed");
    }
  };

  const zones = zonesData?.zones || [];
  const localities = locsData?.localities || [];

  return (
    <div className="space-y-6">
      {msg && <div className="p-3 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-bold">{msg}</div>}
      {err && <div className="p-3 rounded-xl bg-red-50 text-red-700 text-xs font-bold">{err}</div>}

      {/* Delivery Policy Settings (₹500 Min) */}
      <Card className="p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-extrabold text-[#102A56] flex items-center gap-2">
              <Settings className="w-5 h-5 text-[#2563EB]" /> Home Delivery Policy Settings (Super Admin)
            </h2>
            <p className="text-xs text-slate-500">
              Current Policy: Minimum ₹{settingsData?.minimum_order_value ?? 500} for Home Delivery · Delivery Charge ₹{settingsData?.delivery_charge ?? 0} (FREE) · Store Pickup {settingsData?.store_pickup_enabled ? "Enabled" : "Disabled"}
            </p>
          </div>
          <Badge tone="green">Min ₹{settingsData?.minimum_order_value ?? 500} · FREE Delivery</Badge>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Min Home Delivery (₹)</label>
            <input
              type="number"
              placeholder={String(settingsData?.minimum_order_value ?? 500)}
              value={minVal}
              onChange={(e) => setMinVal(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Delivery Charge (₹)</label>
            <input
              type="number"
              placeholder={String(settingsData?.delivery_charge ?? 0)}
              value={delCharge}
              onChange={(e) => setDelCharge(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <Button
            size="sm"
            onClick={() =>
              savePolicy.mutate({
                minimum_order_value: minVal ? Number(minVal) : undefined,
                delivery_charge: delCharge !== "" ? Number(delCharge) : undefined,
              })
            }
          >
            Save Delivery Policy
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              savePolicy.mutate({
                home_delivery_minimum_enabled: !(settingsData?.home_delivery_minimum_enabled ?? true),
              })
            }
          >
            {settingsData?.home_delivery_minimum_enabled ? "Disable Min Rule" : "Enable Min Rule"}
          </Button>
        </div>
      </Card>

      {/* Bengaluru 5 Zones & 110 Verified Localities */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-[#102A56] flex items-center gap-2">
              <MapPin className="w-5 h-5 text-[#2563EB]" /> Bengaluru Zones &amp; Localities ({locsData?.total ?? 0} verified)
            </h2>
            <p className="text-xs text-slate-500">Manage all 5 Bengaluru zones and 110+ verified localities with PIN validation and CSV import/export.</p>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={exportCsv}>
              <Download className="w-4 h-4" /> Export CSV
            </Button>
            <label className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-[#102A56] cursor-pointer inline-flex items-center gap-1.5">
              <Upload className="w-4 h-4" /> Import CSV
              <input type="file" accept=".csv" className="hidden" onChange={(e) => e.target.files?.[0] && importCsv(e.target.files[0])} />
            </label>
          </div>
        </div>

        {/* 5 Zone Filter Pills */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setZoneFilter("")}
            className={`px-3 py-1.5 rounded-full text-xs font-bold border transition ${!zoneFilter ? "bg-[#2563EB] text-white border-[#2563EB]" : "bg-white text-slate-700 border-slate-200"}`}
          >
            All Zones
          </button>
          {zones.map((z: any) => (
            <button
              key={z.id}
              type="button"
              onClick={() => setZoneFilter(String(z.id))}
              className={`px-3 py-1.5 rounded-full text-xs font-bold border transition ${zoneFilter === String(z.id) ? "bg-[#2563EB] text-white border-[#2563EB]" : "bg-white text-slate-700 border-slate-200"}`}
            >
              {z.zone_name} ({z.locality_count})
            </button>
          ))}
        </div>

        {/* Add Locality */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-2xl border border-slate-200/80">
          <select
            value={newLoc.zone_id}
            onChange={(e) => setNewLoc({ ...newLoc, zone_id: e.target.value })}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
          >
            <option value="">Select Zone *</option>
            {zones.map((z: any) => (
              <option key={z.id} value={z.id}>{z.zone_name}</option>
            ))}
          </select>
          <input
            placeholder="Locality Name *"
            value={newLoc.locality_name}
            onChange={(e) => setNewLoc({ ...newLoc, locality_name: e.target.value })}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
          />
          <input
            placeholder="6-digit PIN *"
            maxLength={6}
            value={newLoc.pincode}
            onChange={(e) => setNewLoc({ ...newLoc, pincode: e.target.value })}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-mono"
          />
          <Button
            size="sm"
            disabled={!newLoc.zone_id || !newLoc.locality_name.trim() || !newLoc.pincode.trim()}
            onClick={() => addLocality.mutate()}
          >
            <Plus className="w-4 h-4" /> Add Locality
          </Button>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            placeholder="Search locality name or PIN code..."
            value={locSearch}
            onChange={(e) => setLocSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm"
          />
        </div>

        <div className="max-h-96 overflow-y-auto border border-slate-200 rounded-xl">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 uppercase font-bold text-slate-500 sticky top-0">
              <tr>
                <th className="p-2.5">Locality</th>
                <th className="p-2.5">Zone</th>
                <th className="p-2.5">PIN</th>
                <th className="p-2.5">Source</th>
                <th className="p-2.5">Status</th>
                <th className="p-2.5">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {localities.map((l: any) => (
                <tr key={l.id} className="hover:bg-slate-50/70">
                  <td className="p-2.5 font-bold text-[#102A56]">{l.locality_name}</td>
                  <td className="p-2.5 text-slate-600">{l.zone_name}</td>
                  <td className="p-2.5 font-mono font-semibold">{l.pincode}</td>
                  <td className="p-2.5 text-slate-500">{l.data_source}</td>
                  <td className="p-2.5">
                    <Badge tone={l.is_active ? "green" : "amber"}>{l.is_active ? "Active" : "Inactive"}</Badge>
                  </td>
                  <td className="p-2.5">
                    <button
                      type="button"
                      onClick={() => toggleLocality.mutate({ id: l.id, is_active: !l.is_active })}
                      className="px-2 py-1 rounded-lg border text-xs font-semibold hover:bg-slate-100"
                    >
                      {l.is_active ? "Deactivate" : "Activate"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
