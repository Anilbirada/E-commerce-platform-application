"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Mail, MapPin, Phone, Clock, Store, Printer, Building2 } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Button, Card, LoadingState } from "@/components/ui/DesignSystem";

export default function ContactPage() {
  const { data: settings, isLoading } = useQuery({
    queryKey: ["public-settings"],
    queryFn: () => apiFetch("/settings"),
  });

  if (isLoading) return <LoadingState label="Loading store contact details..." />;

  const storeName = settings?.store_display_name || "ADHYA FANCY GENERAL STORE";
  const address =
    settings?.physical_address ||
    "#108, Pillappa Building, Near Saphalamma Kattemaraya Temple, Yaranadahalli, Karnataka – 560105";
  const mapsUrl = settings?.google_maps_url || "https://maps.app.goo.gl/nonzWPNJ9Aa7GV9m7";
  const phone = settings?.contact_number || "7676997703, 6361076303";
  const email = settings?.business_email || "Adhyafancygeneralstore@gmail.com";
  const hours = settings?.opening_hours;

  return (
    <div className="max-w-5xl mx-auto px-4 py-10 space-y-8">
      <div className="bg-gradient-to-r from-brand-navy via-blue-900 to-purple-800 text-white rounded-3xl p-8">
        <h1 className="text-3xl font-bold mb-2">Contact {storeName}</h1>
        <p className="text-blue-100 text-sm max-w-2xl">
          Visit our physical retail store in Yaranadahalli or reach out for retail, wholesale, Xerox, printing, and customized gift inquiries.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card className="p-6 space-y-4">
          <div className="flex items-start gap-3">
            <MapPin className="w-5 h-5 text-brand-primary shrink-0 mt-1" />
            <div>
              <h2 className="font-bold text-brand-navy">Store Address</h2>
              <p className="text-sm text-brand-muted mt-1 leading-relaxed">{address}</p>
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 mt-2 px-3 py-1.5 rounded-xl bg-blue-50 text-brand-primary text-xs font-bold hover:bg-blue-100 transition-colors"
              >
                <MapPin className="w-3.5 h-3.5" /> Open Shop Location in Google Maps
              </a>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <Phone className="w-5 h-5 text-brand-primary shrink-0 mt-1" />
            <div>
              <h2 className="font-bold text-brand-navy">Phone &amp; WhatsApp</h2>
              <p className="text-sm text-brand-muted mt-1">{phone}</p>
              {settings?.whatsapp_number && (
                <p className="text-xs text-brand-muted mt-0.5">WhatsApp: {settings.whatsapp_number}</p>
              )}
            </div>
          </div>

          <div className="flex items-start gap-3">
            <Mail className="w-5 h-5 text-brand-primary shrink-0 mt-1" />
            <div>
              <h2 className="font-bold text-brand-navy">Business Email</h2>
              <a href={`mailto:${email}`} className="text-sm text-brand-primary hover:underline mt-1 inline-block">
                {email}
              </a>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <Clock className="w-5 h-5 text-brand-primary shrink-0 mt-1" />
            <div>
              <h2 className="font-bold text-brand-navy">Store Hours</h2>
              <p className="text-sm text-brand-muted mt-1">
                {hours?.open && hours?.close
                  ? `${hours.open} – ${hours.close}${hours.status && !String(hours.status).includes("TO BE") ? ` (${hours.status})` : ""}`
                  : "Configurable in Admin Settings"}
              </p>
            </div>
          </div>

          {settings?.gstin && (
            <div className="pt-2 border-t text-xs text-brand-muted">
              <strong>GSTIN:</strong> {settings.gstin}
            </div>
          )}
        </Card>

        <Card className="p-6 space-y-4">
          <h2 className="font-bold text-lg text-brand-navy">Quick Services</h2>
          <p className="text-sm text-brand-muted">
            Order online for local home delivery or zero-fee physical store pickup at Yaranadahalli.
          </p>
          <div className="space-y-3 pt-2">
            <Link href="/products" className="block">
              <Button variant="outline" className="w-full justify-start gap-2">
                <Store className="w-4 h-4 text-brand-primary" /> Browse Retail Store Catalogue
              </Button>
            </Link>
            <Link href="/printing" className="block">
              <Button variant="outline" className="w-full justify-start gap-2">
                <Printer className="w-4 h-4 text-brand-primary" /> Online Xerox &amp; Document Printing
              </Button>
            </Link>
            <Link href="/wholesale" className="block">
              <Button variant="outline" className="w-full justify-start gap-2">
                <Building2 className="w-4 h-4 text-brand-primary" /> Wholesale &amp; Bulk Quotations
              </Button>
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
