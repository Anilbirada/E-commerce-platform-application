"use client";

import { useReportWebVitals } from "next/web-vitals";

declare global {
  interface Window {
    __ADHYA_WEB_VITALS__?: Record<string, { value: number; rating: string; ts: number }>;
  }
}

export function WebVitalsMonitor() {
  useReportWebVitals((metric) => {
    if (typeof window === "undefined") return;
    window.__ADHYA_WEB_VITALS__ = window.__ADHYA_WEB_VITALS__ || {};
    window.__ADHYA_WEB_VITALS__[metric.name] = {
      value: Math.round(metric.name === "CLS" ? metric.value * 1000 : metric.value) / (metric.name === "CLS" ? 1000 : 1),
      rating: metric.rating,
      ts: Date.now(),
    };
  });
  return null;
}
