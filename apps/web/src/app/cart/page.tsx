"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2, Tag, ArrowRight } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { ProductVisual } from "@/components/ui/ProductVisual";
import { useToast } from "@/components/ui/ToastProvider";
import { Button, Card, EmptyState, ErrorState, LoadingState } from "@/components/ui/DesignSystem";

export default function CartPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const { showToast } = useToast();
  const [couponCode, setCouponCode] = useState("");
  const [couponError, setCouponError] = useState("");

  const { data: cart, isLoading, error, refetch } = useQuery({
    queryKey: ["cart"],
    queryFn: () => apiFetch("/cart"),
  });

  const updateQty = useMutation({
    mutationFn: ({ id, quantity }: { id: number; quantity: number }) =>
      apiFetch(`/cart/items/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ quantity }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["cart"] }),
  });

  const removeItem = useMutation({
    mutationFn: (id: number) => apiFetch(`/cart/items/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["cart"] }),
  });

  const applyCoupon = useMutation({
    mutationFn: () =>
      apiFetch("/cart/coupon", {
        method: "POST",
        body: JSON.stringify({ code: couponCode }),
      }),
    onSuccess: () => {
      setCouponError("");
      qc.invalidateQueries({ queryKey: ["cart"] });
    },
    onError: (err: any) => setCouponError(err.message),
  });

  const acknowledgePriceChanges = useMutation({
    mutationFn: () =>
      apiFetch("/cart/acknowledge-price-changes", { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["cart"] });
      showToast("Updated prices acknowledged.", "success");
    },
  });

  if (isLoading) return <LoadingState label="Loading your cart..." />;
  if (error) return <div className="max-w-5xl mx-auto p-6"><ErrorState message={(error as Error).message} onRetry={() => refetch()} /></div>;

  const items = cart?.items || [];

  if (items.length === 0) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-12">
        <EmptyState
          title="Your shopping cart is empty"
          description="Explore our 16 retail categories or order online printing and customized gifts."
          action={<Link href="/products"><Button>Continue Shopping</Button></Link>}
        />
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
      <div className="lg:col-span-8 space-y-4">
        <h1 className="text-2xl font-bold text-brand-navy">Shopping Cart ({items.length})</h1>
        {cart?.has_price_changes && Array.isArray(cart?.price_changes) && cart.price_changes.length > 0 && (
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-sm">
                Price Update Notice: Prices changed since you added {cart.price_changes.length === 1 ? "an item" : "items"} to your cart
              </div>
              <Button
                size="sm"
                variant="outline"
                disabled={acknowledgePriceChanges.isPending}
                onClick={() => acknowledgePriceChanges.mutate()}
                className="bg-white border-amber-400 text-amber-900 hover:bg-amber-100"
              >
                {acknowledgePriceChanges.isPending ? "Updating..." : "Acknowledge Updated Prices"}
              </Button>
            </div>
            <ul className="text-xs space-y-1 list-disc pl-5">
              {cart.price_changes.map((pc: any) => (
                <li key={pc.cart_item_id}>
                  <strong>{pc.product_name}</strong>: ₹{Number(pc.previous_unit_price ?? pc.previous_price).toLocaleString("en-IN")} &rarr;{" "}
                  <strong className="text-brand-navy">₹{Number(pc.current_unit_price ?? pc.current_price).toLocaleString("en-IN")}</strong>
                </li>
              ))}
            </ul>
          </div>
        )}
        {items.map((item: any) => (
          <Card key={item.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-2xl overflow-hidden border border-slate-100 shrink-0">
                <ProductVisual imageUrl={item.image_url} productName={item.product_name} showLabel={false} />
              </div>
              <div>
                <Link href={`/products/${item.slug}`} className="font-bold text-brand-navy hover:text-brand-primary">
                  {item.product_name}
                </Link>
                <div className="text-xs text-brand-muted mt-0.5">
                  {item.variant_title} • SKU: {item.sku}
                </div>
                <div className="text-sm font-bold text-brand-text mt-1">
                  ₹{Number(item.unit_price).toLocaleString("en-IN")} each
                </div>
              </div>
            </div>

            <div className="flex items-center gap-4">
              <div className="flex items-center border border-slate-200 rounded-xl">
                <button
                  type="button"
                  onClick={() => item.quantity > 1 && updateQty.mutate({ id: item.id, quantity: item.quantity - 1 })}
                  className="px-3 py-1.5 font-bold"
                >
                  -
                </button>
                <span className="px-3 py-1.5 text-sm font-semibold">{item.quantity}</span>
                <button
                  type="button"
                  onClick={() => updateQty.mutate({ id: item.id, quantity: item.quantity + 1 })}
                  className="px-3 py-1.5 font-bold"
                >
                  +
                </button>
              </div>
              <div className="font-bold text-brand-navy w-24 text-right">
                ₹{Number(item.line_total).toLocaleString("en-IN")}
              </div>
              <button
                type="button"
                aria-label="Remove item"
                onClick={() => removeItem.mutate(item.id)}
                className="p-2 text-slate-400 hover:text-brand-error"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </Card>
        ))}
      </div>

      <div className="lg:col-span-4 space-y-4">
        <Card className="p-5 space-y-4">
          <h2 className="font-bold text-lg text-brand-navy">Price Summary</h2>

          <div className="flex gap-2">
            <input
              type="text"
              value={couponCode}
              onChange={(e) => setCouponCode(e.target.value)}
              placeholder="Coupon code"
              className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
            <Button size="sm" variant="outline" onClick={() => applyCoupon.mutate()}>
              <Tag className="w-4 h-4" /> Apply
            </Button>
          </div>
          {couponError && <p className="text-xs text-brand-error">{couponError}</p>}

          {/* ₹500 Minimum Order Value for Home Delivery Banner */}
          {cart.delivery_policy && (
            cart.delivery_policy.home_delivery_eligible ? (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 space-y-1">
                <div className="font-extrabold">
                  Congratulations! Your order qualifies for FREE HOME DELIVERY.
                </div>
                <div>Home Delivery: Available · Delivery Charge: ₹0 · Minimum Order Requirement: Achieved.</div>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1.5">
                <div className="font-extrabold">
                  Minimum order value for home delivery is ₹{Number(cart.delivery_policy.minimum_order_value).toLocaleString("en-IN")}. Please add more products to your cart to qualify for free home delivery.
                </div>
                <div>
                  Current eligible subtotal: <strong>₹{Number(cart.eligible_subtotal ?? cart.subtotal).toLocaleString("en-IN")}</strong> ·
                  You need to add products worth <strong>₹{Number(cart.delivery_policy.remaining_amount).toLocaleString("en-IN")}</strong> to qualify for free home delivery.
                </div>
                <div className="text-slate-700">
                  Your cart does not meet the minimum value for home delivery. You can continue with <strong>Store Pickup</strong>.
                </div>
                <Link href="/products" className="inline-block font-bold text-[#2563EB] hover:underline pt-0.5">
                  Continue Shopping &rarr;
                </Link>
              </div>
            )
          )}

          <div className="space-y-2 text-sm border-t border-slate-100 pt-4">
            <div className="flex justify-between">
              <span className="text-brand-muted">Subtotal</span>
              <span className="font-medium">₹{Number(cart.subtotal).toLocaleString("en-IN")}</span>
            </div>
            <div className="flex justify-between text-brand-success">
              <span>Discount</span>
              <span>- ₹{Number(cart.discount_amount).toLocaleString("en-IN")}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-brand-muted">GST (Tax)</span>
              <span>₹{Number(cart.tax_amount).toLocaleString("en-IN")}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-brand-muted">Delivery</span>
              <span>{cart.delivery_charge === 0 ? "FREE" : `₹${cart.delivery_charge}`}</span>
            </div>
            <div className="flex justify-between text-base font-bold text-brand-navy border-t border-slate-100 pt-3">
              <span>Total Payable</span>
              <span>₹{Number(cart.total_amount).toLocaleString("en-IN")}</span>
            </div>
          </div>

          <Button size="lg" className="w-full" onClick={() => router.push("/checkout")}>
            Proceed to Checkout <ArrowRight className="w-4 h-4" />
          </Button>
        </Card>
      </div>
    </div>
  );
}
