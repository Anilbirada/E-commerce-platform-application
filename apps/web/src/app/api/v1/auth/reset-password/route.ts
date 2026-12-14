import { NextRequest, NextResponse } from "next/server";
import {
  buildCookieOptions,
  encodeRegistryCookie,
  findCustomerByIdentifier,
  hashPassword,
  loadRegisteredCustomers,
  REGISTRY_COOKIE,
  rememberCustomerInMemory,
} from "@/lib/authRegistry";

export async function POST(req: NextRequest) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ detail: "Invalid JSON request body." }, { status: 400 });
  }

  const identifier = String(body.identifier || "").trim();
  const newPassword = String(body.new_password || "");

  if (!identifier || newPassword.length < 8) {
    return NextResponse.json(
      { detail: "Please enter your email/mobile and a new password (min 8 characters)." },
      { status: 400 }
    );
  }

  const customers = await loadRegisteredCustomers();
  const matched = findCustomerByIdentifier(customers, identifier);
  if (!matched) {
    return NextResponse.json(
      { detail: "No registered customer account found with that email or mobile number." },
      { status: 404 }
    );
  }

  const updatedUser = { ...matched, password_hash: hashPassword(newPassword) };
  rememberCustomerInMemory(updatedUser);
  const updatedList = customers.map((u) => (u.id === matched.id ? updatedUser : u));

  const res = NextResponse.json({
    message: "Password updated successfully. You can now sign in with your new password.",
  });
  res.cookies.set(REGISTRY_COOKIE, encodeRegistryCookie(updatedList), buildCookieOptions(60 * 60 * 24 * 30));
  return res;
}
