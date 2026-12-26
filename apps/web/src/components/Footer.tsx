"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";

function cleanField(val?: string | null, fallback = ""): string {
  if (!val || val.includes("[TO BE")) return fallback;
  return val;
}

export function Footer() {
  const { data: settings } = useQuery({
    queryKey: ["public-settings"],
    queryFn: () => apiFetch("/settings"),
    staleTime: 5 * 60_000,
  });

  const storeName =
    settings?.store_display_name && settings.store_display_name !== "[CLIENT TO CONFIRM]"
      ? settings.store_display_name
      : "ADHYA FANCY GENERAL STORE";

  const address = cleanField(
    settings?.physical_address,
    "#108, Pillappa Building, Near Saphalamma Kattemaraya Temple, Yaranadahalli, Karnataka – 560105"
  );
  const phone = cleanField(settings?.contact_number, "7676997703, 6361076303");
  const whatsapp = cleanField(settings?.whatsapp_number, "7676997703");
  const email = cleanField(settings?.business_email, "Adhyafancygeneralstore@gmail.com");
  const mapsUrl = settings?.google_maps_url || "https://maps.app.goo.gl/fFhwmMPq6gbVZwfW6";

  return (
    <footer className="bg-brand-navy text-slate-300 pt-12 pb-24 md:pb-12 mt-16">
      <div className="max-w-[1440px] mx-auto px-4 grid grid-cols-1 md:grid-cols-4 gap-8">
        <div>
          <h3 className="text-white font-bold text-lg mb-3">{storeName}</h3>
          <p className="text-sm text-slate-300 leading-relaxed mb-3">
            {settings?.store_description ||
              "Complete digital retail storefront, online printing, customized gifts, and B2B ordering."}
          </p>
          <p className="text-xs text-slate-400">{address}</p>
          <a
            href={mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block text-xs text-amber-300 hover:underline mt-1.5 font-semibold"
          >
            View Store on Google Maps (Get Directions) →
          </a>
          {settings?.gstin && (
            <p className="text-xs text-slate-400 mt-1">GSTIN: {settings.gstin}</p>
          )}
        </div>

        <div>
          <h4 className="text-white font-semibold text-sm mb-3">Shop &amp; Services</h4>
          <ul className="space-y-2 text-sm">
            <li><Link href="/products" className="hover:text-white">All Products</Link></li>
            <li><Link href="/printing" className="hover:text-white">Printing Services</Link></li>
            <li><Link href="/customization" className="hover:text-white">Customized Gifts</Link></li>
            <li><Link href="/wholesale" className="hover:text-white">Wholesale &amp; Bulk Orders</Link></li>
          </ul>
        </div>

        <div>
          <h4 className="text-white font-semibold text-sm mb-3">Customer Care</h4>
          <ul className="space-y-2 text-sm">
            <li><Link href="/account" className="hover:text-white">My Account &amp; Orders</Link></li>
            <li><Link href="/wishlist" className="hover:text-white">Wishlist</Link></li>
            <li><Link href="/cart" className="hover:text-white">Shopping Cart</Link></li>
            <li><Link href="/contact" className="hover:text-white">Contact Store</Link></li>
          </ul>
        </div>

        <div>
          <h4 className="text-white font-semibold text-sm mb-3">Contact &amp; Support</h4>
          <p className="text-sm">Phone: {phone}</p>
          <p className="text-sm mt-1">WhatsApp: {whatsapp}</p>
          <p className="text-sm mt-1">Email: {email}</p>
          <p className="text-xs text-slate-400 mt-4">
            © {storeName} • Currency: INR (₹)
          </p>
        </div>
      </div>
    </footer>
  );
}
