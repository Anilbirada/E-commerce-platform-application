"use client";

import React, { useState } from "react";

const CATEGORY_FILE_MAP: [string, string][] = [
  ["bangles", "bangles"],
  ["jewel", "bangles"],
  ["necklace", "bangles"],
  ["earring", "bangles"],
  ["bridal", "bangles"],
  ["beauty", "beauty"],
  ["hygiene", "hygiene"],
  ["pooja", "pooja"],
  ["grocer", "groceries"],
  ["stationery", "stationery"],
  ["paper", "paper"],
  ["arts", "arts"],
  ["printing", "printing"],
  ["custom", "custom"],
  ["tailor", "tailoring"],
  ["mobile", "mobile"],
  ["household", "household"],
  ["toy", "toys"],
  ["gift", "giftwrap"],
  ["festival", "festival"],
];

function getStudioImage(categoryName?: string | null): string {
  const lower = (categoryName || "").toLowerCase();
  for (const [key, file] of CATEGORY_FILE_MAP) {
    if (lower.includes(key)) return `/images/studio/${file}.svg`;
  }
  return "/images/studio/paper.svg";
}

export function resolveMediaUrl(url?: string | null): string | null {
  if (!url) return null;
  if (
    url.startsWith("http://") ||
    url.startsWith("https://") ||
    url.startsWith("/images/") ||
    url.startsWith("/media/product-images/") ||
    url.startsWith("/media/public/product-images/")
  ) {
    return url;
  }
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || "/api/v1";
  if (apiUrl.startsWith("/")) {
    return url.startsWith("/") ? url : `/${url}`;
  }
  const gatewayBase = apiUrl.replace(/\/api\/v1$/, "");
  return `${gatewayBase}${url.startsWith("/") ? url : `/${url}`}`;
}

export function ProductVisual({
  imageUrl,
  productName,
  brandName,
  categoryName,
  className = "",
  priority = false,
}: {
  imageUrl?: string | null;
  productName: string;
  brandName?: string | null;
  categoryName?: string | null;
  className?: string;
  showLabel?: boolean;
  priority?: boolean;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const resolved = resolveMediaUrl(imageUrl);
  const studioSrc = getStudioImage(categoryName);
  const finalSrc = resolved && !imgFailed ? resolved : studioSrc;

  return (
    <div className={`relative w-full h-full bg-white flex items-center justify-center p-2 overflow-hidden ${className}`}>
      <img
        src={finalSrc}
        alt={productName}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        fetchPriority={priority ? "high" : "auto"}
        onError={() => setImgFailed(true)}
        className="w-full h-full object-contain transition-transform duration-300 group-hover:scale-105"
      />
      {brandName && (!resolved || imgFailed) && (
        <span className="absolute bottom-2.5 right-2.5 px-2.5 py-0.5 rounded-full bg-white/95 border border-slate-200/80 text-[11px] font-bold uppercase tracking-wide text-brand-navy shadow-sm">
          {brandName}
        </span>
      )}
    </div>
  );
}
