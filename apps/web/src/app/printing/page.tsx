"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileUp, Printer, Calculator } from "lucide-react";
import { apiFetch, API_BASE, parseSafeJson } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { Badge, Button, Card } from "@/components/ui/DesignSystem";

export default function PrintingPage() {
  const qc = useQueryClient();
  const { user, accessToken } = useAuthStore();
  const [file, setFile] = useState<File | null>(null);
  const [colorMode, setColorMode] = useState("bw");
  const [paperSize, setPaperSize] = useState("A4");
  const [sided, setSided] = useState("single");
  const [copies, setCopies] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const [bindingType, setBindingType] = useState("");
  const [lamination, setLamination] = useState(false);
  const [fulfilmentType, setFulfilmentType] = useState("store_pickup");
  const [instructions, setInstructions] = useState("");
  const [quote, setQuote] = useState<any>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resultMsg, setResultMsg] = useState("");
  const [error, setError] = useState("");

  const { data: myOrders } = useQuery({
    queryKey: ["my-printing-orders"],
    queryFn: () => apiFetch("/printing/orders"),
    enabled: !!user,
  });

  const [quoting, setQuoting] = useState(false);

  const calcQuote = async () => {
    setError("");
    setQuoting(true);
    try {
      const res = await apiFetch("/printing/quote", {
        method: "POST",
        body: JSON.stringify({
          color_mode: colorMode,
          paper_size: paperSize,
          sided,
          page_count: pageCount,
          copies,
          binding_type: bindingType || null,
          lamination,
          fulfilment_type: fulfilmentType,
        }),
      });
      setQuote(res);
    } catch (err: any) {
      setError(err.message || "Unable to calculate printing quotation.");
    } finally {
      setQuoting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError("Please select a PDF, DOCX, JPG, or PNG file.");
      return;
    }
    setError("");
    setResultMsg("");
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("color_mode", colorMode);
      fd.append("paper_size", paperSize);
      fd.append("sided", sided);
      fd.append("copies", String(copies));
      fd.append("page_count", String(pageCount));
      if (bindingType) fd.append("binding_type", bindingType);
      fd.append("lamination", String(lamination));
      fd.append("fulfilment_type", fulfilmentType);
      if (instructions) fd.append("special_instructions", instructions);

      const res = await fetch(`${API_BASE}/printing/orders`, {
        method: "POST",
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
        body: fd,
      });
      const data = await parseSafeJson(res);
      setResultMsg(
        `Print Order ${data.print_order_number} submitted! Quoted: ${
          data.quoted_amount ? `₹${data.quoted_amount}` : "Pending manual quote"
        }`
      );
      setFile(null);
      qc.invalidateQueries({ queryKey: ["my-printing-orders"] });
    } catch (err: any) {
      setError(err.message || "Unable to submit print order. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-8">
      <div className="bg-gradient-to-r from-brand-navy to-brand-primary text-white rounded-2xl p-6 md:p-8">
        <div className="flex items-center gap-3 mb-2">
          <Printer className="w-7 h-7 text-amber-300" />
          <h1 className="text-2xl md:text-3xl font-bold">Online Xerox & Document Printing</h1>
        </div>
        <p className="text-sm text-blue-100 max-w-2xl">
          Upload PDF, DOCX, JPG, or PNG files. Choose B&W or Colour, A4/A3, binding, and lamination. Instant transparent pricing or manual quote for custom jobs.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <form onSubmit={handleSubmit} className="lg:col-span-7">
          <Card className="p-6 space-y-4">
            <h2 className="font-bold text-lg text-brand-navy">Configure Print Job</h2>
            {error && <div className="p-3 rounded-xl bg-red-50 text-xs text-brand-error">{error}</div>}
            {resultMsg && <div className="p-3 rounded-xl bg-emerald-50 text-xs text-brand-success font-semibold">{resultMsg}</div>}

            <div>
              <label className="block text-xs font-semibold text-brand-navy mb-1">Upload Document (PDF, DOCX, JPG, PNG)</label>
              <label className="flex items-center justify-center gap-2 p-6 rounded-xl border-2 border-dashed border-slate-200 hover:border-brand-primary cursor-pointer bg-slate-50">
                <FileUp className="w-5 h-5 text-brand-primary" />
                <span className="text-sm text-brand-muted">{file ? file.name : "Click to select document"}</span>
                <input type="file" accept=".pdf,.docx,.jpg,.jpeg,.png" className="hidden" onChange={(e) => setFile(e.target.files?.[0] || null)} />
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
              <div>
                <label className="block text-xs font-semibold mb-1">Print Mode</label>
                <select value={colorMode} onChange={(e) => setColorMode(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200">
                  <option value="bw">Black & White</option>
                  <option value="color">Colour</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Paper Size</label>
                <select value={paperSize} onChange={(e) => setPaperSize(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200">
                  <option value="A4">A4</option>
                  <option value="A3">A3</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Sides</label>
                <select value={sided} onChange={(e) => setSided(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200">
                  <option value="single">Single-sided</option>
                  <option value="double">Double-sided</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Pages</label>
                <input type="number" min={1} value={pageCount} onChange={(e) => setPageCount(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl border border-slate-200" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Copies</label>
                <input type="number" min={1} value={copies} onChange={(e) => setCopies(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl border border-slate-200" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Binding</label>
                <select value={bindingType} onChange={(e) => setBindingType(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200">
                  <option value="">None</option>
                  <option value="spiral">Spiral Binding</option>
                  <option value="comb">Comb Binding</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-sm">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={lamination} onChange={(e) => setLamination(e.target.checked)} />
                Add Lamination
              </label>
              <select value={fulfilmentType} onChange={(e) => setFulfilmentType(e.target.value)} className="px-3 py-1.5 rounded-xl border border-slate-200 text-sm">
                <option value="store_pickup">Store Pickup</option>
                <option value="home_delivery">Home Delivery</option>
              </select>
            </div>

            <textarea
              placeholder="Special printing instructions (optional)"
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              rows={2}
            />

            <div className="flex flex-wrap gap-3">
              <Button type="button" variant="outline" onClick={calcQuote} disabled={quoting}>
                <Calculator className="w-4 h-4" /> {quoting ? "Calculating..." : "Calculate Quote"}
              </Button>
              {user ? (
                <Button type="submit" disabled={submitting}>
                  {submitting ? "Uploading..." : "Submit Print Order"}
                </Button>
              ) : (
                <Link href="/auth"><Button type="button">Sign In to Submit</Button></Link>
              )}
            </div>
            {quote && (
              <div className="p-4 rounded-xl bg-blue-50/80 border border-blue-200 text-sm text-brand-navy space-y-2">
                {quote.requires_manual_quote ? (
                  <p className="font-semibold">This configuration requires a manual staff quotation after review.</p>
                ) : (
                  <>
                    <div className="font-bold text-base flex justify-between">
                      <span>Transparent Quotation</span>
                      <span className="text-brand-primary">₹{quote.quoted_amount}</span>
                    </div>
                    {quote.breakdown && (
                      <div className="text-xs text-brand-muted space-y-1 border-t border-blue-200 pt-2">
                        <div className="flex justify-between">
                          <span>
                            Service ({(quote.breakdown.pricing_basis || "per_page").replace("_", " ")})
                          </span>
                          <span>
                            {quote.breakdown.printing_type ||
                              `${colorMode.toUpperCase()} ${paperSize} (${sided}-sided)`}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span>
                            Pages × Copies ({quote.breakdown.page_count ?? pageCount} ×{" "}
                            {quote.breakdown.copies ?? copies})
                          </span>
                          <span>
                            ₹{quote.breakdown.base_printing_charge ?? quote.breakdown.printing_cost ?? quote.quoted_amount}
                          </span>
                        </div>
                        {(quote.breakdown.binding_charge ?? quote.breakdown.binding_cost ?? 0) > 0 && (
                          <div className="flex justify-between">
                            <span>Binding Charges</span>
                            <span>₹{quote.breakdown.binding_charge ?? quote.breakdown.binding_cost}</span>
                          </div>
                        )}
                        {(quote.breakdown.lamination_charge ?? quote.breakdown.lamination_cost ?? 0) > 0 && (
                          <div className="flex justify-between">
                            <span>Lamination Charges</span>
                            <span>₹{quote.breakdown.lamination_charge ?? quote.breakdown.lamination_cost}</span>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </Card>
        </form>

        <div className="lg:col-span-5 space-y-4">
          <Card className="p-5 space-y-3">
            <h2 className="font-bold text-brand-navy">My Printing Orders</h2>
            {!user ? (
              <p className="text-sm text-brand-muted">Sign in to view your submitted print jobs.</p>
            ) : (myOrders?.orders || []).length === 0 ? (
              <p className="text-sm text-brand-muted">No print orders yet.</p>
            ) : (
              (myOrders?.orders || []).map((o: any) => (
                <div key={o.id} className="p-3 rounded-xl border border-slate-100 flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-sm">{o.print_order_number}</div>
                    <div className="text-xs text-brand-muted">{o.color_mode.toUpperCase()} • {o.paper_size} • {o.copies} copies</div>
                  </div>
                  <div className="text-right">
                    <Badge tone="blue">{o.status}</Badge>
                    <div className="text-xs font-bold mt-1">{o.quoted_amount ? `₹${o.quoted_amount}` : "Manual Quote"}</div>
                  </div>
                </div>
              ))
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
