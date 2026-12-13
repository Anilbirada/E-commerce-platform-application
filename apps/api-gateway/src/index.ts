import "dotenv/config";
import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { createProxyMiddleware } from "http-proxy-middleware";

const PORT = Number(process.env.GATEWAY_PORT || 4000);
const BACKEND_URL = process.env.BACKEND_URL || "http://localhost:8000";
const CORS_ORIGINS = (process.env.CORS_ORIGINS || "http://localhost:3000,http://localhost:8081")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

export function createGatewayApp() {
  const app = express();

  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
  app.use(cors({ origin: CORS_ORIGINS, credentials: true }));

  const limiter = rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use(limiter);

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "api-gateway", backend: BACKEND_URL });
  });

  // Aggregated storefront bootstrap endpoint (settings + categories + featured products)
  app.get("/api/v1/bff/storefront", async (_req, res) => {
    try {
      const responses = await Promise.all([
        fetch(`${BACKEND_URL}/api/v1/settings`),
        fetch(`${BACKEND_URL}/api/v1/categories`),
        fetch(`${BACKEND_URL}/api/v1/products?featured=true&page_size=8`),
        fetch(`${BACKEND_URL}/api/v1/products?deals=true&page_size=8`),
      ]);

      const failedResponses = responses.filter((response) => !response.ok);
      if (failedResponses.length > 0) {
        throw new Error(`Backend returned status ${failedResponses.map((response) => response.status).join(", ")}`);
      }

      const [settingsRes, categoriesRes, featuredRes, dealsRes] = responses;
      const [settings, categories, featured, deals] = await Promise.all([
        settingsRes.json(),
        categoriesRes.json(),
        featuredRes.json(),
        dealsRes.json(),
      ]);
      res.json({ settings, categories: categories.categories || [], featured: featured.items || [], deals: deals.items || [] });
    } catch (err) {
      console.error("Failed to aggregate storefront data:", err);
      res.status(502).json({ detail: "Failed to aggregate storefront data from core backend." });
    }
  });

  // Proxy /media/* to FastAPI static public media
  app.use(
    "/media",
    createProxyMiddleware({
      target: BACKEND_URL,
      changeOrigin: true,
      pathRewrite: (_path, req) => `/media${(req as express.Request).url}`,
    })
  );

  // Proxy all /api/v1/* requests to FastAPI core commerce engine
  app.use(
    "/api/v1",
    createProxyMiddleware({
      target: BACKEND_URL,
      changeOrigin: true,
      pathRewrite: (_path, req) => `/api/v1${(req as express.Request).url}`,
    })
  );

  return app;
}

if (require.main === module) {
  const app = createGatewayApp();
  app.listen(PORT, () => {
    console.log(`Express API Gateway listening on http://localhost:${PORT} -> ${BACKEND_URL}`);
  });
}
