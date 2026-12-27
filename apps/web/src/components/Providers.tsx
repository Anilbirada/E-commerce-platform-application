"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import React, { useState } from "react";
import { ToastProvider } from "@/components/ui/ToastProvider";

const AiAssistantWidget = dynamic(
  () => import("@/components/AiAssistantWidget").then((m) => m.AiAssistantWidget),
  { ssr: false }
);

const FloatingSupportDock = dynamic(
  () => import("@/components/FloatingSupportDock").then((m) => m.FloatingSupportDock),
  { ssr: false }
);

const WebVitalsMonitor = dynamic(
  () => import("@/components/WebVitalsMonitor").then((m) => m.WebVitalsMonitor),
  { ssr: false }
);

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60_000,
            gcTime: 15 * 60_000,
            refetchOnWindowFocus: false,
            refetchOnMount: false,
            retry: 1,
          },
        },
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        {children}
        <FloatingSupportDock />
        <AiAssistantWidget />
        <WebVitalsMonitor />
      </ToastProvider>
    </QueryClientProvider>
  );
}
