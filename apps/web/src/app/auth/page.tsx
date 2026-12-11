"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { Button, Card } from "@/components/ui/DesignSystem";

export default function AuthPage() {
  const router = useRouter();
  const { setSession, guestToken } = useAuthStore();
  const [mode, setMode] = useState<"login" | "register" | "otp">("login");
  const [fullName, setFullName] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [mobile, setMobile] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSentMsg, setOtpSentMsg] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const afterAuth = async (res: any) => {
    setSession(res.access_token, res.refresh_token, res.user);
    if (guestToken) {
      try {
        await apiFetch("/cart/merge", { method: "POST" });
      } catch {
        // ignore merge error
      }
    }
    router.push(res.user?.is_staff ? "/admin" : "/account");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      if (mode === "login") {
        const res = await apiFetch("/auth/login", {
          method: "POST",
          body: JSON.stringify({ identifier, password }),
        });
        await afterAuth(res);
      } else if (mode === "register") {
        const res = await apiFetch("/auth/register", {
          method: "POST",
          body: JSON.stringify({
            full_name: fullName,
            email: identifier.includes("@") ? identifier : undefined,
            mobile: mobile || (!identifier.includes("@") ? identifier : undefined),
            password,
          }),
        });
        await afterAuth(res);
      } else if (mode === "otp") {
        const res = await apiFetch("/auth/otp/verify", {
          method: "POST",
          body: JSON.stringify({ target: identifier, otp, purpose: "login" }),
        });
        if (res.access_token) await afterAuth(res);
      }
    } catch (err: any) {
      setError(err.message || "Authentication failed.");
    } finally {
      setLoading(false);
    }
  };

  const requestOtp = async () => {
    setError("");
    try {
      const res = await apiFetch("/auth/otp/request", {
        method: "POST",
        body: JSON.stringify({ target: identifier, purpose: "login" }),
      });
      setOtpSentMsg(
        res.test_mode_otp
          ? `OTP sent (Test Mode OTP: ${res.test_mode_otp})`
          : "OTP dispatched to your mobile/email."
      );
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-12">
      <Card className="p-6 sm:p-8 space-y-6">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-brand-navy">
            {mode === "login" ? "Sign In" : mode === "register" ? "Create Account" : "OTP Sign In"}
          </h1>
          <p className="text-xs text-brand-muted mt-1">
            Access your orders, saved addresses, printing jobs & wishlist
          </p>
        </div>

        <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-xl text-xs font-semibold">
          {(["login", "register", "otp"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => { setMode(m); setError(""); }}
              className={`py-2 rounded-lg capitalize ${mode === m ? "bg-white text-brand-navy shadow-sm" : "text-brand-muted"}`}
            >
              {m === "otp" ? "Mobile OTP" : m}
            </button>
          ))}
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-100 text-xs text-brand-error font-medium">
            {error}
          </div>
        )}
        {otpSentMsg && (
          <div className="p-3 rounded-xl bg-blue-50 border border-blue-100 text-xs text-brand-primary font-medium">
            {otpSentMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "register" && (
            <div>
              <label className="block text-xs font-semibold text-brand-navy mb-1">Full Name</label>
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                placeholder="Enter your full name"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-brand-navy mb-1">
              Email or Mobile Number
            </label>
            <input
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
              placeholder="name@example.com or 9876543210"
            />
          </div>

          {mode === "register" && (
            <div>
              <label className="block text-xs font-semibold text-brand-navy mb-1">Mobile Number (Optional)</label>
              <input
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                placeholder="10-digit mobile number"
              />
            </div>
          )}

          {mode !== "otp" ? (
            <div>
              <label className="block text-xs font-semibold text-brand-navy mb-1">Password</label>
              <input
                required
                type="password"
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                placeholder="Minimum 8 characters"
              />
            </div>
          ) : (
            <div className="space-y-2">
              <Button type="button" variant="outline" size="sm" className="w-full" onClick={requestOtp}>
                Send OTP
              </Button>
              <input
                required
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                placeholder="Enter 6-digit OTP"
              />
            </div>
          )}

          <Button type="submit" size="lg" className="w-full" disabled={loading}>
            {loading ? "Please wait..." : mode === "login" ? "Sign In" : mode === "register" ? "Create Account" : "Verify & Sign In"}
          </Button>
        </form>
      </Card>
    </div>
  );
}
