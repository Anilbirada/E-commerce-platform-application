import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://adhya-fancy-and-general-store.vercel.app";
  const routes = ["", "/products", "/printing", "/customization", "/wholesale", "/contact", "/wishlist", "/cart", "/auth"];
  return routes.map((route) => ({
    url: `${siteUrl}${route}`,
    lastModified: new Date(),
    changeFrequency: "daily",
    priority: route === "" ? 1 : 0.8,
  }));
}
