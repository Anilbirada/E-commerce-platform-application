"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, CreditCard, QrCode, Store, Truck } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { Badge, Button, Card, LoadingState } from "@/components/ui/DesignSystem";

export default function CheckoutPage() {
  const qc = useQueryClient();
  const { user } = useAuthStore();
  const [fulfilmentType, setFulfilmentType] = useState<"home_delivery" | "store_pickup">("home_delivery");
  const [paymentMethod, setPaymentMethod] = useState<"upi_qr" | "cod">("upi_qr");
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
  const [pinStatus, setPinStatus] = useState<any>(null);
  const [pinChecking, setPinChecking] = useState(false);

  const [pendingOrder, setPendingOrder] = useState<any>(null);
  const [upiStep, setUpiStep] = useState(false);
  const [upiRef, setUpiRef] = useState("");
  const [upiSubmitting, setUpiSubmitting] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState<any>(null);

  const { data: cart, isLoading } = useQuery({
    queryKey: ["cart"],
    queryFn: () => apiFetch("/cart"),
  });

  const { data: settings } = useQuery({
    queryKey: ["public-settings"],
    queryFn: () => apiFetch("/settings"),
  });

  const validatePinCode = async (rawPin: string) => {
    const cleaned = rawPin.trim();
    setPinStatus(null);
    if (!/^[1-9][0-9]{5}$/.test(cleaned)) {
      setPinStatus({ serviceable: false, message: "Please enter a valid 6-digit PIN code." });
      return null;
    }
    setPinChecking(true);
    try {
      const res = await apiFetch(`/delivery/check/${cleaned}`);
      setPinStatus(res);
      if (res.serviceable && res.city) {
        setAddress((prev) => ({
          ...prev,
          city: prev.city || res.city || "",
          state: prev.state || res.state || "",
        }));
      }
      return res;
    } catch (err: any) {
      const fail = { serviceable: false, message: err.message || "Please enter a valid 6-digit PIN code." };
      setPinStatus(fail);
      return fail;
    } finally {
      setPinChecking(false);
    }
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (fulfilmentType === "home_delivery") {
      const pinCheck = await validatePinCode(address.pin_code);
      if (!pinCheck || !pinCheck.serviceable) {
        setError(pinCheck?.message || "Please enter a valid 6-digit PIN code.");
        return;
      }
    }

    setSubmitting(true);
    try {
      const idempotency_key = `web-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const orderRes = await apiFetch("/checkout", {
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
      qc.invalidateQueries({ queryKey: ["cart"] });

      if (paymentMethod === "cod") {
        setConfirmedOrder(orderRes);
        return;
      }

      if (paymentMethod === "upi_qr") {
        setPendingOrder(orderRes);
        setUpiStep(true);
        return;
      }
    } catch (err: any) {
      setError(err.message || "Checkout failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitUpiReference = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingOrder) return;
    setError("");
    setUpiSubmitting(true);
    try {
      const res = await apiFetch("/payments/upi-qr/submit", {
        method: "POST",
        body: JSON.stringify({
          order_id: pendingOrder.order_id,
          upi_reference: upiRef.trim(),
        }),
      });
      setUpiStep(false);
      setConfirmedOrder({
        ...pendingOrder,
        payment_status: res.payment_status,
        order_status: res.order_status,
        upi_reference: res.upi_reference,
      });
    } catch (err: any) {
      setError(err.message || "Failed to submit UPI reference.");
    } finally {
      setUpiSubmitting(false);
    }
  };

  if (isLoading) return <LoadingState label="Preparing checkout..." />;

  if (confirmedOrder) {
    const isPendingVerification = confirmedOrder.payment_status === "pending_verification";
    return (
      <div className="max-w-xl mx-auto px-4 py-14">
        <Card className="p-8 text-center space-y-4">
          {isPendingVerification ? (
            <Clock className="w-14 h-14 text-amber-500 mx-auto" />
          ) : (
            <CheckCircle2 className="w-14 h-14 text-brand-success mx-auto" />
          )}
          <h1 className="text-2xl font-bold text-brand-navy">
            {isPendingVerification ? "Payment Submitted for Verification" : "Order Placed!"}
          </h1>
          <p className="text-sm text-brand-muted">
            Order Number: <strong className="text-brand-navy">{confirmedOrder.order_number}</strong>
          </p>
          <p className="text-sm text-brand-muted">
            Payable Amount: <strong>₹{Number(confirmedOrder.total_amount).toLocaleString("en-IN")}</strong> •{" "}
            Order Status: <Badge tone={isPendingVerification ? "amber" : "green"}>{confirmedOrder.order_status}</Badge>
          </p>
          {isPendingVerification && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              Your UPI reference (<strong>{confirmedOrder.upi_reference}</strong>) has been recorded. Your order will be confirmed once the store verifies the payment against bank/merchant records.
            </div>
          )}
          <div className="pt-4 flex justify-center gap-3">
            <Link href="/account"><Button>Track My Order</Button></Link>
            <Link href="/products"><Button variant="outline">Continue Shopping</Button></Link>
          </div>
        </Card>
      </div>
    );
  }

  if (upiStep && pendingOrder) {
    return (
      <div className="max-w-xl mx-auto px-4 py-10">
        <Card className="p-6 md:p-8 space-y-5">
          <div className="flex items-center gap-3">
            <QrCode className="w-7 h-7 text-brand-primary" />
            <div>
              <h1 className="text-xl font-bold text-brand-navy">UPI QR Code Payment</h1>
              <p className="text-xs text-brand-muted">Order {pendingOrder.order_number}</p>
            </div>
          </div>

          {error && <div className="p-3 rounded-xl bg-red-50 text-brand-error text-xs font-medium">{error}</div>}

          <div className="p-4 rounded-2xl bg-blue-50/70 border border-blue-200 flex items-center justify-between">
            <span className="text-sm font-medium text-brand-navy">Exact Payable Amount</span>
            <span className="text-2xl font-extrabold text-brand-primary">
              ₹{Number(pendingOrder.total_amount).toLocaleString("en-IN")}
            </span>
          </div>

          {settings?.upi_qr_image_url ? (
            <div className="flex flex-col items-center p-4 bg-white border border-slate-200 rounded-2xl">
              <img
                src={settings.upi_qr_image_url}
                alt="Adhya Fancy General Store UPI QR Code"
                className="w-64 h-64 object-contain"
              />
              <p className="text-xs text-brand-muted mt-2 text-center">
                {settings.upi_payment_instructions ||
                  "Scan with GPay, PhonePe, Paytm, or BHIM and pay the exact amount above."}
              </p>
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              Store UPI QR image has not been uploaded in Admin Settings yet. Please upload the official QR in Admin → Settings or contact the store at {settings?.contact_number || "7676997703"}.
            </div>
          )}

          <form onSubmit={handleSubmitUpiReference} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-brand-navy mb-1">
                UPI Transaction / UTR Reference ID *
              </label>
              <input
                required
                minLength={6}
                placeholder="Enter 12-digit UTR / UPI Reference Number"
                value={upiRef}
                onChange={(e) => setUpiRef(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <Button type="submit" size="lg" className="w-full" disabled={upiSubmitting}>
              {upiSubmitting ? "Submitting Reference..." : "Submit UPI Payment for Verification"}
            </Button>
          </form>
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
            <div
              className={`p-4 rounded-xl border text-left flex items-start gap-3 ${fulfilmentType === "store_pickup" ? "border-brand-primary bg-blue-50" : "border-slate-200"}`}
            >
              <button
                type="button"
                onClick={() => setFulfilmentType("store_pickup")}
                className="flex items-start gap-3 text-left flex-1"
              >
                <Store className="w-5 h-5 text-brand-primary shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-sm">Physical Store Pickup</div>
                  <div className="text-xs text-brand-muted">Zero delivery fee • Collect at Yaranadahalli store</div>
                </div>
              </button>
              <a
                href={settings?.google_maps_url || "https://maps.app.goo.gl/nonzWPNJ9Aa7GV9m7"}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 text-[11px] text-brand-primary font-semibold hover:underline mt-0.5"
              >
                Maps →
              </a>
            </div>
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
              <div className="sm:col-span-2 space-y-2">
                <div className="flex gap-2">
                  <input
                    required
                    maxLength={6}
                    placeholder="6-digit PIN Code (e.g. 560105)"
                    value={address.pin_code}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAddress({ ...address, pin_code: val });
                      if (val.trim().length === 6) {
                        validatePinCode(val);
                      } else {
                        setPinStatus(null);
                      }
                    }}
                    className="flex-1 px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pinChecking}
                    onClick={() => validatePinCode(address.pin_code)}
                  >
                    {pinChecking ? "Checking..." : "Verify PIN"}
                  </Button>
                </div>
                {pinStatus && (
                  <div
                    role="status"
                    className={`p-2.5 rounded-xl text-xs font-semibold ${
                      pinStatus.serviceable
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-red-50 text-brand-error border border-red-200"
                    }`}
                  >
                    {pinStatus.serviceable
                      ? `Great! Delivery is available at your location. (${pinStatus.area_name}, ${pinStatus.city} • ${pinStatus.estimated_days})`
                      : pinStatus.message}
                  </div>
                )}
              </div>
            </div>
          </Card>
        )}

        <Card className="p-5 space-y-3">
          <h2 className="font-semibold text-brand-navy flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-brand-primary" />{" "}
            {fulfilmentType === "home_delivery" ? "4. Payment Method" : "3. Payment Method"}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            {[
              { id: "upi_qr", label: "UPI QR Code (Scan & Enter UTR)" },
              { id: "cod", label: "Cash on Delivery / Pay at Store" },
            ].map((pm) => (
              <button
                key={pm.id}
                type="button"
                onClick={() => setPaymentMethod(pm.id as any)}
                className={`p-3.5 rounded-xl border text-left font-medium ${paymentMethod === pm.id ? "border-brand-primary bg-blue-50 text-brand-primary" : "border-slate-200"}`}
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
            <div className="flex justify-between"><span>Items ({cart?.items?.length || 0})</span><span>₹{Number(cart?.subtotal || 0).toFixed(2)}</span></div>
            <div className="flex justify-between text-brand-success"><span>Discount</span><span>- ₹{Number(cart?.discount_amount || 0).toFixed(2)}</span></div>
            <div className="flex justify-between"><span>GST</span><span>₹{Number(cart?.tax_amount || 0).toFixed(2)}</span></div>
            <div className="flex justify-between"><span>Delivery</span><span>{fulfilmentType === "store_pickup" ? "FREE" : `₹${Number(cart?.delivery_charge || 0).toFixed(2)}`}</span></div>
            <div className="flex justify-between font-bold text-base text-brand-navy border-t pt-3">
              <span>Total Payable</span>
              <span>₹{Number(cart?.total_amount || 0).toFixed(2)}</span>
            </div>
          </div>
          <Button type="submit" size="lg" className="w-full" disabled={submitting || !cart?.items?.length}>
            {submitting ? "Processing..." : paymentMethod === "cod" ? "Confirm & Place Order" : "Proceed to Payment"}
          </Button>
        </Card>
      </div>
    </form>
  );
}
