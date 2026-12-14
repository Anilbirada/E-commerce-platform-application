"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Lock, Mail, Phone, User as UserIcon, CheckCircle2, AlertCircle } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { Button, Card } from "@/components/ui/DesignSystem";

interface PasswordInputProps {
  id: string;
  label: string;
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  autoComplete?: string;
  required?: boolean;
  minLength?: number;
}

function PasswordInput({
  id,
  label,
  value,
  onChange,
  placeholder = "Minimum 8 characters",
  autoComplete = "current-password",
  required = true,
  minLength = 8,
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div>
      <label htmlFor={id} className="block text-xs font-semibold text-brand-navy mb-1">
        {label}
      </label>
      <div className="relative">
        <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          id={id}
          name={id}
          required={required}
          type={visible ? "text" : "password"}
          minLength={minLength}
          autoComplete={autoComplete}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full pl-10 pr-11 py-2.5 rounded-xl border border-slate-200 focus:border-brand-primary focus:ring-2 focus:ring-blue-100 outline-none text-sm transition-all"
          placeholder={placeholder}
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          aria-pressed={visible}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-500 hover:text-brand-primary hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-primary/40 transition-colors"
        >
          {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
}

export default function AuthPage() {
  const router = useRouter();
  const { setSession, guestToken } = useAuthStore();
  const [mode, setMode] = useState<"login" | "register" | "otp" | "reset">("login");
  const [fullName, setFullName] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [mobile, setMobile] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSentMsg, setOtpSentMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const afterAuth = async (res: any) => {
    setSession(res.access_token, res.refresh_token, res.user);
    if (guestToken) {
      try {
        await apiFetch("/cart/merge", { method: "POST" });
      } catch {
        // ignore guest cart merge error when cart is empty
      }
    }
    router.push(res.user?.is_staff ? "/admin" : "/account");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError("");
    setSuccessMsg("");

    const trimmedIdent = identifier.trim();
    if (!trimmedIdent) {
      setError("Please enter your email address or mobile number.");
      return;
    }

    if ((mode === "register" || mode === "reset") && password !== confirmPassword) {
      setError("Passwords do not match. Please re-enter carefully.");
      return;
    }

    setLoading(true);
    try {
      if (mode === "login") {
        const res = await apiFetch("/auth/login", {
          method: "POST",
          body: JSON.stringify({ identifier: trimmedIdent, password }),
        });
        await afterAuth(res);
      } else if (mode === "register") {
        const res = await apiFetch("/auth/register", {
          method: "POST",
          body: JSON.stringify({
            full_name: fullName.trim(),
            email: trimmedIdent.includes("@") ? trimmedIdent.toLowerCase() : undefined,
            mobile: mobile.trim() || (!trimmedIdent.includes("@") ? trimmedIdent : undefined),
            password,
          }),
        });
        await afterAuth(res);
      } else if (mode === "otp") {
        const res = await apiFetch("/auth/otp/verify", {
          method: "POST",
          body: JSON.stringify({ target: trimmedIdent, otp: otp.trim(), purpose: "login" }),
        });
        if (res.access_token) await afterAuth(res);
      } else if (mode === "reset") {
        const res = await apiFetch("/auth/reset-password", {
          method: "POST",
          body: JSON.stringify({ identifier: trimmedIdent, new_password: password }),
        });
        setSuccessMsg(res.message || "Password updated. You can now sign in.");
        setPassword("");
        setConfirmPassword("");
        setMode("login");
      }
    } catch (err: any) {
      setError(err.message || "Authentication failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const requestOtp = async () => {
    setError("");
    setOtpSentMsg("");
    if (!identifier.trim()) {
      setError("Enter your mobile number or email first.");
      return;
    }
    try {
      const res = await apiFetch("/auth/otp/request", {
        method: "POST",
        body: JSON.stringify({ target: identifier.trim(), purpose: "login" }),
      });
      setOtpSentMsg(
        res.test_mode_otp
          ? `OTP sent (Test Mode OTP: ${res.test_mode_otp})`
          : "OTP dispatched to your mobile/email."
      );
    } catch (err: any) {
      setError(err.message || "Unable to send OTP right now.");
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-12">
      <Card className="p-6 sm:p-8 space-y-6 shadow-elevated border border-slate-200/80">
        <div className="text-center">
          <h1 className="text-2xl font-extrabold text-brand-navy">
            {mode === "login"
              ? "Sign In"
              : mode === "register"
              ? "Create Account"
              : mode === "otp"
              ? "OTP Sign In"
              : "Reset Password"}
          </h1>
          <p className="text-xs text-brand-muted mt-1">
            Access your orders, saved addresses, printing jobs &amp; wishlist
          </p>
        </div>

        <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-xl text-xs font-semibold">
          {(["login", "register", "otp"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setMode(m);
                setError("");
                setSuccessMsg("");
              }}
              className={`py-2 rounded-lg capitalize transition-all ${
                mode === m ? "bg-white text-brand-navy shadow-sm" : "text-brand-muted hover:text-brand-navy"
              }`}
            >
              {m === "otp" ? "Mobile OTP" : m}
            </button>
          ))}
        </div>

        {error && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-brand-error font-medium flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
        {successMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 font-medium flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}
        {otpSentMsg && (
          <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-brand-primary font-medium">
            {otpSentMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "register" && (
            <div>
              <label htmlFor="full-name" className="block text-xs font-semibold text-brand-navy mb-1">
                Full Name
              </label>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="full-name"
                  required
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-brand-primary focus:ring-2 focus:ring-blue-100 outline-none text-sm"
                  placeholder="Enter your full name"
                />
              </div>
            </div>
          )}

          <div>
            <label htmlFor="auth-identifier" className="block text-xs font-semibold text-brand-navy mb-1">
              Email or Mobile Number
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="auth-identifier"
                required
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-brand-primary focus:ring-2 focus:ring-blue-100 outline-none text-sm"
                placeholder="name@example.com or 9876543210"
              />
            </div>
          </div>

          {mode === "register" && (
            <div>
              <label htmlFor="auth-mobile" className="block text-xs font-semibold text-brand-navy mb-1">
                Mobile Number (Optional)
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-mobile"
                  autoComplete="tel"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-brand-primary focus:ring-2 focus:ring-blue-100 outline-none text-sm"
                  placeholder="10-digit mobile number"
                />
              </div>
            </div>
          )}

          {mode !== "otp" ? (
            <>
              <PasswordInput
                id={mode === "register" || mode === "reset" ? "new-password" : "current-password"}
                label={mode === "reset" ? "New Password" : "Password"}
                value={password}
                onChange={setPassword}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
              />

              {(mode === "register" || mode === "reset") && (
                <PasswordInput
                  id="confirm-password"
                  label="Confirm Password"
                  value={confirmPassword}
                  onChange={setConfirmPassword}
                  placeholder="Re-enter your password"
                  autoComplete="new-password"
                />
              )}

              {mode === "login" && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setMode("reset");
                      setError("");
                      setSuccessMsg("");
                    }}
                    className="text-xs font-semibold text-brand-primary hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
              )}
            </>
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
            {loading
              ? "Please wait..."
              : mode === "login"
              ? "Sign In"
              : mode === "register"
              ? "Create Account"
              : mode === "reset"
              ? "Update Password"
              : "Verify & Sign In"}
          </Button>
        </form>
      </Card>
    </div>
  );
}
