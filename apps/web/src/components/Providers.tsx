"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import React, { useState } from "react";
import { ToastProvider } from "@/components/ui/ToastProvider";

const AiAssistantWidget = dynamic(
  () => import("@/components/AiAssistantWidget").then((m) => m.AiAssistantWidget),
  { ssr: false }
);

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15_000,
            gcTime: 10 * 60_000,
            refetchOnWindowFocus: false,
            refetchOnMount: true,
            retry: 1,
          },
        },
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        {children}
        <AiAssistantWidget />
      </ToastProvider>
    </QueryClientProvider>
  );
}
