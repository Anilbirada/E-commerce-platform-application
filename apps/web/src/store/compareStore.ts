"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface CompareItem {
  id: number;
  name: string;
  slug: string;
  selling_price: number;
  image_url?: string | null;
}

interface DiscoveryState {
  compareItems: CompareItem[];
  recentSearches: string[];
  guestRecentlyViewed: any[];
  toggleCompare: (item: CompareItem) => { added: boolean; limitReached?: boolean };
  removeCompare: (id: number) => void;
  clearCompare: () => void;
  addRecentSearch: (term: string) => void;
  clearRecentSearches: () => void;
  addGuestRecentlyViewed: (product: any) => void;
  clearGuestRecentlyViewed: () => void;
}

export const useDiscoveryStore = create<DiscoveryState>()(
  persist(
    (set, get) => ({
      compareItems: [],
      recentSearches: [],
      guestRecentlyViewed: [],
      toggleCompare: (item) => {
        const cur = get().compareItems;
        if (cur.some((x) => x.id === item.id)) {
          set({ compareItems: cur.filter((x) => x.id !== item.id) });
          return { added: false };
        }
        if (cur.length >= 4) {
          return { added: false, limitReached: true };
        }
        set({ compareItems: [...cur, item] });
        return { added: true };
      },
      removeCompare: (id) =>
        set({ compareItems: get().compareItems.filter((x) => x.id !== id) }),
      clearCompare: () => set({ compareItems: [] }),
      addRecentSearch: (term) => {
        const clean = term.trim();
        if (clean.length < 2) return;
        const prev = get().recentSearches.filter(
          (s) => s.toLowerCase() !== clean.toLowerCase()
        );
        set({ recentSearches: [clean, ...prev].slice(0, 8) });
      },
      clearRecentSearches: () => set({ recentSearches: [] }),
      addGuestRecentlyViewed: (product) => {
        if (!product?.id) return;
        const prev = get().guestRecentlyViewed.filter((p) => p.id !== product.id);
        set({ guestRecentlyViewed: [product, ...prev].slice(0, 12) });
      },
      clearGuestRecentlyViewed: () => set({ guestRecentlyViewed: [] }),
    }),
    { name: "adhya-discovery-store" }
  )
);
