export interface ApiClientConfig {
  baseUrl: string;
  getToken?: () => string | null;
  getGuestToken?: () => string | null;
}

export class ApiClient {
  constructor(private config: ApiClientConfig) {}

  async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers || {});
    if (!headers.has("Content-Type") && !(init.body instanceof FormData)) {
      headers.set("Content-Type", "application/json");
    }
    const token = this.config.getToken?.();
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
    const guestToken = this.config.getGuestToken?.();
    if (guestToken) {
      headers.set("X-Guest-Token", guestToken);
    }

    const res = await fetch(`${this.config.baseUrl}${path}`, {
      ...init,
      headers,
    });
    if (!res.ok) {
      let detail = `Request failed (${res.status})`;
      try {
        const err = await res.json();
        detail = err.detail || err.message || detail;
      } catch {
        // ignore JSON parse error
      }
      throw new Error(detail);
    }
    return res.json() as Promise<T>;
  }
}
