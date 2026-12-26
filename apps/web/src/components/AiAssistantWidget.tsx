"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Send, X, Sparkles, ShoppingCart, MessageCircle } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { resolveMediaUrl } from "@/components/ui/ProductVisual";
import { useAuthStore } from "@/store/authStore";
import { useQueryClient } from "@tanstack/react-query";

const QUICK_PROMPTS = [
  "Show me bangles",
  "Is free delivery available?",
  "Where is your shop?",
  "Do you provide Xerox services?",
];

export function AiAssistantWidget() {
  const pathname = usePathname();
  const qc = useQueryClient();
  const { accessToken } = useAuthStore();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [cartNote, setCartNote] = useState("");
  const [messages, setMessages] = useState<
    { role: "user" | "assistant"; text: string; recommendations?: any[]; whatsapp_url?: string }[]
  >([
    {
      role: "assistant",
      text: "Namaste! I'm Adhya AI. Ask me about live product prices, stock availability, bangles, stationery, printing/Xerox, free ₹500+ Bengaluru delivery, or your order status.",
    },
  ]);

  if (pathname?.startsWith("/admin")) return null;

  const askText = async (text: string) => {
    if (!text.trim() || loading) return;
    setMessages((prev) => [...prev, { role: "user", text }]);
    setLoading(true);
    try {
      const res = await apiFetch("/ai/assistant", {
        method: "POST",
        body: JSON.stringify({ message: text }),
      });
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: res.reply,
          recommendations: res.recommendations || [],
          whatsapp_url: res.whatsapp_url || undefined,
        },
      ]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", text: err.message || "Adhya AI is temporarily unavailable. You can reach us via WhatsApp below." },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text) return;
    setInput("");
    await askText(text);
  };

  const handleQuickAddCart = async (variantId: number, name: string) => {
    if (!accessToken) {
      setCartNote("Please sign in first to add items to your cart.");
      return;
    }
    try {
      await apiFetch("/cart/items", {
        method: "POST",
        body: JSON.stringify({ variant_id: variantId, quantity: 1 }),
      });
      qc.invalidateQueries({ queryKey: ["cart"] });
      setCartNote(`Added "${name}" to your cart!`);
      setTimeout(() => setCartNote(""), 3000);
    } catch (e: any) {
      setCartNote(e.message || "Could not add to cart.");
    }
  };

  return (
    <div className="fixed bottom-[140px] md:bottom-[84px] right-4 z-40 pointer-events-none">
      {open ? (
        <div className="pointer-events-auto w-[calc(100vw-2rem)] sm:w-96 bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[70vh] sm:max-h-[520px] overscroll-contain">
          <div className="bg-gradient-to-r from-[#102A56] via-[#2563EB] to-[#7C3AED] text-white px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2 font-bold text-sm">
              <Sparkles className="w-4 h-4 text-amber-300" />
              Ask Adhya AI
            </div>
            <button onClick={() => setOpen(false)} aria-label="Close Adhya AI" className="p-1 rounded-lg hover:bg-white/10">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="p-3 space-y-3 overflow-y-auto flex-1 bg-slate-50">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`p-3 rounded-xl text-xs sm:text-sm ${
                  m.role === "user"
                    ? "bg-[#2563EB] text-white ml-8"
                    : "bg-white text-slate-800 mr-4 border border-slate-200/80 shadow-sm"
                }`}
              >
                <p className="leading-relaxed whitespace-pre-line">{m.text}</p>
                {m.recommendations && m.recommendations.length > 0 && (
                  <div className="mt-2.5 space-y-2">
                    {m.recommendations.map((r) => (
                      <div key={r.id} className="flex items-center gap-2.5 p-2 rounded-xl border border-slate-200 bg-slate-50">
                        {r.primary_image && (
                          <img
                            src={resolveMediaUrl(r.primary_image) || r.primary_image}
                            alt={r.name}
                            className="w-11 h-11 rounded-lg object-cover bg-white border shrink-0"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <Link
                            href={`/products/${r.slug}`}
                            onClick={() => setOpen(false)}
                            className="block text-xs font-bold text-[#102A56] hover:text-[#2563EB] truncate"
                          >
                            {r.name}
                          </Link>
                          <div className="flex items-center gap-2 text-[11px] mt-0.5">
                            <span className="font-extrabold text-[#2563EB]">₹{r.selling_price}</span>
                            <span className={r.in_stock ? "text-emerald-600 font-semibold" : "text-red-500 font-semibold"}>
                              {r.in_stock ? `In Stock (${r.available_stock})` : "Out of Stock"}
                            </span>
                          </div>
                        </div>
                        {r.in_stock && r.variant_id && (
                          <button
                            type="button"
                            onClick={() => handleQuickAddCart(r.variant_id, r.name)}
                            className="p-1.5 rounded-lg bg-[#2563EB] text-white hover:bg-blue-700 shrink-0"
                            title="Add to Cart"
                          >
                            <ShoppingCart className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                {m.role === "assistant" && m.whatsapp_url && (
                  <a
                    href={m.whatsapp_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 mt-2 text-[11px] font-bold text-emerald-700 hover:underline"
                  >
                    <MessageCircle className="w-3.5 h-3.5" /> Chat on WhatsApp Support
                  </a>
                )}
              </div>
            ))}
            {messages.length === 1 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {QUICK_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => askText(q)}
                    className="px-2.5 py-1 rounded-full bg-white border border-blue-200 text-[11px] font-semibold text-[#2563EB] hover:bg-blue-50"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
            {cartNote && <div className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-lg">{cartNote}</div>}
          </div>
          <form onSubmit={sendMessage} className="p-2.5 bg-white border-t border-slate-200 flex gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask Adhya AI about products, prices, delivery..."
              className="flex-1 px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-200"
            />
            <button
              type="submit"
              disabled={loading}
              className="px-3 py-2 rounded-xl bg-[#2563EB] text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Ask Adhya AI"
          title="Ask Adhya AI"
          className="pointer-events-auto h-11 md:h-12 px-3.5 rounded-full bg-gradient-to-r from-[#2563EB] to-[#7C3AED] text-white shadow-lg hover:scale-105 transition-transform flex items-center gap-1.5 text-xs font-extrabold"
        >
          <Sparkles className="w-4 h-4 text-amber-300" />
          <span className="hidden sm:inline">Ask Adhya AI</span>
        </button>
      )}
    </div>
  );
}
