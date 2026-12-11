import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          primary: "var(--brand-primary, #2463EB)",
          navy: "var(--brand-navy, #102A56)",
          bg: "var(--brand-bg, #F7F9FC)",
          surface: "var(--brand-surface, #FFFFFF)",
          text: "var(--brand-text, #172033)",
          muted: "var(--brand-muted, #64748B)",
          accent: "var(--brand-accent, #F59E0B)",
          success: "var(--brand-success, #16A34A)",
          error: "var(--brand-error, #DC2626)",
        },
      },
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
      },
      boxShadow: {
        card: "0 4px 14px rgba(16, 42, 86, 0.06)",
        elevated: "0 10px 30px rgba(16, 42, 86, 0.10)",
      },
    },
  },
  plugins: [],
};
export default config;
