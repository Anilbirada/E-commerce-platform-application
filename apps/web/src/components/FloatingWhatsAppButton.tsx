"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";

export function buildWhatsAppHref(
  settings: any,
  customMessage?: string
): { enabled: boolean; href: string | null; displayNumber: string } {
  const waCfg = settings?.customer_support_details?.whatsapp || {};
  const enabled = waCfg.enabled !== undefined ? Boolean(waCfg.enabled) : true;
  const rawNum = String(waCfg.number || settings?.whatsapp_number || settings?.contact_number || "").trim();
  const digits = rawNum.replace(/\D/g, "");
  if (!digits) return { enabled: false, href: null, displayNumber: "" };
  const cc = String(waCfg.country_code || "91").replace(/\D/g, "") || "91";
  const fullDigits = digits.length === 10 ? `${cc}${digits}` : digits;
  const defaultMsg =
    waCfg.default_greeting ||
    "Hello ADHYA FANCY GENERAL STORE! I would like to know more about your products and services.";
  const msg = customMessage || defaultMsg;
  return {
    enabled,
    href: `https://wa.me/${fullDigits}?text=${encodeURIComponent(msg)}`,
    displayNumber: `+${fullDigits}`,
  };
}

export function FloatingWhatsAppButton() {
  const pathname = usePathname();
  const isAdmin = pathname?.startsWith("/admin");

  const { data: pubSettings } = useQuery({
    queryKey: ["public-settings"],
    queryFn: () => apiFetch("/settings"),
    staleTime: 60_000,
    enabled: !isAdmin,
  });

  if (isAdmin) return null;
  const { enabled, href } = buildWhatsAppHref(pubSettings);
  if (!enabled || !href) return null;

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chat with us on WhatsApp"
      title="Chat with us on WhatsApp"
      className="fixed bottom-[76px] md:bottom-5 right-4 z-50 group flex items-center gap-2"
    >
      <span className="hidden sm:inline-block px-3 py-1.5 rounded-full bg-white text-[#102A56] text-xs font-bold shadow-lg border border-emerald-200 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
        Chat with us on WhatsApp
      </span>
      <span className="relative flex items-center justify-center w-13 h-13 md:w-14 md:h-14 rounded-full bg-[#25D366] hover:bg-[#1EBE5D] text-white shadow-[0_8px_24px_rgba(37,211,102,0.45)] transition-transform hover:scale-105 active:scale-95">
        <span className="absolute inset-0 rounded-full bg-[#25D366] animate-ping opacity-25 motion-reduce:hidden pointer-events-none" />
        <svg viewBox="0 0 32 32" className="w-7 h-7 fill-current relative z-10" aria-hidden="true">
          <path d="M16.002 3.2c-7.06 0-12.8 5.74-12.8 12.8 0 2.256.589 4.457 1.707 6.396L3.2 28.8l6.58-1.693a12.75 12.75 0 0 0 6.222 1.613h.005c7.058 0 12.798-5.74 12.798-12.8 0-3.42-1.333-6.635-3.753-9.054A12.716 12.716 0 0 0 16.002 3.2zm0 23.36h-.004a10.59 10.59 0 0 1-5.402-1.478l-.388-.23-3.904 1.005 1.042-3.805-.252-.402a10.556 10.556 0 0 1-1.622-5.65c0-5.826 4.74-10.565 10.534-10.565 2.814 0 5.458 1.097 7.448 3.088a10.474 10.474 0 0 1 3.084 7.482c-.002 5.825-4.742 10.555-10.536 10.555zm5.78-7.91c-.317-.159-1.874-.925-2.164-1.03-.29-.106-.502-.159-.713.159-.211.317-.819 1.03-1.004 1.242-.185.211-.37.238-.687.079-.317-.159-1.339-.494-2.55-1.574-.942-.84-1.578-1.878-1.763-2.195-.185-.317-.02-.489.139-.647.143-.142.317-.37.476-.555.159-.185.211-.317.317-.529.106-.211.053-.396-.026-.555-.079-.159-.713-1.719-.977-2.353-.257-.618-.519-.534-.713-.544l-.608-.01c-.211 0-.555.079-.846.396-.291.317-1.11 1.084-1.11 2.644s1.136 3.067 1.295 3.279c.159.211 2.237 3.415 5.419 4.789.757.327 1.348.522 1.809.668.76.241 1.452.207 1.999.126.61-.091 1.874-.766 2.138-1.506.264-.74.264-1.375.185-1.507-.079-.132-.29-.211-.608-.37z" />
        </svg>
      </span>
    </a>
  );
}
