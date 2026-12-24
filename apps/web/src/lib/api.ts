import { useAuthStore } from "@/store/authStore";

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || "/api/v1";

export async function parseSafeJson<T = any>(res: Response): Promise<T> {
  const contentType = res.headers.get("content-type") || "";
  if (res.status === 204) {
    return {} as T;
  }

  if (!contentType.toLowerCase().includes("application/json")) {
    const text = await res.text().catch(() => "");
    if (!res.ok) {
      throw new Error(
        `Service error (${res.status}): The server returned an unexpected response. Please try again.`
      );
    }
    throw new Error(
      text.trim().startsWith("<")
        ? "API endpoint returned an HTML page instead of JSON. Please refresh or try again."
        : "Server returned an unexpected non-JSON response."
    );
  }

  let data: any;
  try {
    data = await res.json();
  } catch {
    throw new Error("Unable to parse server response. Please try again.");
  }

  if (!res.ok) {
    const msg =
      data?.detail ||
      data?.message ||
      data?.error ||
      `Request failed (${res.status})`;
    throw new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
  }

  return data as T;
}

export async function apiFetch<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const { accessToken, guestToken } = useAuthStore.getState();
  const headers = new Headers(options.headers || {});
  if (!headers.has("Content-Type") && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  if (accessToken) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }
  if (guestToken) {
    headers.set("X-Guest-Token", guestToken);
  }

  const method = (options.method || "GET").toUpperCase();
  const maxAttempts = method === "GET" ? 2 : 1;
  const timeoutMs = method === "GET" ? 25_000 : 30_000;

  let lastErr: unknown = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${API_BASE}${path}`, {
        ...options,
        headers,
        signal: options.signal || controller.signal,
      });
      clearTimeout(timer);
      if (attempt < maxAttempts && (res.status === 502 || res.status === 503 || res.status === 504)) {
        await new Promise((r) => setTimeout(r, 800));
        continue;
      }
      return parseSafeJson<T>(res);
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 800));
        continue;
      }
    }
  }

  if (lastErr instanceof DOMException && lastErr.name === "AbortError") {
    throw new Error("Server is waking up and took too long to respond. Please tap Try Again.");
  }
  throw new Error("Network error: Unable to reach the server. Please check your connection.");
}
