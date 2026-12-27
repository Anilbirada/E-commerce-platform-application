"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Send, X, Sparkles, ShoppingCart, MessageCircle, Headphones } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { resolveMediaUrl } from "@/components/ui/ProductVisual";
import { useAuthStore } from "@/store/authStore";
import { buildWhatsAppHref } from "@/components/FloatingWhatsAppButton";

const QUICK_PROMPTS = [
  "Show me bangles",
  "Is free delivery available?",
  "Where is your shop?",
  "Do you provide Xerox services?",
];

const DOCK_STORAGE_KEY = "adhya_support_dock_expanded";

export function FloatingSupportDock() {
  const pathname = usePathname();
  const isAdmin = pathname?.startsWith("/admin");
  const qc = useQueryClient();
  const { accessToken } = useAuthStore();

  const [dockExpanded, setDockExpanded] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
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

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(DOCK_STORAGE_KEY);
      if (saved === "1") setDockExpanded(true);
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleDock = () => {
    setDockExpanded((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(DOCK_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  };

  const { data: pubSettings } = useQuery({
    queryKey: ["public-settings"],
    queryFn: () => apiFetch("/settings"),
    staleTime: 60_000,
    enabled: !isAdmin,
  });

  if (isAdmin) return null;

  const { enabled: waEnabled, href: waHref } = buildWhatsAppHref(pubSettings);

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
        {
          role: "assistant",
          text:
            err.message ||
            "Adhya AI is temporarily unavailable. You can reach us via WhatsApp.",
        },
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

  const isProductDetail = Boolean(pathname && pathname.startsWith("/products/") && pathname !== "/products");

  return (
    <div
      data-testid="floating-support-dock"
      className={`fixed ${isProductDetail ? "bottom-[144px]" : "bottom-[76px]"} md:bottom-5 left-3 sm:left-4 z-40 pointer-events-none flex flex-col items-start gap-2.5`}
    >
      {aiOpen && (
        <div className="pointer-events-auto w-[calc(100vw-2rem)] sm:w-96 bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[68vh] sm:max-h-[520px] overscroll-contain">
          <div className="bg-gradient-to-r from-[#102A56] via-[#2563EB] to-[#7C3AED] text-white px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2 font-bold text-sm">
              <Sparkles className="w-4 h-4 text-amber-300" />
              Ask Adhya AI
            </div>
            <button
              type="button"
              onClick={() => setAiOpen(false)}
              aria-label="Close Adhya AI"
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-white/10"
            >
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
                      <div
                        key={r.id}
                        className="flex items-center gap-2.5 p-2 rounded-xl border border-slate-200 bg-slate-50"
                      >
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
                            onClick={() => setAiOpen(false)}
                            className="block text-xs font-bold text-[#102A56] hover:text-[#2563EB] truncate"
                          >
                            {r.name}
                          </Link>
                          <div className="flex items-center gap-2 text-[11px] mt-0.5">
                            <span className="font-extrabold text-[#2563EB]">
                              ₹{r.selling_price}
                            </span>
                            <span
                              className={
                                r.in_stock
                                  ? "text-emerald-600 font-semibold"
                                  : "text-red-500 font-semibold"
                              }
                            >
                              {r.in_stock
                                ? `In Stock (${r.available_stock})`
                                : "Out of Stock"}
                            </span>
                          </div>
                        </div>
                        {r.in_stock && r.variant_id && (
                          <button
                            type="button"
                            onClick={() => handleQuickAddCart(r.variant_id, r.name)}
                            className="p-2 rounded-lg bg-[#2563EB] text-white hover:bg-blue-700 shrink-0"
                            title="Add to Cart"
                            aria-label={`Add ${r.name} to cart`}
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
                    className="px-2.5 py-1.5 rounded-full bg-white border border-blue-200 text-[11px] font-semibold text-[#2563EB] hover:bg-blue-50"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
            {cartNote && (
              <div className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-lg">
                {cartNote}
              </div>
            )}
          </div>
          <form
            onSubmit={sendMessage}
            className="p-2.5 bg-white border-t border-slate-200 flex gap-2"
          >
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
              aria-label="Send message"
              className="min-w-[44px] min-h-[40px] px-3 py-2 rounded-xl bg-[#2563EB] text-white hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* Collapsible Support Actions (AI + WhatsApp) */}
      {dockExpanded && !aiOpen && (
        <div className="pointer-events-auto flex flex-col items-start gap-2 animate-in fade-in slide-in-from-bottom-2 duration-150">
          <button
            type="button"
            onClick={() => {
              setAiOpen(true);
            }}
            aria-label="Ask Adhya AI"
            className="min-h-[44px] px-4 rounded-full bg-gradient-to-r from-[#2563EB] to-[#7C3AED] text-white shadow-lg hover:scale-[1.02] transition-transform flex items-center gap-2 text-xs font-extrabold"
          >
            <Sparkles className="w-4 h-4 text-amber-300" />
            <span>Ask Adhya AI</span>
          </button>

          {waEnabled && waHref && (
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Chat with us on WhatsApp"
              className="min-h-[44px] px-4 rounded-full bg-[#25D366] hover:bg-[#1EBE5D] text-white shadow-lg hover:scale-[1.02] transition-transform flex items-center gap-2 text-xs font-extrabold"
            >
              <svg viewBox="0 0 32 32" className="w-4 h-4 fill-current" aria-hidden="true">
                <path d="M16.002 3.2c-7.06 0-12.8 5.74-12.8 12.8 0 2.256.589 4.457 1.707 6.396L3.2 28.8l6.58-1.693a12.75 12.75 0 0 0 6.222 1.613h.005c7.058 0 12.798-5.74 12.798-12.8 0-3.42-1.333-6.635-3.753-9.054A12.716 12.716 0 0 0 16.002 3.2zm0 23.36h-.004a10.59 10.59 0 0 1-5.402-1.478l-.388-.23-3.904 1.005 1.042-3.805-.252-.402a10.556 10.556 0 0 1-1.622-5.65c0-5.826 4.74-10.565 10.534-10.565 2.814 0 5.458 1.097 7.448 3.088a10.474 10.474 0 0 1 3.084 7.482c-.002 5.825-4.742 10.555-10.536 10.555z" />
              </svg>
              <span>WhatsApp Support</span>
            </a>
          )}
        </div>
      )}

      {/* Single Primary Floating Support Toggle Button (>=44x44px touch target) */}
      <button
        type="button"
        onClick={() => {
          if (aiOpen) {
            setAiOpen(false);
          } else {
            toggleDock();
          }
        }}
        aria-label={
          aiOpen
            ? "Close Adhya Support"
            : dockExpanded
            ? "Collapse Support Menu"
            : "Open Adhya Support & AI Assistant"
        }
        title="Adhya AI & WhatsApp Support"
        className="pointer-events-auto min-w-[48px] min-h-[48px] px-3.5 rounded-full bg-gradient-to-r from-[#102A56] via-[#2563EB] to-[#059669] text-white shadow-[0_8px_24px_rgba(16,42,86,0.35)] hover:scale-105 active:scale-95 transition-transform flex items-center justify-center gap-2 text-xs font-extrabold"
      >
        {dockExpanded || aiOpen ? (
          <X className="w-5 h-5" />
        ) : (
          <>
            <Headphones className="w-5 h-5" />
            <span className="hidden sm:inline">Help &amp; AI</span>
          </>
        )}
      </button>
    </div>
  );
}
