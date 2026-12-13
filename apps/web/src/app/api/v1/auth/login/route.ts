import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  const body = await req.json();
  const ident = String(body.identifier || "").trim().toLowerCase();
  const password = String(body.password || "");

  const adminEmail = (process.env.VERCEL_ADMIN_EMAIL || "").trim().toLowerCase();
  const adminPass = (process.env.VERCEL_ADMIN_PASSWORD || "").trim();
  const custEmail = (process.env.VERCEL_CUSTOMER_EMAIL || "").trim().toLowerCase();
  const custPass = (process.env.VERCEL_CUSTOMER_PASSWORD || "").trim();

  if (adminEmail && adminPass && ident === adminEmail && password === adminPass) {
    return NextResponse.json({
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
  }

  if (custEmail && custPass && ident === custEmail && password === custPass) {
    return NextResponse.json({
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
  }

  return NextResponse.json({ detail: "Invalid credentials." }, { status: 401 });
}
