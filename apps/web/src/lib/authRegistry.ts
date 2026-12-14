import crypto from "crypto";
import { cookies } from "next/headers";

export const REGISTRY_COOKIE = "rsr_acct_registry";
export const SESSION_COOKIE = "rsr_auth_session";

export interface StoredCustomer {
  id: number;
  full_name: string;
  email: string | null;
  mobile: string | null;
  password_hash: string; // scrypt$salt$derivedKeyHex
  customer_type: "individual" | "business";
  gstin: string | null;
  created_at: string;
}

// Ephemeral in-memory mirror for same-instance fast lookup
const memoryUsers = new Map<string, StoredCustomer>();

function getSigningSecret(): string {
  return (
    process.env.VERCEL_AUTH_SECRET ||
    process.env.JWT_SECRET_KEY ||
    process.env.VERCEL_ADMIN_PASSWORD ||
    "rsr-enterprise-default-hmac-key-2026"
  );
}

export function normalizeEmail(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = String(raw).trim().toLowerCase();
  if (!cleaned || !cleaned.includes("@")) return null;
  return cleaned;
}

export function normalizeMobile(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = String(raw).replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith("0")) {
    return digits.slice(1);
  }
  if (digits.length >= 10 && digits.length <= 15) {
    return digits;
  }
  return null;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function signPayload(dataB64: string): string {
  return crypto
    .createHmac("sha256", getSigningSecret())
    .update(dataB64)
    .digest("base64url");
}

export function encodeRegistryCookie(users: StoredCustomer[]): string {
  const dataB64 = Buffer.from(JSON.stringify(users), "utf8").toString("base64url");
  const sig = signPayload(dataB64);
  return `${dataB64}.${sig}`;
}

export function decodeRegistryCookie(raw?: string | null): StoredCustomer[] {
  if (!raw || !raw.includes(".")) return [];
  const [dataB64, sig] = raw.split(".");
  if (!dataB64 || !sig) return [];
  const expectedSig = signPayload(dataB64);
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return [];
  }
  try {
    const parsed = JSON.parse(Buffer.from(dataB64, "base64url").toString("utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function loadRegisteredCustomers(): Promise<StoredCustomer[]> {
  const store = await cookies();
  const fromCookie = decodeRegistryCookie(store.get(REGISTRY_COOKIE)?.value);
  const merged = new Map<string, StoredCustomer>();

  for (const u of memoryUsers.values()) {
    const key = u.email || u.mobile || String(u.id);
    merged.set(key, u);
  }
  for (const u of fromCookie) {
    const key = u.email || u.mobile || String(u.id);
    merged.set(key, u);
    memoryUsers.set(key, u);
  }
  return Array.from(merged.values());
}

export function rememberCustomerInMemory(user: StoredCustomer) {
  const key = user.email || user.mobile || String(user.id);
  memoryUsers.set(key, user);
}

export function findCustomerByIdentifier(
  users: StoredCustomer[],
  identifier: string
): StoredCustomer | undefined {
  const email = normalizeEmail(identifier);
  const mobile = normalizeMobile(identifier);
  return users.find(
    (u) => (email && u.email === email) || (mobile && u.mobile === mobile)
  );
}

export function createSignedSessionToken(payload: {
  sub: number;
  email: string | null;
  mobile: string | null;
  full_name: string;
  is_staff: boolean;
  roles: string[];
}): string {
  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7; // 7 days
  const body = Buffer.from(JSON.stringify({ ...payload, exp }), "utf8").toString("base64url");
  const sig = signPayload(body);
  return `rsr.${body}.${sig}`;
}

export function verifySignedSessionToken(token: string): any | null {
  if (!token.startsWith("rsr.")) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [, body, sig] = parts;
  const expected = signPayload(body);
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const data = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (data.exp && data.exp < Math.floor(Date.now() / 1000)) return null;
    return data;
  } catch {
    return null;
  }
}

export function buildCookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: maxAgeSeconds,
  };
}
