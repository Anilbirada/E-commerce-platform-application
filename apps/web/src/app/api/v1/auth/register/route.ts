import { NextRequest, NextResponse } from "next/server";
import {
  buildCookieOptions,
  createSignedSessionToken,
  encodeRegistryCookie,
  hashPassword,
  loadRegisteredCustomers,
  normalizeEmail,
  normalizeMobile,
  REGISTRY_COOKIE,
  rememberCustomerInMemory,
  SESSION_COOKIE,
  StoredCustomer,
} from "@/lib/authRegistry";

export async function POST(req: NextRequest) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ detail: "Invalid JSON request body." }, { status: 400 });
  }

  const fullName = String(body.full_name || "").trim();
  const email = normalizeEmail(body.email);
  const mobile = normalizeMobile(body.mobile);
  const password = String(body.password || "");
  const customerType = body.customer_type === "business" ? "business" : "individual";
  const gstin = body.gstin ? String(body.gstin).trim().toUpperCase() : null;

  if (fullName.length < 2) {
    return NextResponse.json({ detail: "Full name must be at least 2 characters." }, { status: 400 });
  }
  if (!email && !mobile) {
    return NextResponse.json(
      { detail: "Please provide a valid email address or 10-digit mobile number." },
      { status: 400 }
    );
  }
  if (password.length < 8) {
    return NextResponse.json(
      { detail: "Password must be at least 8 characters long." },
      { status: 400 }
    );
  }

  const existing = await loadRegisteredCustomers();
  const adminEmail = normalizeEmail(process.env.VERCEL_ADMIN_EMAIL);
  const defaultCustEmail = normalizeEmail(process.env.VERCEL_CUSTOMER_EMAIL);

  const duplicate =
    (email && (email === adminEmail || email === defaultCustEmail)) ||
    existing.some((u) => (email && u.email === email) || (mobile && u.mobile === mobile));

  if (duplicate) {
    return NextResponse.json(
      { detail: "An account with this email or mobile number already exists. Please sign in." },
      { status: 409 }
    );
  }

  const newUser: StoredCustomer = {
    id: Date.now(),
    full_name: fullName,
    email,
    mobile,
    password_hash: hashPassword(password),
    customer_type: customerType,
    gstin,
    created_at: new Date().toISOString(),
  };

  rememberCustomerInMemory(newUser);
  const updatedList = [...existing.slice(-15), newUser];

  const accessToken = createSignedSessionToken({
    sub: newUser.id,
    email: newUser.email,
    mobile: newUser.mobile,
    full_name: newUser.full_name,
    is_staff: false,
    roles: [],
  });

  const res = NextResponse.json(
    {
      access_token: accessToken,
      refresh_token: `refresh-${newUser.id}`,
      token_type: "bearer",
      user: {
        id: newUser.id,
        full_name: newUser.full_name,
        email: newUser.email,
        mobile: newUser.mobile,
        is_staff: false,
        roles: [],
        permissions: [],
      },
    },
    { status: 201 }
  );

  // Persist hashed account in signed HttpOnly cookie so logout + re-login always works
  res.cookies.set(REGISTRY_COOKIE, encodeRegistryCookie(updatedList), buildCookieOptions(60 * 60 * 24 * 30));
  res.cookies.set(SESSION_COOKIE, accessToken, buildCookieOptions(60 * 60 * 24 * 7));
  return res;
}
