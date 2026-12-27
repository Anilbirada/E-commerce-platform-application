"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LayoutTemplate, Plus, Trash2, Eye, EyeOff, ArrowUp, ArrowDown, CheckCircle2, AlertTriangle } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Button, Card, ErrorState, LoadingState } from "@/components/ui/DesignSystem";

export function AdminHomepagePanel() {
  const qc = useQueryClient();
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [bannerForm, setBannerForm] = useState({
    tag: "",
    title: "",
    subtitle: "",
    cta_label: "Shop Now",
    cta_href: "/trending-products",
    image_url: "/media/product-images/pdf-catalogue/page_053.webp",
    bg_gradient: "from-[#2E1065] via-[#6B21A8] to-[#A21CAF]",
    display_order: "50",
  });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["admin-homepage-cms"],
    queryFn: () => apiFetch("/admin/homepage/cms"),
  });

  const refreshAll = () => {
    qc.invalidateQueries({ queryKey: ["admin-homepage-cms"] });
    qc.invalidateQueries({ queryKey: ["homepage-layout"] });
  };

  const createBanner = useMutation({
    mutationFn: () =>
      apiFetch("/admin/homepage/banners", {
        method: "POST",
        body: JSON.stringify({
          ...bannerForm,
          display_order: Number(bannerForm.display_order || 50),
          is_active: true,
        }),
      }),
    onSuccess: () => {
      setErr("");
      setMsg("Homepage banner created and published immediately.");
      setBannerForm({
        tag: "",
        title: "",
        subtitle: "",
        cta_label: "Shop Now",
        cta_href: "/trending-products",
        image_url: "/media/product-images/pdf-catalogue/page_053.webp",
        bg_gradient: "from-[#2E1065] via-[#6B21A8] to-[#A21CAF]",
        display_order: "50",
      });
      refreshAll();
    },
    onError: (e: any) => setErr(e.message || "Could not create banner"),
  });

  const deleteBanner = useMutation({
    mutationFn: (id: number) => apiFetch(`/admin/homepage/banners/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      setMsg("Banner removed from homepage.");
      refreshAll();
    },
  });

  const updateSection = useMutation({
    mutationFn: ({ key, payload }: { key: string; payload: any }) =>
      apiFetch(`/admin/homepage/sections/${key}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setMsg("Homepage section updated live without redeployment.");
      refreshAll();
    },
    onError: (e: any) => setErr(e.message || "Could not update section"),
  });

  if (isLoading) return <LoadingState label="Loading Homepage CMS..." />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={() => refetch()} />;

  const banners: any[] = data?.banners || [];
  const sections: any[] = data?.sections || [];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-extrabold text-[#102A56] flex items-center gap-2">
          <LayoutTemplate className="w-6 h-6 text-fuchsia-700" /> Homepage Management — Banners &amp; Sections
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Add promotional banners, toggle section visibility, and reorder homepage sections live with zero redeployment.
        </p>
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {msg}
        </div>
      )}
      {err && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" /> {err}
        </div>
      )}

      {/* Homepage Sections Manager */}
      <Card className="p-5 space-y-4">
        <h3 className="text-base font-extrabold text-[#102A56]">Homepage Sections Visibility &amp; Order</h3>
        <div className="divide-y divide-slate-100">
          {sections.map((s, idx) => (
            <div key={s.section_key} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="min-w-0 flex-1">
                <div className="font-bold text-[#102A56]">
                  {s.title} <span className="font-mono text-slate-400">({s.section_key})</span>
                </div>
                <div className="text-slate-500 truncate">{s.subtitle}</div>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={idx === 0}
                  onClick={() =>
                    updateSection.mutate({
                      key: s.section_key,
                      payload: { display_order: Math.max(1, s.display_order - 15) },
                    })
                  }
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={idx === sections.length - 1}
                  onClick={() =>
                    updateSection.mutate({
                      key: s.section_key,
                      payload: { display_order: s.display_order + 15 },
                    })
                  }
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </Button>
                <Button
                  size="sm"
                  variant={s.is_visible ? "primary" : "outline"}
                  onClick={() =>
                    updateSection.mutate({
                      key: s.section_key,
                      payload: { is_visible: !s.is_visible },
                    })
                  }
                >
                  {s.is_visible ? <><Eye className="w-3.5 h-3.5" /> Visible</> : <><EyeOff className="w-3.5 h-3.5" /> Hidden</>}
                </Button>
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Promotional Banners Manager */}
      <Card className="p-5 space-y-4">
        <h3 className="text-base font-extrabold text-[#102A56]">Promotional Hero Banners ({banners.length})</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          <input
            placeholder="Tag (e.g. Festival Sale)"
            value={bannerForm.tag}
            onChange={(e) => setBannerForm((f) => ({ ...f, tag: e.target.value }))}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs"
          />
          <input
            placeholder="Banner Title"
            value={bannerForm.title}
            onChange={(e) => setBannerForm((f) => ({ ...f, title: e.target.value }))}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs"
          />
          <input
            placeholder="CTA Link (e.g. /trending-products)"
            value={bannerForm.cta_href}
            onChange={(e) => setBannerForm((f) => ({ ...f, cta_href: e.target.value }))}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs"
          />
          <input
            placeholder="Subtitle"
            value={bannerForm.subtitle}
            onChange={(e) => setBannerForm((f) => ({ ...f, subtitle: e.target.value }))}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs md:col-span-2"
          />
          <Button
            size="sm"
            disabled={!bannerForm.tag || !bannerForm.title || !bannerForm.subtitle || createBanner.isPending}
            onClick={() => createBanner.mutate()}
          >
            <Plus className="w-4 h-4" /> Add Banner
          </Button>
        </div>

        <div className="divide-y divide-slate-100">
          {banners.map((b) => (
            <div key={b.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <div className="font-bold text-[#102A56]">{b.title}</div>
                <div className="text-slate-500">{b.tag} · CTA: {b.cta_label} ({b.cta_href})</div>
              </div>
              <Button size="sm" variant="outline" onClick={() => deleteBanner.mutate(b.id)}>
                <Trash2 className="w-3.5 h-3.5 text-red-600" /> Remove
              </Button>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
