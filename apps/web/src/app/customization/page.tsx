"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Palette, Type, RotateCw, Trash2 } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { Button, Card, LoadingState } from "@/components/ui/DesignSystem";

export default function CustomizationStudioPage() {
  const { user } = useAuthStore();
  const { data: tmplData, isLoading } = useQuery({
    queryKey: ["customization-templates"],
    queryFn: () => apiFetch("/customization/templates"),
  });

  const templates = tmplData?.templates || [];
  const [selectedIdx, setSelectedIdx] = useState(0);
  const activeTemplate = templates[selectedIdx];

  const [color, setColor] = useState("#FFFFFF");
  const [size, setSize] = useState("M");
  const [quantity, setQuantity] = useState(1);
  const [textInput, setTextInput] = useState("Adhya Custom Gift");
  const [textColor, setTextColor] = useState("#102A56");
  const [fontSize, setFontSize] = useState(22);
  const [rotation, setRotation] = useState(0);
  const [uploadedPreview, setUploadedPreview] = useState<string | null>(null);
  const [submittedMsg, setSubmittedMsg] = useState("");

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) {
      setUploadedPreview(URL.createObjectURL(f));
    }
  };

  const submitDesign = async () => {
    if (!activeTemplate) return;
    const res = await apiFetch("/customization/projects", {
      method: "POST",
      body: JSON.stringify({
        template_id: activeTemplate.id,
        selected_color: color,
        selected_size: size || activeTemplate.available_sizes?.[0] || "Standard",
        quantity,
        design_state: { text: textInput, textColor, fontSize, rotation, hasArtwork: !!uploadedPreview },
        preview_disclaimer_accepted: true,
      }),
    });
    setSubmittedMsg(`Design Project ${res.project_number} submitted for staff review! Quoted: ₹${res.quoted_price}`);
  };

  if (isLoading) return <LoadingState label="Loading Design Studio..." />;

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-6">
      <div className="flex items-center gap-3">
        <Palette className="w-7 h-7 text-brand-primary" />
        <div>
          <h1 className="text-2xl font-bold text-brand-navy">Customized Gifts & Photo Design Studio</h1>
          <p className="text-xs text-brand-muted">
            Design T-shirts, mugs, mobile covers, and photo frames before ordering.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Interactive Canvas Preview */}
        <div className="lg:col-span-6">
          <Card className="p-6 flex flex-col items-center justify-center bg-slate-50 min-h-[420px] space-y-4">
            <div
              className="w-72 h-80 rounded-2xl border-2 border-dashed border-slate-300 shadow-card flex flex-col items-center justify-center p-4 overflow-hidden relative"
              style={{ backgroundColor: color }}
            >
              {uploadedPreview && (
                <img src={uploadedPreview} alt="Custom artwork" className="max-h-36 object-contain mb-2" />
              )}
              {textInput && (
                <div
                  style={{
                    color: textColor,
                    fontSize: `${fontSize}px`,
                    transform: `rotate(${rotation}deg)`,
                  }}
                  className="font-bold text-center break-words max-w-full"
                >
                  {textInput}
                </div>
              )}
            </div>
            <p className="text-[11px] text-brand-muted text-center max-w-sm">
              Digital representation only. Final printed colours and placement are verified by our design team before production.
            </p>
          </Card>
        </div>

        {/* Controls */}
        <div className="lg:col-span-6 space-y-4">
          <Card className="p-6 space-y-4">
            {submittedMsg && <div className="p-3 rounded-xl bg-emerald-50 text-xs text-brand-success font-semibold">{submittedMsg}</div>}

            <div>
              <label className="block text-xs font-semibold text-brand-navy mb-1">1. Choose Product Template</label>
              <select
                value={selectedIdx}
                onChange={(e) => {
                  const idx = Number(e.target.value);
                  setSelectedIdx(idx);
                  const t = templates[idx];
                  if (t?.available_sizes?.[0]) setSize(t.available_sizes[0]);
                }}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
              >
                {templates.map((t: any, i: number) => (
                  <option key={t.id} value={i}>{t.name} — ₹{t.base_price}</option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Product Colour</label>
                <div className="flex gap-2">
                  {(activeTemplate?.available_colors || ["#FFFFFF", "#172033", "#2463EB"]).map((c: string) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      className={`w-8 h-8 rounded-full border-2 ${color === c ? "border-brand-primary scale-110" : "border-slate-300"}`}
                      style={{ backgroundColor: c.startsWith("#") ? c : "#fff" }}
                    />
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Size & Quantity</label>
                <div className="flex gap-2">
                  <select value={size} onChange={(e) => setSize(e.target.value)} className="px-2.5 py-2 rounded-xl border border-slate-200 text-sm">
                    {(activeTemplate?.available_sizes || ["Standard"]).map((s: string) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                  <input type="number" min={1} value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} className="w-20 px-2.5 py-2 rounded-xl border border-slate-200 text-sm" />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-brand-navy mb-1">2. Upload Photo / Logo / Artwork</label>
              <input type="file" accept="image/*" onChange={handleImageSelect} className="text-sm" />
            </div>

            <div className="space-y-2 border-t pt-3">
              <label className="block text-xs font-semibold text-brand-navy flex items-center gap-1"><Type className="w-4 h-4" /> 3. Custom Text</label>
              <input value={textInput} onChange={(e) => setTextInput(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <label className="flex items-center gap-1">Color <input type="color" value={textColor} onChange={(e) => setTextColor(e.target.value)} /></label>
                <label className="flex items-center gap-1">Size <input type="range" min={12} max={42} value={fontSize} onChange={(e) => setFontSize(Number(e.target.value))} /></label>
                <Button type="button" size="sm" variant="outline" onClick={() => setRotation((r) => (r + 15) % 360)}><RotateCw className="w-3.5 h-3.5" /> Rotate</Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => { setTextInput(""); setUploadedPreview(null); }}><Trash2 className="w-3.5 h-3.5" /> Clear</Button>
              </div>
            </div>

            <div className="pt-2">
              {user ? (
                <Button size="lg" className="w-full" onClick={submitDesign}>
                  Submit Design for Approval (₹{(activeTemplate?.base_price || 0) * quantity})
                </Button>
              ) : (
                <Link href="/auth"><Button size="lg" className="w-full">Sign In to Submit Design</Button></Link>
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
