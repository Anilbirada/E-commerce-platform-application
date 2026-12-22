import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  compress: true,
  poweredByHeader: false,
  images: {
    unoptimized: true,
    formats: ["image/avif", "image/webp"],
  },
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "rsr-ecommerce-web.vercel.app" }],
        destination: "https://adhya-fancy-and-general-store.vercel.app/:path*",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
