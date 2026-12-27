"use client";

import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MapPin, Search, X, CheckCircle2, Loader2 } from "lucide-react";
import { apiFetch } from "@/lib/api";

export interface BengaluruAddressValue {
  recipient_name: string;
  phone: string;
  city: string;
  state: string;
  zone_id?: number | null;
  zone_name?: string | null;
  locality_id?: number | null;
  locality_name?: string | null;
  house_number?: string;
  building_name?: string;
  street_name?: string;
  line1: string;
  line2?: string;
  landmark?: string;
  pin_code: string;
  delivery_instructions?: string;
}

const OTHER_CITIES = ["Bengaluru", "Anekal", "Hosur", "Mysuru", "Tumakuru", "Other"];

export function BengaluruAddressSelector({
  value,
  onChange,
}: {
  value: BengaluruAddressValue;
  onChange: (next: BengaluruAddressValue) => void;
}) {
  const [locSearch, setLocSearch] = useState("");
  const isBengaluru = value.city.trim().toLowerCase() === "bengaluru" || value.city.trim().toLowerCase() === "bangalore";

  const { data: zonesData, isLoading: zonesLoading } = useQuery({
    queryKey: ["bengaluru-zones"],
    queryFn: () => apiFetch("/delivery/bengaluru/zones"),
    staleTime: 5 * 60_000,
    enabled: isBengaluru,
  });

  const { data: locsData, isLoading: locsLoading } = useQuery({
    queryKey: ["bengaluru-localities", value.zone_id, locSearch],
    queryFn: () => {
      const p = new URLSearchParams();
      if (value.zone_id) p.set("zone_id", String(value.zone_id));
      if (locSearch.trim()) p.set("q", locSearch.trim());
      return apiFetch(`/delivery/bengaluru/localities?${p.toString()}`);
    },
    enabled: isBengaluru && Boolean(value.zone_id),
    staleTime: 60_000,
  });

  const zones = zonesData?.zones || [];
  const localities = locsData?.localities || [];

  const composedLine1 = (house?: string, bldg?: string, street?: string, fallback?: string) => {
    const parts = [house?.trim(), bldg?.trim(), street?.trim()].filter(Boolean);
    return parts.length > 0 ? parts.join(", ") : fallback || "";
  };

  const updateField = (patch: Partial<BengaluruAddressValue>) => {
    const next = { ...value, ...patch };
    if ("house_number" in patch || "building_name" in patch || "street_name" in patch) {
      next.line1 = composedLine1(next.house_number, next.building_name, next.street_name, next.line1);
    }
    onChange(next);
  };

  const selectedLocalityObj = useMemo(
    () => localities.find((l: any) => l.id === value.locality_id),
    [localities, value.locality_id]
  );

  return (
    <div className="space-y-4">
      {/* Step 1: Select City */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Full Name *</label>
          <input
            required
            value={value.recipient_name}
            onChange={(e) => updateField({ recipient_name: e.target.value })}
            placeholder="Customer full name"
            className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Mobile Number *</label>
          <input
            required
            type="tel"
            value={value.phone}
            onChange={(e) => updateField({ phone: e.target.value })}
            placeholder="10-digit mobile number"
            className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Select City *</label>
          <select
            value={OTHER_CITIES.includes(value.city) ? value.city : "Other"}
            onChange={(e) => {
              const c = e.target.value === "Other" ? "" : e.target.value;
              updateField({
                city: c,
                state: "Karnataka",
                zone_id: null,
                zone_name: null,
                locality_id: null,
                locality_name: null,
              });
              setLocSearch("");
            }}
            className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white font-semibold"
          >
            {OTHER_CITIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">State *</label>
          <input
            required
            value={value.state}
            onChange={(e) => updateField({ state: e.target.value })}
            className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white"
          />
        </div>
      </div>

      {/* Step 2: Select Bengaluru Zone (5 Official Zones) */}
      {isBengaluru && (
        <div className="p-4 rounded-2xl bg-blue-50/50 border border-blue-100 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wider text-[#153E75] flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-[#2563EB]" /> Step 1: Select Bengaluru Zone
            </span>
            {zonesLoading && <Loader2 className="w-4 h-4 animate-spin text-[#2563EB]" />}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {zones.map((z: any) => {
              const active = value.zone_id === z.id;
              return (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => {
                    updateField({
                      zone_id: z.id,
                      zone_name: z.zone_name,
                      locality_id: null,
                      locality_name: null,
                      pin_code: "",
                    });
                    setLocSearch("");
                  }}
                  className={`p-2.5 rounded-xl border text-left transition ${
                    active
                      ? "bg-[#2563EB] text-white border-[#2563EB] shadow-sm"
                      : "bg-white text-[#153E75] border-slate-200 hover:border-blue-300"
                  }`}
                >
                  <div className="text-xs font-extrabold leading-snug">{z.zone_name.replace(" Bengaluru", "")}</div>
                  <div className={`text-[11px] mt-0.5 ${active ? "text-blue-100" : "text-slate-500"}`}>
                    {z.locality_count} localities
                  </div>
                </button>
              );
            })}
          </div>

          {/* Step 3: Searchable Locality Selector */}
          {value.zone_id && (
            <div className="space-y-2 pt-2 border-t border-blue-100">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#153E75]">
                  Step 2: Select Locality in {value.zone_name}
                </span>
                {value.locality_id && (
                  <button
                    type="button"
                    onClick={() => updateField({ locality_id: null, locality_name: null, pin_code: "" })}
                    className="text-xs font-semibold text-red-600 hover:underline inline-flex items-center gap-1"
                  >
                    <X className="w-3.5 h-3.5" /> Clear locality
                  </button>
                )}
              </div>

              {value.locality_id ? (
                <div className="flex items-center justify-between p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-sm">
                  <div className="flex items-center gap-2 font-bold text-emerald-800">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    {value.locality_name} ({value.zone_name}) — PIN {value.pin_code}
                  </div>
                </div>
              ) : (
                <>
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      value={locSearch}
                      onChange={(e) => setLocSearch(e.target.value)}
                      placeholder={`Search locality or PIN in ${value.zone_name}...`}
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm"
                    />
                  </div>
                  {locsLoading ? (
                    <div className="text-xs text-slate-500 py-2 flex items-center gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading localities...
                    </div>
                  ) : (
                    <div className="max-h-44 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 bg-white p-2 rounded-xl border border-slate-200">
                      {localities.length === 0 ? (
                        <div className="text-xs text-slate-500 p-2 col-span-2">No matching localities in {value.zone_name}.</div>
                      ) : (
                        localities.map((loc: any) => (
                          <button
                            key={loc.id}
                            type="button"
                            onClick={() =>
                              updateField({
                                locality_id: loc.id,
                                locality_name: loc.locality_name,
                                pin_code: loc.pincode,
                              })
                            }
                            className="flex items-center justify-between px-3 py-2 rounded-lg hover:bg-blue-50 text-left text-xs font-semibold text-[#153E75] border border-transparent hover:border-blue-200 transition"
                          >
                            <span className="truncate">
                              {loc.locality_name}
                              {loc.alternative_names ? (
                                <span className="text-[10px] text-slate-400 font-normal"> ({loc.alternative_names.split(",")[0]})</span>
                              ) : null}
                            </span>
                            <span className="font-mono text-[11px] text-slate-500 shrink-0 ml-2">
                              {loc.pincode}{loc.additional_pincodes?.length ? `, ${loc.additional_pincodes.join(", ")}` : ""}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* Step 4: Complete 11-Field Delivery Address Details */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">House / Flat / Building No *</label>
          <input
            required
            value={value.house_number || ""}
            onChange={(e) => updateField({ house_number: e.target.value })}
            placeholder="e.g., #108, Flat 3B"
            className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Apartment / Building Name</label>
          <input
            value={value.building_name || ""}
            onChange={(e) => updateField({ building_name: e.target.value })}
            placeholder="e.g., Pillappa Building"
            className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Street Name *</label>
          <input
            required
            value={value.street_name || ""}
            onChange={(e) => updateField({ street_name: e.target.value })}
            placeholder="e.g., Main Road, 4th Cross"
            className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Nearby Landmark</label>
          <input
            value={value.landmark || ""}
            onChange={(e) => updateField({ landmark: e.target.value })}
            placeholder="e.g., Near Saphalamma Temple"
            className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">PIN Code *</label>
          {selectedLocalityObj?.additional_pincodes?.length > 0 ? (
            <select
              value={value.pin_code}
              onChange={(e) => updateField({ pin_code: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white font-mono"
            >
              {[selectedLocalityObj.pincode, ...selectedLocalityObj.additional_pincodes].map((p: string) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          ) : (
            <input
              required
              maxLength={6}
              value={value.pin_code}
              onChange={(e) => updateField({ pin_code: e.target.value })}
              placeholder="6-digit PIN"
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white font-mono"
            />
          )}
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Delivery Instructions (Optional)</label>
          <input
            value={value.delivery_instructions || ""}
            onChange={(e) => updateField({ delivery_instructions: e.target.value })}
            placeholder="e.g., Call on arrival, leave at gate"
            className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white"
          />
        </div>
      </div>
    </div>
  );
}
