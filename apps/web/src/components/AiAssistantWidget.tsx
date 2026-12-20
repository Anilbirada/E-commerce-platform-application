"use client";

import React, { useState } from "react";
import Link from "next/link";
import { MessageSquare, Send, X, Sparkles } from "lucide-react";
import { apiFetch } from "@/lib/api";

export function AiAssistantWidget() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<
    { role: "user" | "assistant"; text: string; recommendations?: any[] }[]
  >([
    {
      role: "assistant",
      text: "Hi! I'm your AI Shopping Assistant. Ask me to find products, gift ideas, printing services, or check your order status.",
    },
  ]);

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || loading) return;
    const text = input.trim();
    setInput("");
    setMessages((prev) => [...prev, { role: "user", text }]);
    setLoading(true);
    try {
      const res = await apiFetch("/ai/assistant", {
        method: "POST",
        body: JSON.stringify({ message: text }),
      });
      setMessages((prev) => [
        ...prev,
        { role: "assistant", text: res.reply, recommendations: res.recommendations || [] },
      ]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", text: err.message || "AI assistant is unavailable." },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed bottom-[78px] md:bottom-5 right-4 z-40 pointer-events-none">
      {open ? (
        <div className="pointer-events-auto w-[calc(100vw-2rem)] sm:w-96 bg-white rounded-2xl shadow-elevated border border-slate-200 overflow-hidden flex flex-col max-h-[68vh] sm:max-h-[480px] overscroll-contain">
          <div className="bg-brand-navy text-white px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2 font-semibold text-sm">
              <Sparkles className="w-4 h-4 text-amber-300" />
              AI Shopping Assistant
            </div>
            <button onClick={() => setOpen(false)} aria-label="Close AI assistant">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="p-3 space-y-3 overflow-y-auto flex-1 bg-brand-bg">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`p-3 rounded-xl text-sm ${
                  m.role === "user"
                    ? "bg-brand-primary text-white ml-8"
                    : "bg-white text-brand-text mr-6 border border-slate-100"
                }`}
              >
                <p>{m.text}</p>
                {m.recommendations && m.recommendations.length > 0 && (
                  <div className="mt-2 space-y-1">
                    {m.recommendations.map((r) => (
                      <Link
                        key={r.id}
                        href={`/products/${r.slug}`}
                        className="block text-xs font-semibold text-brand-primary hover:underline"
                      >
                        • {r.name} — ₹{r.selling_price}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
          <form onSubmit={sendMessage} className="p-2.5 bg-white border-t border-slate-100 flex gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about products or orders..."
              className="flex-1 px-3 py-2 text-sm rounded-xl border border-slate-200"
            />
            <button
              type="submit"
              disabled={loading}
              className="px-3 py-2 rounded-xl bg-brand-primary text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Ask AI Shopping Assistant"
          title="Ask AI Shopping Assistant"
          className="pointer-events-auto w-11 h-11 md:w-12 md:h-12 rounded-full bg-gradient-to-r from-blue-600 to-cyan-500 text-white shadow-elevated hover:scale-105 motion-reduce:transition-none transition-transform flex items-center justify-center"
        >
          <Sparkles className="w-5 h-5" />
        </button>
      )}
    </div>
  );
}
