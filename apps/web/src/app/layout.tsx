import type { Metadata, Viewport } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/Providers";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-jakarta",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL || "https://adhya-fancy-and-general-store.vercel.app"
  ),
  title: {
    default: "ADHYA FANCY GENERAL STORE — Retail, Wholesale & Online Printing",
    template: "%s | ADHYA FANCY GENERAL STORE",
  },
  description:
    "ADHYA FANCY GENERAL STORE (Yaranadahalli, Karnataka – 560105). Shop across 16 retail & wholesale categories, order online Xerox & document printing, and design customized gifts.",
  icons: {
    icon: "/images/adhya-logo.png",
    apple: "/images/adhya-logo.png",
  },
  openGraph: {
    title: "ADHYA FANCY GENERAL STORE",
    description:
      "Online Retail, Wholesale, Xerox & Document Printing, and Customized Gifts — Yaranadahalli, Karnataka – 560105.",
    url: "https://adhya-fancy-and-general-store.vercel.app",
    siteName: "ADHYA FANCY GENERAL STORE",
    locale: "en_IN",
    type: "website",
    images: [{ url: "/images/adhya-logo.png", width: 342, height: 228, alt: "ADHYA FANCY GENERAL STORE" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "ADHYA FANCY GENERAL STORE",
    description:
      "Shop 16 retail categories, wholesale bulk orders, online Xerox & printing, and personalized gifts.",
    images: ["/images/adhya-logo.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${plusJakarta.variable}`}>
      <head>
        <link rel="preconnect" href="https://e-commerce-platform-application-uzj0.onrender.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://e-commerce-platform-application-uzj0.onrender.com" />
      </head>
      <body className="font-sans antialiased min-h-screen flex flex-col">
        <Providers>
          <Navbar />
          <main className="flex-1">{children}</main>
          <Footer />
        </Providers>
      </body>
    </html>
  );
}
