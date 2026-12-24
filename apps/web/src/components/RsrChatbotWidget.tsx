"use client";

import Script from "next/script";

/**
 * RSR Universal AI Chatbot Platform — Adhya AI Shopping Assistant Widget Integration.
 * Connects securely to the centralized RSR AI backend using short-lived JWT widget tokens.
 * Zero private AI provider keys are exposed in frontend code.
 */
export function RsrChatbotWidget() {
  const rawBase = process.env.NEXT_PUBLIC_RSR_CHATBOT_URL?.trim();
  if (!rawBase) {
    return null;
  }
  const apiBase = rawBase.replace(/\/$/, "");
  const botId =
    process.env.NEXT_PUBLIC_RSR_ADHYA_BOT_ID || "bot_adhya_shopping";

  return (
    <Script
      id="rsr-adhya-chatbot-widget"
      src={`${apiBase}/widget.js`}
      data-bot-id={botId}
      data-api-base={apiBase}
      strategy="lazyOnload"
    />
  );
}
