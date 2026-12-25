"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2 } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { Badge, Button, Card } from "@/components/ui/DesignSystem";

export default function B2BPortalPage() {
  const qc = useQueryClient();
  const { user, accessToken } = useAuthStore();
  const [orgName, setOrgName] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [gstin, setGstin] = useState("");
  const [poRef, setPoRef] = useState("");
  const [itemsText, setItemsText] = useState("");
  const [msg, setMsg] = useState("");

  const { data: quotesData } = useQuery({
    queryKey: ["b2b-quotes"],
    queryFn: () => apiFetch("/b2b/quotations"),
    enabled: Boolean(user && accessToken),
  });

  const submitRfq = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch("/b2b/quotations/request", {
      method: "POST",
      body: JSON.stringify({
        organization_name: orgName,
        contact_name: contactName,
        contact_phone: contactPhone,
        gstin: gstin || undefined,
        po_reference: poRef || undefined,
        items_requested: [{ description: itemsText }],
      }),
    });
    setMsg(`Bulk Quotation Request ${res.request_number} submitted!`);
    setItemsText("");
    qc.invalidateQueries({ queryKey: ["b2b-quotes"] });
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-8">
      <div className="bg-brand-navy text-white rounded-2xl p-6 md:p-8">
        <div className="flex items-center gap-3 mb-2">
          <Building2 className="w-7 h-7 text-amber-300" />
          <h1 className="text-2xl md:text-3xl font-bold">B2B, Schools & Corporate Ordering</h1>
        </div>
        <p className="text-sm text-slate-300 max-w-2xl">
          Wholesale pricing, school stationery kits, office supplies, employee welcome kits, bulk printing, and GST invoicing.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <form onSubmit={submitRfq} className="lg:col-span-7">
          <Card className="p-6 space-y-4">
            <h2 className="font-bold text-lg text-brand-navy">Request Bulk Quotation</h2>
            {msg && <div className="p-3 rounded-xl bg-emerald-50 text-xs text-brand-success font-semibold">{msg}</div>}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input required placeholder="School / Office / Company Name" value={orgName} onChange={(e) => setOrgName(e.target.value)} className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm" />
              <input required placeholder="Contact Person" value={contactName} onChange={(e) => setContactName(e.target.value)} className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm" />
              <input required placeholder="Phone Number" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm" />
              <input placeholder="GSTIN (Optional)" value={gstin} onChange={(e) => setGstin(e.target.value)} className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm" />
              <input placeholder="PO Reference (Optional)" value={poRef} onChange={(e) => setPoRef(e.target.value)} className="sm:col-span-2 px-3 py-2.5 rounded-xl border border-slate-200 text-sm" />
            </div>
            <textarea
              required
              rows={4}
              placeholder="List items, quantities, and any customization requirements (e.g., 500 Notebooks, 200 Custom Mugs)"
              value={itemsText}
              onChange={(e) => setItemsText(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
            />
            {user ? (
              <Button type="submit" size="lg">Submit Bulk Quotation Request</Button>
            ) : (
              <Link href="/auth"><Button type="button" size="lg">Sign In to Request Quote</Button></Link>
            )}
          </Card>
        </form>

        <div className="lg:col-span-5">
          <Card className="p-5 space-y-3">
            <h2 className="font-bold text-brand-navy">My Quotation Requests</h2>
            {(quotesData?.requests || []).length === 0 ? (
              <p className="text-sm text-brand-muted">No quotation requests yet.</p>
            ) : (
              (quotesData?.requests || []).map((q: any) => (
                <div key={q.id} className="p-3 rounded-xl border border-slate-100 flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-sm">{q.request_number}</div>
                    <div className="text-xs text-brand-muted">{q.organization_name}</div>
                  </div>
                  <Badge tone="blue">{q.status}</Badge>
                </div>
              ))
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
