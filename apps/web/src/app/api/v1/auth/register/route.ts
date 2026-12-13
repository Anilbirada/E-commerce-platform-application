import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  const body = await req.json();
  const fullName = String(body.full_name || "Customer").trim();
  const email = body.email ? String(body.email).trim().toLowerCase() : null;
  const mobile = body.mobile ? String(body.mobile).trim() : null;

  if (!email && !mobile) {
    return NextResponse.json({ detail: "Either email or mobile number is required." }, { status: 400 });
  }

  return NextResponse.json(
    {
      access_token: "vercel-customer-session",
      refresh_token: "vercel-customer-refresh",
      token_type: "bearer",
      user: {
        id: Date.now(),
        full_name: fullName,
        email,
        mobile,
        is_staff: false,
        roles: [],
        permissions: [],
      },
    },
    { status: 201 }
  );
}
