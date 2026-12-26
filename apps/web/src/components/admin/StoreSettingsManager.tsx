"use client";

import React, { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { MessageCircle, MapPin, QrCode, ExternalLink, Check, Building2 } from "lucide-react";
import { apiFetch, API_BASE } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { Button, Card } from "@/components/ui/DesignSystem";

export function StoreSettingsManager({ pubSettings }: { pubSettings: any }) {
  const qc = useQueryClient();
  const { accessToken } = useAuthStore();
  const [msg, setMsg] = useState("");
  const [errMsg, setErrMsg] = useState("");
  const [qrFile, setQrFile] = useState<File | null>(null);
  const [qrMsg, setQrMsg] = useState("");

  // 1. WhatsApp Business state
  const [waEnabled, setWaEnabled] = useState(true);
  const [waCountryCode, setWaCountryCode] = useState("91");
  const [waNumber, setWaNumber] = useState("");
  const [waGreeting, setWaGreeting] = useState(
    "Hello ADHYA FANCY GENERAL STORE! I would like to know more about your products and services."
  );

  // 2. Business Location state
  const [storeName, setStoreName] = useState("ADHYA FANCY GENERAL STORE");
  const [buildingName, setBuildingName] = useState("");
  const [street, setStreet] = useState("");
  const [locality, setLocality] = useState("");
  const [city, setCity] = useState("Bengaluru");
  const [stateName, setStateName] = useState("Karnataka");
  const [pinCode, setPinCode] = useState("560105");
  const [mapsUrl, setMapsUrl] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [contactNumber, setContactNumber] = useState("");
  const [businessHours, setBusinessHours] = useState("Mon–Sun: 9:00 AM – 9:30 PM");
  const [pickupAvailable, setPickupAvailable] = useState(true);
  const [fullAddress, setFullAddress] = useState("");

  // 3. Identity
  const [businessEmail, setBusinessEmail] = useState("");
  const [gstin, setGstin] = useState("");

  useEffect(() => {
    if (!pubSettings) return;
    const support = pubSettings.customer_support_details || {};
    const wa = support.whatsapp || {};
    const loc = support.location || {};

    setWaEnabled(wa.enabled !== undefined ? Boolean(wa.enabled) : true);
    setWaCountryCode(String(wa.country_code || "91"));
    setWaNumber(String(wa.number || pubSettings.whatsapp_number || pubSettings.contact_number || ""));
    setWaGreeting(
      wa.default_greeting ||
        "Hello ADHYA FANCY GENERAL STORE! I would like to know more about your products and services."
    );

    setStoreName(pubSettings.store_display_name || "ADHYA FANCY GENERAL STORE");
    setFullAddress(pubSettings.physical_address || "");
    setBuildingName(loc.building_name || "");
    setStreet(loc.street || "");
    setLocality(loc.locality || "Yaranadahalli");
    setCity(pubSettings.city || "Bengaluru");
    setStateName(pubSettings.state || "Karnataka");
    setPinCode(pubSettings.pin_code || "560105");
    setMapsUrl(pubSettings.google_maps_url || "");
    setLatitude(loc.latitude ? String(loc.latitude) : "");
    setLongitude(loc.longitude ? String(loc.longitude) : "");
    setContactNumber(pubSettings.contact_number || "");
    setBusinessHours(loc.business_hours_text || pubSettings.opening_hours?.summary || "Mon–Sun: 9:00 AM – 9:30 PM");
    setPickupAvailable(loc.pickup_available !== undefined ? Boolean(loc.pickup_available) : true);
    setBusinessEmail(pubSettings.business_email || "");
    setGstin(pubSettings.gstin || "");
  }, [pubSettings]);

  const saveAll = useMutation({
    mutationFn: () => {
      const assembledAddress =
        fullAddress.trim() ||
        [buildingName, street, locality, city, stateName, pinCode].filter(Boolean).join(", ");
      const existingSupport = pubSettings?.customer_support_details || {};
      return apiFetch("/settings", {
        method: "PATCH",
        body: JSON.stringify({
          store_display_name: storeName.trim() || undefined,
          contact_number: contactNumber.trim() || undefined,
          whatsapp_number: waNumber.trim() || undefined,
          business_email: businessEmail.trim() || undefined,
          gstin: gstin.trim() || undefined,
          physical_address: assembledAddress || undefined,
          city: city.trim() || undefined,
          state: stateName.trim() || undefined,
          pin_code: pinCode.trim() || undefined,
          google_maps_url: mapsUrl.trim() || undefined,
          opening_hours: { ...(pubSettings?.opening_hours || {}), summary: businessHours.trim() },
          customer_support_details: {
            ...existingSupport,
            whatsapp: {
              enabled: waEnabled,
              country_code: waCountryCode.replace(/\D/g, "") || "91",
              number: waNumber.trim(),
              default_greeting: waGreeting.trim(),
            },
            location: {
              building_name: buildingName.trim(),
              street: street.trim(),
              locality: locality.trim(),
              latitude: latitude.trim(),
              longitude: longitude.trim(),
              business_hours_text: businessHours.trim(),
              pickup_available: pickupAvailable,
            },
          },
        }),
      });
    },
    onSuccess: () => {
      setErrMsg("");
      setMsg("Store settings, WhatsApp Business & Shop Location saved live! Customer website updated immediately.");
      qc.invalidateQueries({ queryKey: ["public-settings"] });
      qc.invalidateQueries({ queryKey: ["storefront-bff"] });
    },
    onError: (e: any) => setErrMsg(e.message || "Failed to save settings."),
  });

  const handleUpiQrUpload = async () => {
    if (!qrFile) return;
    setQrMsg("");
    try {
      const fd = new FormData();
      fd.append("file", qrFile);
      const res = await fetch(`${API_BASE}/settings/upi-qr`, {
        method: "POST",
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
        body: fd,
      });
      if (!res.ok) throw new Error("UPI QR upload failed");
      setQrMsg("UPI QR Code updated live!");
      setQrFile(null);
      qc.invalidateQueries({ queryKey: ["public-settings"] });
    } catch (e: any) {
      setQrMsg(e.message || "Upload failed");
    }
  };

  const waDigits = waNumber.replace(/\D/g, "");
  const waCc = waCountryCode.replace(/\D/g, "") || "91";
  const waFull = waDigits.length === 10 ? `${waCc}${waDigits}` : waDigits;
  const waPreviewHref = waFull ? `https://wa.me/${waFull}?text=${encodeURIComponent(waGreeting)}` : null;

  const mapPreviewUrl =
    mapsUrl.trim() ||
    (latitude && longitude ? `https://www.google.com/maps?q=${latitude},${longitude}` : "");

  return (
    <div className="space-y-6 max-w-4xl">
      {msg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-700">{msg}</div>}
      {errMsg && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700">{errMsg}</div>}

      {/* 1. WHATSAPP BUSINESS SETTINGS */}
      <Card className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-extrabold text-base sm:text-lg text-[#102A56] flex items-center gap-2">
              <MessageCircle className="w-5 h-5 text-[#25D366]" /> WhatsApp Business Configuration
            </h2>
            <p className="text-xs text-slate-500">Controls the floating WhatsApp button &amp; Product Detail WhatsApp Enquiry live without redeploying.</p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-bold text-[#102A56] cursor-pointer">
            <input type="checkbox" checked={waEnabled} onChange={(e) => setWaEnabled(e.target.checked)} className="w-4 h-4 accent-[#25D366]" />
            Enable Floating Button
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Country Code</label>
            <input value={waCountryCode} onChange={(e) => setWaCountryCode(e.target.value)} placeholder="91" className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-[11px] font-bold text-slate-600 mb-1">WhatsApp Business Number</label>
            <input value={waNumber} onChange={(e) => setWaNumber(e.target.value)} placeholder="e.g. 7676997703" className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-bold" />
          </div>
          <div className="sm:col-span-4">
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Default Prefilled Greeting Message</label>
            <textarea rows={2} value={waGreeting} onChange={(e) => setWaGreeting(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Button size="sm" onClick={() => saveAll.mutate()} disabled={saveAll.isPending}>
            <Check className="w-4 h-4" /> Save WhatsApp Settings
          </Button>
          {waPreviewHref && (
            <a
              href={waPreviewHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#25D366] text-white text-xs font-extrabold hover:bg-[#1EBE5D]"
            >
              <MessageCircle className="w-4 h-4" /> Preview WhatsApp Button
            </a>
          )}
        </div>
      </Card>

      {/* 2. BUSINESS LOCATION & LIVE SHOP ADDRESS */}
      <Card className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-extrabold text-base sm:text-lg text-[#102A56] flex items-center gap-2">
              <MapPin className="w-5 h-5 text-[#2563EB]" /> Business Location &amp; Live Shop Address
            </h2>
            <p className="text-xs text-slate-500">Synced live to Contact Page, Footer, Homepage Store Info, and Store Pickup.</p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-bold text-[#102A56] cursor-pointer">
            <input type="checkbox" checked={pickupAvailable} onChange={(e) => setPickupAvailable(e.target.checked)} className="w-4 h-4 accent-[#2563EB]" />
            Store Pickup Available
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Store Display Name</label>
            <input value={storeName} onChange={(e) => setStoreName(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Store Contact Number</label>
            <input value={contactNumber} onChange={(e) => setContactNumber(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Building Name</label>
            <input value={buildingName} onChange={(e) => setBuildingName(e.target.value)} placeholder="#108, Pillappa Building" className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Street / Landmark</label>
            <input value={street} onChange={(e) => setStreet(e.target.value)} placeholder="Near Saphalamma Kattemaraya Temple" className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Locality</label>
            <input value={locality} onChange={(e) => setLocality(e.target.value)} placeholder="Yaranadahalli" className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">City</label>
            <input value={city} onChange={(e) => setCity(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">State</label>
            <input value={stateName} onChange={(e) => setStateName(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">PIN Code</label>
            <input value={pinCode} onChange={(e) => setPinCode(e.target.value)} maxLength={6} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Complete Formatted Shop Address</label>
            <input value={fullAddress} onChange={(e) => setFullAddress(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Google Maps Location Link</label>
            <input value={mapsUrl} onChange={(e) => setMapsUrl(e.target.value)} placeholder="https://maps.app.goo.gl/..." className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Latitude (Optional)</label>
            <input value={latitude} onChange={(e) => setLatitude(e.target.value)} placeholder="e.g. 12.8234" className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Longitude (Optional)</label>
            <input value={longitude} onChange={(e) => setLongitude(e.target.value)} placeholder="e.g. 77.6789" className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Business Hours</label>
            <input value={businessHours} onChange={(e) => setBusinessHours(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Button size="sm" onClick={() => saveAll.mutate()} disabled={saveAll.isPending}>
            <Check className="w-4 h-4" /> Save Business Location
          </Button>
          {mapPreviewUrl && (
            <a
              href={mapPreviewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-blue-200 bg-blue-50 text-[#2563EB] text-xs font-extrabold hover:bg-blue-100"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Preview on Google Maps
            </a>
          )}
        </div>
      </Card>

      {/* 3. BUSINESS IDENTITY & UPI QR */}
      <Card className="p-5 sm:p-6 space-y-4">
        <h2 className="font-extrabold text-base sm:text-lg text-[#102A56] flex items-center gap-2">
          <Building2 className="w-5 h-5 text-[#7C3AED]" /> Tax, Email &amp; UPI QR Code
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Business Email</label>
            <input value={businessEmail} onChange={(e) => setBusinessEmail(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">GSTIN (Optional)</label>
            <input value={gstin} onChange={(e) => setGstin(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          </div>
        </div>
        <Button size="sm" onClick={() => saveAll.mutate()} disabled={saveAll.isPending}>
          Save Identity Settings
        </Button>

        <div className="pt-4 border-t space-y-3">
          <h3 className="font-bold text-sm text-[#102A56] flex items-center gap-2">
            <QrCode className="w-4 h-4 text-[#2563EB]" /> Business UPI QR Code Asset
          </h3>
          {pubSettings?.upi_qr_image_url && (
            <img src={pubSettings.upi_qr_image_url} alt="Current Business UPI QR" className="w-36 h-36 object-contain border rounded-xl p-1" />
          )}
          <div className="flex flex-wrap items-center gap-2">
            <input type="file" accept="image/*" onChange={(e) => setQrFile(e.target.files?.[0] || null)} className="text-xs" />
            <Button size="sm" variant="outline" onClick={handleUpiQrUpload} disabled={!qrFile}>
              Upload UPI QR Image
            </Button>
          </div>
          {qrMsg && <p className="text-xs text-[#2563EB] font-medium">{qrMsg}</p>}
        </div>
      </Card>
    </div>
  );
}
