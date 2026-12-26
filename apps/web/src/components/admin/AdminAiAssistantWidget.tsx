"use client";

import React, { useState } from "react";
import { Sparkles, Send, X } from "lucide-react";
import { apiFetch } from "@/lib/api";

const ADMIN_PROMPTS = [
  "Show all products with zero stock",
  "How many products are missing prices?",
  "How many orders came today?",
  "How much revenue was recorded this month?",
  "Which products have low stock?",
];

export function AdminAiAssistantWidget() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<{ role: "user" | "assistant"; text: string; rows?: any[] }[]>([
    {
      role: "assistant",
      text: "Hello Admin! Ask me for live PostgreSQL insights: zero-stock items, missing prices, today's orders, pending orders, low stock, or monthly revenue.",
    },
  ]);

  const ask = async (q: string) => {
    if (!q.trim() || loading) return;
    setMessages((prev) => [...prev, { role: "user", text: q }]);
    setLoading(true);
    try {
      const res = await apiFetch("/admin/ai/assistant", {
        method: "POST",
        body: JSON.stringify({ question: q }),
      });
      setMessages((prev) => [...prev, { role: "assistant", text: res.reply, rows: res.rows || [] }]);
    } catch (e: any) {
      setMessages((prev) => [...prev, { role: "assistant", text: e.message || "Admin AI is unavailable." }]);
    } finally {
      setLoading(false);
    }
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = input.trim();
    if (!q) return;
    setInput("");
    await ask(q);
  };

  return (
    <div className="fixed bottom-[72px] lg:bottom-5 right-4 z-50">
      {open ? (
        <div className="w-[calc(100vw-2rem)] sm:w-[420px] bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[70vh] sm:max-h-[540px]">
          <div className="bg-[#102A56] text-white px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2 font-bold text-sm">
              <Sparkles className="w-4 h-4 text-cyan-300" />
              Adhya Admin AI Business Assistant
            </div>
            <button onClick={() => setOpen(false)} aria-label="Close Admin AI" className="p-1 rounded-lg hover:bg-white/10">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="p-3 space-y-3 overflow-y-auto flex-1 bg-slate-50">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`p-3 rounded-xl text-xs ${
                  m.role === "user"
                    ? "bg-[#2563EB] text-white ml-8"
                    : "bg-white text-slate-800 mr-2 border border-slate-200 shadow-sm"
                }`}
              >
                <p className="leading-relaxed whitespace-pre-line font-medium">{m.text}</p>
                {m.rows && m.rows.length > 0 && (
                  <div className="mt-2 max-h-40 overflow-y-auto border border-slate-100 rounded-lg divide-y divide-slate-100 bg-slate-50">
                    {m.rows.map((r, rIdx) => (
                      <div key={rIdx} className="px-2 py-1.5 text-[11px] flex flex-wrap justify-between gap-1">
                        <span className="font-mono font-bold text-[#102A56]">{r.sku || r.order_number}</span>
                        <span className="truncate max-w-[180px] text-slate-600">{r.name || r.status}</span>
                        <span className="font-bold text-[#2563EB]">
                          {r.available !== undefined
                            ? `Avail: ${r.available}`
                            : r.total !== undefined
                              ? `₹${r.total}`
                              : r.qty_sold !== undefined
                                ? `${r.qty_sold} sold`
                                : r.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {messages.length === 1 && (
              <div className="flex flex-wrap gap-1.5">
                {ADMIN_PROMPTS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => ask(p)}
                    className="px-2.5 py-1 rounded-full bg-white border border-blue-200 text-[11px] font-semibold text-[#102A56] hover:bg-blue-50"
                  >
                    {p}
                  </button>
                ))}
              </div>
            )}
          </div>
          <form onSubmit={onSubmit} className="p-2.5 bg-white border-t border-slate-200 flex gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about stock, missing prices, orders, revenue..."
              className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-200"
            />
            <button
              type="submit"
              disabled={loading}
              className="px-3 py-2 rounded-xl bg-[#102A56] text-white hover:bg-[#1e3a8a] disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="h-11 px-4 rounded-full bg-gradient-to-r from-[#102A56] to-[#2563EB] text-white shadow-xl hover:scale-105 transition-transform flex items-center gap-2 text-xs font-extrabold"
        >
          <Sparkles className="w-4 h-4 text-cyan-300" />
          <span>Admin AI</span>
        </button>
      )}
    </div>
  );
}
