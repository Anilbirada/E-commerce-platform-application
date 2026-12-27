"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, CreditCard, QrCode, Store, Truck } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { Badge, Button, Card, LoadingState } from "@/components/ui/DesignSystem";
import { BengaluruAddressSelector, type BengaluruAddressValue } from "@/components/BengaluruAddressSelector";

export default function CheckoutPage() {
  const qc = useQueryClient();
  const { user } = useAuthStore();
  const [fulfilmentType, setFulfilmentType] = useState<"home_delivery" | "store_pickup">("home_delivery");
  const [paymentMethod, setPaymentMethod] = useState<"upi_qr" | "cod">("upi_qr");
  const [guestEmail, setGuestEmail] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [address, setAddress] = useState<BengaluruAddressValue>({
    recipient_name: user?.full_name || "",
    phone: user?.mobile || "",
    line1: "",
    city: "Bengaluru",
    state: "Karnataka",
    pin_code: "",
    zone_id: null,
    zone_name: null,
    locality_id: null,
    locality_name: null,
    house_number: "",
    building_name: "",
    street_name: "",
    landmark: "",
    delivery_instructions: "",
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

    const policy = cart?.delivery_policy;
    if (fulfilmentType === "home_delivery" && policy?.home_delivery_minimum_enabled && !policy?.home_delivery_eligible) {
      setError(
        `Minimum order value for home delivery is ₹${policy.minimum_order_value}. Add ₹${Number(policy.remaining_amount).toFixed(2)} more to qualify for free home delivery, or select Store Pickup.`
      );
      return;
    }

    if (fulfilmentType === "home_delivery") {
      const isBlr = address.city.trim().toLowerCase() === "bengaluru" || address.city.trim().toLowerCase() === "bangalore";
      if (isBlr && (!address.zone_id || !address.locality_id)) {
        setError("Please select your Bengaluru Zone and Locality before placing a Home Delivery order.");
        return;
      }
      try {
        await apiFetch("/delivery/validate-address", {
          method: "POST",
          body: JSON.stringify({
            city: address.city,
            pin_code: address.pin_code,
            zone_id: address.zone_id || null,
            locality_id: address.locality_id || null,
            order_amount: Number(cart?.eligible_subtotal ?? cart?.subtotal ?? 0),
          }),
        });
      } catch (valErr: any) {
        setError(valErr.message || "Delivery address validation failed. Please check your locality and PIN code.");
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
    const payLabel =
      confirmedOrder.payment_status_label ||
      (isPendingVerification
        ? "Pending – UPI Verification Required"
        : confirmedOrder.payment_method === "cod"
          ? "Pending – Cash on Delivery"
          : confirmedOrder.payment_status);
    const snap = confirmedOrder.shipping_address || {};
    const addrText =
      confirmedOrder.fulfilment_type === "store_pickup"
        ? "Physical Store Pickup — #108, Pillappa Building, Yaranadahalli, Karnataka – 560105"
        : [snap.full_name, snap.line1, snap.locality, snap.city, snap.state, snap.pin_code].filter(Boolean).join(", ");
    const orderDate = confirmedOrder.created_at
      ? new Date(confirmedOrder.created_at).toLocaleString("en-IN")
      : new Date().toLocaleString("en-IN");

    return (
      <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
        <Card className="w-full max-w-xl p-6 sm:p-8 space-y-5 shadow-2xl border-2 border-emerald-200 bg-white">
          <div className="text-center space-y-2">
            {isPendingVerification ? (
              <Clock className="w-14 h-14 text-amber-500 mx-auto" />
            ) : (
              <CheckCircle2 className="w-14 h-14 text-emerald-600 mx-auto" />
            )}
            <h1 className="text-xl sm:text-2xl font-extrabold text-[#102A56]">
              {isPendingVerification
                ? "Payment Submitted for Verification"
                : "🎉 Your order has been placed successfully!"}
            </h1>
            <p className="text-xs text-slate-500">
              Order ID: <strong className="text-[#2563EB] font-mono">{confirmedOrder.order_number}</strong> · {orderDate}
            </p>
          </div>

          {confirmedOrder.items && confirmedOrder.items.length > 0 && (
            <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 bg-slate-50/60 text-xs">
              {confirmedOrder.items.map((it: any, idx: number) => (
                <div key={idx} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#102A56]">{it.product_name} × {it.quantity}</span>
                  <span className="font-bold text-[#102A56]">₹{Number(it.line_total).toLocaleString("en-IN")}</span>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-blue-50/60 border border-blue-100 rounded-xl p-3.5">
            <div>
              <div className="text-slate-500">Total Order Amount</div>
              <div className="text-lg font-extrabold text-[#102A56]">₹{Number(confirmedOrder.total_amount).toLocaleString("en-IN")}</div>
            </div>
            <div>
              <div className="text-slate-500">Payment Status</div>
              <div className="mt-0.5"><Badge tone={isPendingVerification ? "amber" : "green"}>{payLabel}</Badge></div>
            </div>
            <div className="sm:col-span-2">
              <div className="text-slate-500">Delivery Address / Fulfilment</div>
              <div className="font-semibold text-[#102A56] mt-0.5">{addrText || "Confirmed on your order"}</div>
              <div className="text-[11px] text-emerald-700 font-semibold mt-1">
                {confirmedOrder.fulfilment_type === "store_pickup"
                  ? "Expected Ready Time: Same Day at Yaranadahalli Store"
                  : "Expected Delivery: 1–2 business days across Bengaluru"}
              </div>
            </div>
          </div>

          {isPendingVerification && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              Your UPI reference (<strong>{confirmedOrder.upi_reference}</strong>) has been recorded. Your order will be confirmed once the store verifies the payment against merchant records.
            </div>
          )}

          <div className="pt-2 flex flex-col sm:flex-row justify-center gap-3">
            <Link href="/account?tab=orders" className="flex-1"><Button className="w-full">View My Order</Button></Link>
            <Link href="/products" className="flex-1"><Button variant="outline" className="w-full">Continue Shopping</Button></Link>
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
          {cart?.has_price_changes && Array.isArray(cart?.price_changes) && cart.price_changes.length > 0 && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 space-y-1.5 mb-2">
              <div className="font-extrabold">
                Live Price Update: {cart.price_changes.length} item(s) in your cart changed price since adding. You will be charged the current live price shown below:
              </div>
              <ul className="list-disc pl-4 space-y-0.5">
                {cart.price_changes.map((pc: any) => (
                  <li key={pc.cart_item_id}>
                    {pc.product_name}: ₹{Number(pc.previous_unit_price ?? pc.previous_price).toLocaleString("en-IN")} &rarr; ₹{Number(pc.current_unit_price ?? pc.current_price).toLocaleString("en-IN")}
                  </li>
                ))}
              </ul>
            </div>
          )}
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
          {cart?.delivery_policy && (
            cart.delivery_policy.home_delivery_eligible ? (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold">
                Congratulations! Your order qualifies for FREE HOME DELIVERY (Delivery Charge: ₹0).
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                <div className="font-bold">
                  Minimum order value for home delivery is ₹{Number(cart.delivery_policy.minimum_order_value).toLocaleString("en-IN")}. You need to add products worth ₹{Number(cart.delivery_policy.remaining_amount).toLocaleString("en-IN")} to qualify for free home delivery.
                </div>
                <div>
                  Your cart does not meet the minimum value for home delivery. You can continue with <strong>Store Pickup</strong> or{" "}
                  <Link href="/products" className="text-[#2563EB] font-bold underline">Continue Shopping</Link>.
                </div>
              </div>
            )
          )}
        </Card>

        {fulfilmentType === "home_delivery" && (
          <Card className="p-5 space-y-4">
            <h2 className="font-semibold text-brand-navy">3. Delivery Address (Bengaluru Zone-Wise &amp; City Selection)</h2>
            <BengaluruAddressSelector value={address} onChange={setAddress} />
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
