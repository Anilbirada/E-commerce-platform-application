"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MapPin, Plus, Search, Trash2, History, CheckCircle2, XCircle } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Badge, Button, Card } from "@/components/ui/DesignSystem";

export function BengaluruPincodeMappingsPanel() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [zoneFilter, setZoneFilter] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [msg, setMsg] = useState("");

  const [newMapping, setNewMapping] = useState({
    locality_id: "",
    pin_code: "",
    post_office_name: "",
    postal_delivery_status: "Delivery",
    reason: "",
  });

  const { data: zonesData } = useQuery({
    queryKey: ["admin-blr-zones"],
    queryFn: () => apiFetch("/delivery/bengaluru/zones?include_inactive=true"),
  });

  const { data: locsData } = useQuery({
    queryKey: ["admin-blr-all-locs"],
    queryFn: () => apiFetch("/delivery/bengaluru/localities?include_inactive=true"),
  });

  const { data: mappingsData, isLoading } = useQuery({
    queryKey: ["admin-blr-pin-mappings", search, zoneFilter],
    queryFn: () => {
      const p = new URLSearchParams();
      if (search.trim()) p.set("q", search.trim());
      if (zoneFilter) p.set("zone_id", zoneFilter);
      return apiFetch(`/delivery/admin/pincode-mappings?${p.toString()}`);
    },
  });

  const { data: historyData } = useQuery({
    queryKey: ["admin-delivery-audit"],
    queryFn: () => apiFetch("/delivery/admin/audit-history?limit=30"),
    enabled: showHistory,
  });

  const createMapping = useMutation({
    mutationFn: () =>
      apiFetch("/delivery/admin/pincode-mappings", {
        method: "POST",
        body: JSON.stringify({
          locality_id: Number(newMapping.locality_id),
          pin_code: newMapping.pin_code.trim(),
          post_office_name: newMapping.post_office_name.trim(),
          postal_delivery_status: newMapping.postal_delivery_status,
          store_serviceable: true,
          reason: newMapping.reason.trim() || "Admin added verified mapping",
        }),
      }),
    onSuccess: () => {
      setMsg("PIN-code mapping added and synced immediately.");
      setShowAdd(false);
      setNewMapping({ locality_id: "", pin_code: "", post_office_name: "", postal_delivery_status: "Delivery", reason: "" });
      qc.invalidateQueries({ queryKey: ["admin-blr-pin-mappings"] });
      qc.invalidateQueries({ queryKey: ["admin-delivery-audit"] });
    },
    onError: (e: any) => setMsg(e.message || "Failed to add PIN mapping."),
  });

  const toggleServiceable = useMutation({
    mutationFn: ({ id, store_serviceable }: { id: number; store_serviceable: boolean }) =>
      apiFetch(`/delivery/admin/pincode-mappings/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          store_serviceable,
          reason: store_serviceable ? "Enabled store delivery coverage" : "Paused store delivery coverage",
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-blr-pin-mappings"] });
      qc.invalidateQueries({ queryKey: ["admin-delivery-audit"] });
    },
  });

  const deleteMapping = useMutation({
    mutationFn: (id: number) =>
      apiFetch(`/delivery/admin/pincode-mappings/${id}?reason=Admin+removed+mapping`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      setMsg("PIN-code mapping removed.");
      qc.invalidateQueries({ queryKey: ["admin-blr-pin-mappings"] });
      qc.invalidateQueries({ queryKey: ["admin-delivery-audit"] });
    },
  });

  const mappings = mappingsData?.mappings || [];
  const zones = zonesData?.zones || [];
  const localities = locsData?.localities || [];

  return (
    <Card className="p-6 space-y-4 border border-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-brand-navy flex items-center gap-2">
            <MapPin className="w-5 h-5 text-brand-primary" /> Bengaluru PIN-Code &amp; Post Office Mappings ({mappingsData?.total ?? mappings.length})
          </h2>
          <p className="text-xs text-slate-500">
            Central India Post &amp; Store Delivery Serviceability Directory — changes apply live to PDP &amp; Checkout without redeployment.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => setShowHistory((h) => !h)}>
            <History className="w-4 h-4" /> {showHistory ? "Hide History" : "Audit History"}
          </Button>
          <Button size="sm" onClick={() => setShowAdd((s) => !s)}>
            <Plus className="w-4 h-4" /> Add PIN Mapping
          </Button>
        </div>
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs font-semibold text-brand-navy">
          {msg}
        </div>
      )}

      {showAdd && (
        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <select
            value={newMapping.locality_id}
            onChange={(e) => setNewMapping({ ...newMapping, locality_id: e.target.value })}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
          >
            <option value="">Select Locality *</option>
            {localities.map((l: any) => (
              <option key={l.id} value={l.id}>
                {l.locality_name} ({l.zone_name})
              </option>
            ))}
          </select>
          <input
            maxLength={6}
            placeholder="6-digit PIN *"
            value={newMapping.pin_code}
            onChange={(e) => setNewMapping({ ...newMapping, pin_code: e.target.value.replace(/\D/g, "").slice(0, 6) })}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono"
          />
          <input
            placeholder="Post Office Name *"
            value={newMapping.post_office_name}
            onChange={(e) => setNewMapping({ ...newMapping, post_office_name: e.target.value })}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
          />
          <select
            value={newMapping.postal_delivery_status}
            onChange={(e) => setNewMapping({ ...newMapping, postal_delivery_status: e.target.value })}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
          >
            <option value="Delivery">Postal: Delivery</option>
            <option value="Non-Delivery">Postal: Non-Delivery</option>
          </select>
          <Button
            size="sm"
            disabled={createMapping.isPending || !newMapping.locality_id || newMapping.pin_code.length !== 6 || !newMapping.post_office_name.trim()}
            onClick={() => createMapping.mutate()}
          >
            {createMapping.isPending ? "Saving..." : "Save Mapping"}
          </Button>
        </div>
      )}

      {showHistory && (
        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 max-h-56 overflow-y-auto">
          <div className="text-xs font-extrabold text-brand-navy">Recent Delivery &amp; PIN Audit History</div>
          {(historyData?.history || []).length === 0 ? (
            <p className="text-xs text-slate-500">No changes logged yet.</p>
          ) : (
            (historyData?.history || []).map((h: any) => (
              <div key={h.id} className="text-[11px] bg-white p-2.5 rounded-xl border border-slate-200 flex flex-wrap justify-between gap-2">
                <span>
                  <strong className="text-brand-navy">{h.action}</strong> ({h.entity_type} #{h.entity_id}) — {JSON.stringify(h.details)}
                </span>
                <span className="text-slate-400">{h.created_at ? new Date(h.created_at).toLocaleString("en-IN") : ""}</span>
              </div>
            ))
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by PIN code (e.g. 560001), locality, alias or post office..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
          />
        </div>
        <select
          value={zoneFilter}
          onChange={(e) => setZoneFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white font-medium"
        >
          <option value="">All 5 Bengaluru Zones</option>
          {zones.map((z: any) => (
            <option key={z.id} value={z.id}>
              {z.zone_name} ({z.locality_count})
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto max-h-96 overflow-y-auto border border-slate-200 rounded-xl">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-600 font-bold sticky top-0">
            <tr>
              <th className="p-2.5">PIN</th>
              <th className="p-2.5">Locality</th>
              <th className="p-2.5">Zone</th>
              <th className="p-2.5">Post Office</th>
              <th className="p-2.5">Postal Status</th>
              <th className="p-2.5">Store Delivery</th>
              <th className="p-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {isLoading ? (
              <tr>
                <td colSpan={7} className="p-4 text-center text-slate-500">Loading PIN mappings...</td>
              </tr>
            ) : mappings.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-4 text-center text-slate-500">No mappings match your search.</td>
              </tr>
            ) : (
              mappings.map((m: any) => (
                <tr key={m.id} className="hover:bg-slate-50">
                  <td className="p-2.5 font-mono font-bold text-brand-navy">{m.pin_code}</td>
                  <td className="p-2.5 font-semibold text-brand-navy">
                    {m.locality_name}
                    {m.alternative_names && <div className="text-[10px] text-slate-400 font-normal">{m.alternative_names}</div>}
                  </td>
                  <td className="p-2.5 text-slate-600">{m.zone_name}</td>
                  <td className="p-2.5 text-slate-600">{m.post_office_name}</td>
                  <td className="p-2.5">
                    <Badge tone={m.postal_delivery_status === "Delivery" ? "green" : "blue"}>{m.postal_delivery_status}</Badge>
                  </td>
                  <td className="p-2.5">
                    <button
                      type="button"
                      onClick={() => toggleServiceable.mutate({ id: m.id, store_serviceable: !m.store_serviceable })}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                        m.store_serviceable ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
                      }`}
                    >
                      {m.store_serviceable ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                      {m.store_serviceable ? "Serviceable" : "Disabled"}
                    </button>
                  </td>
                  <td className="p-2.5 text-right">
                    <button
                      type="button"
                      aria-label={`Delete mapping ${m.pin_code}`}
                      onClick={() => deleteMapping.mutate(m.id)}
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
