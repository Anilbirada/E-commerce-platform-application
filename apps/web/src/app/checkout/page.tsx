"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, CreditCard, Store, Truck } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { Button, Card, LoadingState } from "@/components/ui/DesignSystem";

export default function CheckoutPage() {
  const qc = useQueryClient();
  const { user } = useAuthStore();
  const [fulfilmentType, setFulfilmentType] = useState<"home_delivery" | "store_pickup">("home_delivery");
  const [paymentMethod, setPaymentMethod] = useState("cod");
  const [guestEmail, setGuestEmail] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [address, setAddress] = useState({
    recipient_name: user?.full_name || "",
    phone: user?.mobile || "",
    line1: "",
    city: "",
    state: "",
    pin_code: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [confirmedOrder, setConfirmedOrder] = useState<any>(null);

  const { data: cart, isLoading } = useQuery({
    queryKey: ["cart"],
    queryFn: () => apiFetch("/cart"),
  });

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const idempotency_key = `web-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const res = await apiFetch("/checkout", {
        method: "POST",
        body: JSON.stringify({
          idempotency_key,
          fulfilment_type: fulfilmentType,
          payment_method: paymentMethod,
          shipping_address: fulfilmentType === "home_delivery" ? address : {},
          guest_email: !user ? guestEmail : undefined,
          guest_phone: !user ? guestPhone : undefined,
        }),
      });
      setConfirmedOrder(res);
      qc.invalidateQueries({ queryKey: ["cart"] });
    } catch (err: any) {
      setError(err.message || "Checkout failed.");
    } finally {
      setSubmitting(false);
    }
  };

  if (isLoading) return <LoadingState label="Preparing checkout..." />;

  if (confirmedOrder) {
    return (
      <div className="max-w-xl mx-auto px-4 py-14">
        <Card className="p-8 text-center space-y-4">
          <CheckCircle2 className="w-14 h-14 text-brand-success mx-auto" />
          <h1 className="text-2xl font-bold text-brand-navy">Order Confirmed!</h1>
          <p className="text-sm text-brand-muted">
            Order Number: <strong className="text-brand-navy">{confirmedOrder.order_number}</strong>
          </p>
          <p className="text-sm text-brand-muted">
            Total Payable: <strong>₹{Number(confirmedOrder.total_amount).toLocaleString("en-IN")}</strong> • Status: {confirmedOrder.order_status}
          </p>
          <div className="pt-4 flex justify-center gap-3">
            <Link href="/account"><Button>Track My Order</Button></Link>
            <Link href="/products"><Button variant="outline">Continue Shopping</Button></Link>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <form onSubmit={handlePlaceOrder} className="max-w-6xl mx-auto px-4 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
      <div className="lg:col-span-8 space-y-6">
        <h1 className="text-2xl font-bold text-brand-navy">Checkout</h1>
        {error && <div className="p-3 rounded-xl bg-red-50 text-brand-error text-xs font-medium">{error}</div>}

        {!user && (
          <Card className="p-5 space-y-3">
            <h2 className="font-semibold text-brand-navy">1. Guest Contact (or <Link href="/auth" className="text-brand-primary underline">Sign In</Link>)</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input required type="email" placeholder="Email address" value={guestEmail} onChange={(e) => setGuestEmail(e.target.value)} className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm" />
              <input required placeholder="Mobile number" value={guestPhone} onChange={(e) => setGuestPhone(e.target.value)} className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm" />
            </div>
          </Card>
        )}

        <Card className="p-5 space-y-3">
          <h2 className="font-semibold text-brand-navy">2. Delivery Method</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setFulfilmentType("home_delivery")}
              className={`p-4 rounded-xl border text-left flex items-center gap-3 ${fulfilmentType === "home_delivery" ? "border-brand-primary bg-blue-50" : "border-slate-200"}`}
            >
              <Truck className="w-5 h-5 text-brand-primary" />
              <div>
                <div className="font-semibold text-sm">Home Delivery</div>
                <div className="text-xs text-brand-muted">Delivered to your address</div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setFulfilmentType("store_pickup")}
              className={`p-4 rounded-xl border text-left flex items-center gap-3 ${fulfilmentType === "store_pickup" ? "border-brand-primary bg-blue-50" : "border-slate-200"}`}
            >
              <Store className="w-5 h-5 text-brand-primary" />
              <div>
                <div className="font-semibold text-sm">Physical Store Pickup</div>
                <div className="text-xs text-brand-muted">Zero delivery fee • Collect with code</div>
              </div>
            </button>
          </div>
        </Card>

        {fulfilmentType === "home_delivery" && (
          <Card className="p-5 space-y-3">
            <h2 className="font-semibold text-brand-navy">3. Delivery Address</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input required placeholder="Recipient Name" value={address.recipient_name} onChange={(e) => setAddress({ ...address, recipient_name: e.target.value })} className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm" />
              <input required placeholder="Phone Number" value={address.phone} onChange={(e) => setAddress({ ...address, phone: e.target.value })} className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm" />
              <input required placeholder="Address Line 1" value={address.line1} onChange={(e) => setAddress({ ...address, line1: e.target.value })} className="sm:col-span-2 px-3 py-2.5 rounded-xl border border-slate-200 text-sm" />
              <input required placeholder="City" value={address.city} onChange={(e) => setAddress({ ...address, city: e.target.value })} className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm" />
              <input required placeholder="State" value={address.state} onChange={(e) => setAddress({ ...address, state: e.target.value })} className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm" />
              <input required maxLength={6} placeholder="PIN Code" value={address.pin_code} onChange={(e) => setAddress({ ...address, pin_code: e.target.value })} className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm" />
            </div>
          </Card>
        )}

        <Card className="p-5 space-y-3">
          <h2 className="font-semibold text-brand-navy flex items-center gap-2"><CreditCard className="w-4 h-4 text-brand-primary" /> 4. Payment Method</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-sm">
            {[
              { id: "cod", label: "Cash on Delivery" },
              { id: "upi", label: "UPI (GPay / PhonePe)" },
              { id: "card", label: "Debit / Credit Card" },
              { id: "netbanking", label: "Net Banking" },
              { id: "razorpay", label: "Razorpay Checkout" },
              { id: "cashfree", label: "Cashfree Payments" },
            ].map((pm) => (
              <button
                key={pm.id}
                type="button"
                onClick={() => setPaymentMethod(pm.id)}
                className={`p-3 rounded-xl border text-left font-medium ${paymentMethod === pm.id ? "border-brand-primary bg-blue-50 text-brand-primary" : "border-slate-200"}`}
              >
                {pm.label}
              </button>
            ))}
          </div>
        </Card>
      </div>

      <div className="lg:col-span-4">
        <Card className="p-5 space-y-4 sticky top-24">
          <h2 className="font-bold text-lg text-brand-navy">Order Summary</h2>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between"><span>Items ({cart?.items?.length || 0})</span><span>₹{cart?.subtotal || 0}</span></div>
            <div className="flex justify-between text-brand-success"><span>Discount</span><span>- ₹{cart?.discount_amount || 0}</span></div>
            <div className="flex justify-between"><span>GST</span><span>₹{cart?.tax_amount || 0}</span></div>
            <div className="flex justify-between"><span>Delivery</span><span>{fulfilmentType === "store_pickup" ? "FREE" : `₹${cart?.delivery_charge || 0}`}</span></div>
            <div className="flex justify-between font-bold text-base text-brand-navy border-t pt-3">
              <span>Total Payable</span>
              <span>₹{cart?.total_amount || 0}</span>
            </div>
          </div>
          <Button type="submit" size="lg" className="w-full" disabled={submitting || !cart?.items?.length}>
            {submitting ? "Placing Order..." : "Confirm & Place Order"}
          </Button>
        </Card>
      </div>
    </form>
  );
}
