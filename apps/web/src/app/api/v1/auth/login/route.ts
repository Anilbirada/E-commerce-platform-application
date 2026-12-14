import { NextRequest, NextResponse } from "next/server";
import {
  buildCookieOptions,
  createSignedSessionToken,
  findCustomerByIdentifier,
  loadRegisteredCustomers,
  normalizeEmail,
  SESSION_COOKIE,
  verifyPassword,
} from "@/lib/authRegistry";

export async function POST(req: NextRequest) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ detail: "Invalid JSON request body." }, { status: 400 });
  }

  const rawIdent = String(body.identifier || "").trim();
  const identEmail = normalizeEmail(rawIdent);
  const password = String(body.password || "");

  if (!rawIdent || !password) {
    return NextResponse.json(
      { detail: "Please enter your email/mobile number and password." },
      { status: 400 }
    );
  }

  // 1. Check configured Vercel Admin account
  const adminEmail = normalizeEmail(process.env.VERCEL_ADMIN_EMAIL);
  const adminPass = (process.env.VERCEL_ADMIN_PASSWORD || "").trim();
  if (adminEmail && adminPass && identEmail === adminEmail) {
    if (password !== adminPass) {
      return NextResponse.json({ detail: "Invalid email or password." }, { status: 401 });
    }
    const res = NextResponse.json({
      access_token: "vercel-admin-session",
      refresh_token: "vercel-admin-refresh",
      token_type: "bearer",
      user: {
        id: 1,
        full_name: "RSR Store Admin",
        email: adminEmail,
        mobile: "9000000000",
        is_staff: true,
        roles: ["super_admin"],
        permissions: ["*"],
      },
    });
    res.cookies.set(SESSION_COOKIE, "vercel-admin-session", buildCookieOptions(60 * 60 * 24 * 7));
    return res;
  }

  // 2. Check configured Vercel Customer account
  const custEmail = normalizeEmail(process.env.VERCEL_CUSTOMER_EMAIL);
  const custPass = (process.env.VERCEL_CUSTOMER_PASSWORD || "").trim();
  if (custEmail && custPass && identEmail === custEmail) {
    if (password !== custPass) {
      return NextResponse.json({ detail: "Invalid email or password." }, { status: 401 });
    }
    const res = NextResponse.json({
      access_token: "vercel-customer-session",
      refresh_token: "vercel-customer-refresh",
      token_type: "bearer",
      user: {
        id: 2,
        full_name: "Store Customer",
        email: custEmail,
        mobile: "9000000001",
        is_staff: false,
        roles: [],
        permissions: [],
      },
    });
    res.cookies.set(SESSION_COOKIE, "vercel-customer-session", buildCookieOptions(60 * 60 * 24 * 7));
    return res;
  }

  // 3. Check registered customers (signed HttpOnly registry + memory cache)
  const customers = await loadRegisteredCustomers();
  const matched = findCustomerByIdentifier(customers, rawIdent);
  if (!matched) {
    return NextResponse.json(
      { detail: "Account not found. Please verify your email/mobile or create a new account." },
      { status: 401 }
    );
  }

  if (!verifyPassword(password, matched.password_hash)) {
    return NextResponse.json({ detail: "Invalid email or password." }, { status: 401 });
  }

  const accessToken = createSignedSessionToken({
    sub: matched.id,
    email: matched.email,
    mobile: matched.mobile,
    full_name: matched.full_name,
    is_staff: false,
    roles: [],
  });

  const res = NextResponse.json({
    access_token: accessToken,
    refresh_token: `refresh-${matched.id}`,
    token_type: "bearer",
    user: {
      id: matched.id,
      full_name: matched.full_name,
      email: matched.email,
      mobile: matched.mobile,
      is_staff: false,
      roles: [],
      permissions: [],
    },
  });
  res.cookies.set(SESSION_COOKIE, accessToken, buildCookieOptions(60 * 60 * 24 * 7));
  return res;
}
