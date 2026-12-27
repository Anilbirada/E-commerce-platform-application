import React from "react";
import { HomePageClient, type StorefrontBffData } from "@/components/HomePageClient";

// ISR: Vercel Edge caches the pre-rendered storefront HTML for 30s and serves stale-while-revalidate,
// giving customers sub-second initial load even if the upstream Render backend is cold-starting.
export const revalidate = 120;

async function fetchInitialStorefront(): Promise<StorefrontBffData | null> {
  const apiBase = process.env.NEXT_PUBLIC_API_URL;
  if (!apiBase || !apiBase.startsWith("http")) {
    return null;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${apiBase}/bff/storefront`, {
      next: { revalidate: 120 },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data as StorefrontBffData;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export default async function HomePage() {
  const initialBff = await fetchInitialStorefront();
  return <HomePageClient initialBff={initialBff} />;
}
