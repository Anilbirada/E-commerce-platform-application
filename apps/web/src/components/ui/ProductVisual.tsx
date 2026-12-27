"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";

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

const OPTIMIZED_REMOTE_HOSTS = new Set([
  "e-commerce-platform-application-uzj0.onrender.com",
  "adhya-fancy-and-general-store.vercel.app",
]);

function getStudioImage(categoryName?: string | null): string {
  const lower = (categoryName || "").toLowerCase();
  for (const [key, file] of CATEGORY_FILE_MAP) {
    if (lower.includes(key)) return `/images/studio/${file}.svg`;
  }
  return "/images/studio/paper.svg";
}

export function resolveMediaUrl(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("/images/") ||
    trimmed.startsWith("/media/product-images/")
  ) {
    return trimmed;
  }
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || "/api/v1";
  if (apiUrl.startsWith("/")) {
    return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  }
  const gatewayBase = apiUrl.replace(/\/api\/v1$/, "");
  return `${gatewayBase}${trimmed.startsWith("/") ? trimmed : `/${trimmed}`}`;
}

function canUseNextImage(src: string): boolean {
  if (src.endsWith(".svg") || src.startsWith("data:") || src.startsWith("blob:")) {
    return false;
  }
  if (src.startsWith("/")) return true;
  try {
    const parsed = new URL(src);
    return parsed.protocol === "https:" && OPTIMIZED_REMOTE_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}

export function ProductVisual({
  imageUrl,
  productName,
  brandName,
  categoryName,
  className = "",
  priority = false,
  sizes = "(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw",
}: {
  imageUrl?: string | null;
  productName: string;
  brandName?: string | null;
  categoryName?: string | null;
  className?: string;
  showLabel?: boolean;
  priority?: boolean;
  sizes?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setImgFailed(false);
    setLoaded(false);
  }, [imageUrl]);

  const resolved = resolveMediaUrl(imageUrl);
  const studioSrc = getStudioImage(categoryName);
  const finalSrc = resolved && !imgFailed ? resolved : studioSrc;
  const useNextImg = canUseNextImage(finalSrc);

  return (
    <div className={`relative w-full h-full bg-white flex items-center justify-center p-2 overflow-hidden ${className}`}>
      {!loaded && !finalSrc.endsWith(".svg") && (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-slate-100 via-slate-50 to-slate-100 animate-pulse"
        />
      )}
      {useNextImg ? (
        <Image
          src={finalSrc}
          alt={productName}
          fill
          sizes={sizes}
          priority={priority}
          quality={78}
          onLoad={() => setLoaded(true)}
          onError={() => {
            setImgFailed(true);
            setLoaded(true);
          }}
          className={`object-contain p-2 transition-all duration-300 group-hover:scale-105 ${
            loaded ? "opacity-100" : "opacity-0"
          }`}
        />
      ) : (
        <img
          src={finalSrc}
          alt={productName}
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          fetchPriority={priority ? "high" : "auto"}
          onLoad={() => setLoaded(true)}
          onError={() => {
            setImgFailed(true);
            setLoaded(true);
          }}
          className={`w-full h-full object-contain transition-all duration-300 group-hover:scale-105 ${
            loaded || finalSrc.endsWith(".svg") ? "opacity-100" : "opacity-0"
          }`}
        />
      )}
      {brandName && (!resolved || imgFailed) && (
        <span className="absolute bottom-2.5 right-2.5 px-2.5 py-0.5 rounded-full bg-white/95 border border-slate-200/80 text-[11px] font-bold uppercase tracking-wide text-brand-navy shadow-sm">
          {brandName}
        </span>
      )}
    </div>
  );
}
