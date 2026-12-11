import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { createGatewayApp } from "./index";

const originalFetch = globalThis.fetch;
let baseUrl: string;
let server: ReturnType<ReturnType<typeof createGatewayApp>["listen"]>;

before(async () => {
  server = createGatewayApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  globalThis.fetch = originalFetch;
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
});

test("health endpoint reports gateway status", async () => {
  const response = await fetch(`${baseUrl}/health`);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    status: "ok",
    service: "api-gateway",
    backend: process.env.BACKEND_URL || "http://localhost:8000",
  });
});

test("storefront endpoint aggregates backend responses", async () => {
  const responses = [
    { status: 200, body: { name: "Store" } },
    { status: 200, body: { categories: [{ id: 1 }] } },
    { status: 200, body: { items: [{ id: 2 }] } },
    { status: 200, body: { items: [{ id: 3 }] } },
  ];
  const requestedUrls: string[] = [];

  globalThis.fetch = async (input, init) => {
    if (String(input).startsWith(baseUrl)) {
      return originalFetch(input, init);
    }

    requestedUrls.push(String(input));
    const result = responses[requestedUrls.length - 1];
    return Response.json(result.body, { status: result.status });
  };

  const response = await fetch(`${baseUrl}/api/v1/bff/storefront`);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    settings: { name: "Store" },
    categories: [{ id: 1 }],
    featured: [{ id: 2 }],
    deals: [{ id: 3 }],
  });
  assert.equal(requestedUrls.length, 4);
});

test("storefront endpoint returns 502 when a backend request fails", async () => {
  globalThis.fetch = async (input, init) => {
    if (String(input).startsWith(baseUrl)) {
      return originalFetch(input, init);
    }
    return Response.json({ detail: "Unavailable" }, { status: 503 });
  };

  const response = await fetch(`${baseUrl}/api/v1/bff/storefront`);

  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), {
    detail: "Failed to aggregate storefront data from core backend.",
  });
});
