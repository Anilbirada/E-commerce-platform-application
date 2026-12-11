export const defaultThemeTokens = {
  colors: {
    primary: "#2463EB",
    primaryHover: "#1D4ED8",
    deepNavy: "#102A56",
    background: "#F7F9FC",
    surface: "#FFFFFF",
    text: "#172033",
    secondaryText: "#64748B",
    border: "#E2E8F0",
    accent: "#F59E0B",
    success: "#16A34A",
    error: "#DC2626",
  },
  typography: {
    fontFamilySans: "'Plus Jakarta Sans', 'Inter', system-ui, -apple-system, sans-serif",
    headingSizes: {
      h1: "2.25rem",
      h2: "1.75rem",
      h3: "1.375rem",
      h4: "1.125rem",
    },
    bodySizes: {
      base: "1rem",
      sm: "0.875rem",
      xs: "0.75rem",
    },
  },
  radius: {
    sm: "0.375rem",
    md: "0.625rem",
    lg: "0.875rem",
    xl: "1.25rem",
    full: "9999px",
  },
  shadows: {
    sm: "0 1px 2px rgba(16, 42, 86, 0.05)",
    md: "0 4px 14px rgba(16, 42, 86, 0.08)",
    lg: "0 10px 30px rgba(16, 42, 86, 0.12)",
  },
} as const;

export type ThemeTokens = typeof defaultThemeTokens;
