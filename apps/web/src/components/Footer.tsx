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
  });

  const storeName =
    settings?.store_display_name && settings.store_display_name !== "[CLIENT TO CONFIRM]"
      ? settings.store_display_name
      : "Adhya Fancy & General Store";

  const address = cleanField(settings?.physical_address, "Local Retail Flagship Store & Online Fulfilment");
  const phone = cleanField(settings?.contact_number, "Customer Support Portal");
  const whatsapp = cleanField(settings?.whatsapp_number, "Available on Storefront");
  const email = cleanField(settings?.business_email, "support@rsrtechnologies.local");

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
          {settings?.gstin && (
            <p className="text-xs text-slate-400 mt-1">GSTIN: {settings.gstin}</p>
          )}
        </div>

        <div>
          <h4 className="text-white font-semibold text-sm mb-3">Shop &amp; Services</h4>
          <ul className="space-y-2 text-sm">
            <li><Link href="/products" className="hover:text-white">All Products</Link></li>
            <li><Link href="/printing" className="hover:text-white">Online Xerox &amp; Printing</Link></li>
            <li><Link href="/customization" className="hover:text-white">Customized Gift Studio</Link></li>
            <li><Link href="/b2b" className="hover:text-white">B2B &amp; Corporate Bulk Orders</Link></li>
          </ul>
        </div>

        <div>
          <h4 className="text-white font-semibold text-sm mb-3">Customer Care</h4>
          <ul className="space-y-2 text-sm">
            <li><Link href="/account" className="hover:text-white">My Account &amp; Orders</Link></li>
            <li><Link href="/cart" className="hover:text-white">Shopping Cart</Link></li>
            <li><Link href="/checkout" className="hover:text-white">Checkout &amp; Store Pickup</Link></li>
            <li><Link href="/auth" className="hover:text-white">Sign In / Register</Link></li>
          </ul>
        </div>

        <div>
          <h4 className="text-white font-semibold text-sm mb-3">Contact &amp; Support</h4>
          <p className="text-sm">Phone: {phone}</p>
          <p className="text-sm mt-1">WhatsApp: {whatsapp}</p>
          <p className="text-sm mt-1">Email: {email}</p>
          <p className="text-xs text-slate-400 mt-4">
            Developed by RSR Technologies • Currency: INR (₹)
          </p>
        </div>
      </div>
    </footer>
  );
}
