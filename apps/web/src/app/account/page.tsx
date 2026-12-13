"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  BriefcaseBusiness,
  Check,
  CreditCard,
  Headphones,
  Heart,
  LockKeyhole,
  LogOut,
  MapPin,
  Package,
  Plus,
  Printer,
  ShoppingBag,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { Badge, Button, Card, EmptyState, ErrorState, LoadingState } from "@/components/ui/DesignSystem";

type Address = {
  id: number;
  label: string;
  recipient_name: string;
  phone: string;
  line1: string;
  line2?: string | null;
  landmark?: string | null;
  city: string;
  district?: string | null;
  state: string;
  pin_code: string;
  is_default: boolean;
};

type AddressFormValues = Omit<Address, "id">;

const emptyAddress: AddressFormValues = {
  label: "Home",
  recipient_name: "",
  phone: "",
  line1: "",
  line2: "",
  landmark: "",
  city: "",
  district: "",
  state: "",
  pin_code: "",
  is_default: false,
};

const accountTiles = [
  { title: "Your Orders", description: "Track, return, or buy things again", icon: Package, tab: "orders", color: "text-amber-600 bg-amber-50" },
  { title: "Login & security", description: "View your account details", icon: LockKeyhole, tab: "profile", color: "text-slate-600 bg-slate-100" },
  { title: "Your business account", description: "Explore bulk orders and business services", icon: BriefcaseBusiness, href: "/b2b", color: "text-violet-600 bg-violet-50" },
  { title: "Your Addresses", description: "Edit addresses for orders and gifts", icon: MapPin, tab: "addresses", color: "text-orange-500 bg-orange-50" },
  { title: "Payment options", description: "Choose a payment method at checkout", icon: CreditCard, href: "/checkout", color: "text-sky-600 bg-sky-50" },
  { title: "Saved Wishlist", description: "View products you saved for later", icon: Heart, tab: "wishlist", color: "text-rose-500 bg-rose-50" },
  { title: "Printing services", description: "View online printing and Xerox services", icon: Printer, href: "/printing", color: "text-indigo-600 bg-indigo-50" },
  { title: "Contact Us", description: "Get help with your shopping experience", icon: Headphones, tab: "contact", color: "text-teal-700 bg-teal-50" },
];

function AccountContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const qc = useQueryClient();
  const { user, clearSession } = useAuthStore();
  const activeTab = searchParams.get("tab") || "overview";
  const [editingAddress, setEditingAddress] = useState<Address | null>(null);
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [addressForm, setAddressForm] = useState<AddressFormValues>(emptyAddress);

  const {
    data: ordersData,
    isLoading: ordersLoading,
    isError: ordersError,
    error: ordersErrorValue,
    refetch: refetchOrders,
  } = useQuery({
    queryKey: ["my-orders"],
    queryFn: () => apiFetch("/orders"),
    enabled: !!user && activeTab === "orders",
  });

  const {
    data: wishlistData,
    isLoading: wishlistLoading,
    isError: wishlistError,
    error: wishlistErrorValue,
    refetch: refetchWishlist,
  } = useQuery({
    queryKey: ["wishlist"],
    queryFn: () => apiFetch("/customers/wishlist"),
    enabled: !!user && activeTab === "wishlist",
  });

  const {
    data: addresses,
    isLoading: addressesLoading,
    isError: addressesError,
    error: addressesErrorValue,
    refetch: refetchAddresses,
  } = useQuery<Address[]>({
    queryKey: ["customer-addresses"],
    queryFn: () => apiFetch("/customers/addresses"),
    enabled: !!user && activeTab === "addresses",
  });

  const { data: storeSettings } = useQuery({
    queryKey: ["public-settings"],
    queryFn: () => apiFetch("/settings"),
    enabled: !!user && activeTab === "contact",
  });

  const saveAddress = useMutation({
    mutationFn: (values: AddressFormValues) =>
      editingAddress
        ? apiFetch(`/customers/addresses/${editingAddress.id}`, {
            method: "PATCH",
            body: JSON.stringify(values),
          })
        : apiFetch("/customers/addresses", {
            method: "POST",
            body: JSON.stringify(values),
          }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["customer-addresses"] });
      setShowAddressForm(false);
      setEditingAddress(null);
      setAddressForm(emptyAddress);
    },
  });

  const deleteAddress = useMutation({
    mutationFn: (id: number) => apiFetch(`/customers/addresses/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["customer-addresses"] }),
  });

  const setDefaultAddress = useMutation({
    mutationFn: (address: Address) =>
      apiFetch(`/customers/addresses/${address.id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_default: true }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["customer-addresses"] }),
  });

  const cancelOrder = useMutation({
    mutationFn: (id: number) =>
      apiFetch(`/orders/${id}/cancel`, {
        method: "POST",
        body: JSON.stringify({ reason: "Customer cancelled" }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-orders"] }),
  });

  const addressActionError = deleteAddress.error ?? setDefaultAddress.error;
  const openTab = (tab: string) => router.push(tab === "overview" ? "/account" : `/account?tab=${tab}`);

  if (!user) {
    return (
      <div className="mx-auto max-w-lg px-4 py-14 text-center">
        <Card className="space-y-4 p-8">
          <ShoppingBag className="mx-auto h-12 w-12 text-brand-primary" />
          <h1 className="text-xl font-bold text-brand-navy">Sign in to view your account</h1>
          <Link href="/auth"><Button>Sign In / Register</Button></Link>
        </Card>
      </div>
    );
  }

  if (activeTab === "overview") {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight text-slate-900">Your Account</h1>
            <p className="mt-1 text-sm text-slate-600">Manage your orders, account details, and preferences.</p>
          </div>
          <div className="flex items-center gap-3 text-sm text-slate-600">
            <span>Hello, <span className="font-semibold text-slate-900">{user.full_name}</span></span>
            <Button size="sm" variant="outline" onClick={() => { clearSession(); router.push("/"); }}>
              <LogOut className="h-4 w-4" /> Sign out
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {accountTiles.map(({ title, description, icon: Icon, tab, href, color }) => {
            const tile = (
              <>
                <span className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-xl ${color}`}>
                  <Icon className="h-7 w-7" strokeWidth={1.8} />
                </span>
                <span className="min-w-0">
                  <span className="block text-lg font-medium text-slate-900">{title}</span>
                  <span className="mt-1 block text-sm leading-5 text-slate-600">{description}</span>
                </span>
              </>
            );
            const className = "flex min-h-[126px] items-start gap-4 rounded-xl border border-slate-200 bg-white p-5 transition hover:border-slate-300 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-primary";
            return href ? (
              <Link key={title} href={href} className={className}>{tile}</Link>
            ) : (
              <button key={title} type="button" onClick={() => openTab(tab!)} className={`${className} text-left`}>
                {tile}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <button
        type="button"
        onClick={() => openTab("overview")}
        className="mb-5 inline-flex items-center gap-2 text-sm font-medium text-sky-700 hover:text-sky-900"
      >
        <ArrowLeft className="h-4 w-4" /> Your Account
      </button>

      {activeTab === "addresses" && (
        <>
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-3xl font-medium text-slate-900">Your Addresses</h1>
              <p className="mt-1 text-sm text-slate-600">Manage where your orders are delivered.</p>
            </div>
            {!showAddressForm && (
              <Button onClick={() => { setEditingAddress(null); setAddressForm(emptyAddress); setShowAddressForm(true); }}>
                <Plus className="h-4 w-4" /> Add address
              </Button>
            )}
          </div>

          {addressesLoading ? <LoadingState label="Loading your addresses..." /> : null}
          {addressesError ? (
            <ErrorState message={addressesErrorValue instanceof Error ? addressesErrorValue.message : "Unable to load your addresses."} onRetry={() => refetchAddresses()} />
          ) : null}

          {showAddressForm && (
            <Card className="mb-6 p-5 sm:p-6">
              <div className="mb-5 flex items-center justify-between">
                <h2 className="text-lg font-semibold text-slate-900">{editingAddress ? "Edit address" : "Add a new address"}</h2>
                <button type="button" aria-label="Close address form" onClick={() => { setShowAddressForm(false); setEditingAddress(null); saveAddress.reset(); }} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <form
                className="grid grid-cols-1 gap-4 sm:grid-cols-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  saveAddress.mutate(addressForm);
                }}
              >
                <label className="text-sm font-medium text-slate-700">Full name
                  <input required value={addressForm.recipient_name} onChange={(e) => setAddressForm({ ...addressForm, recipient_name: e.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal" autoComplete="name" />
                </label>
                <label className="text-sm font-medium text-slate-700">Phone number
                  <input required type="tel" value={addressForm.phone} onChange={(e) => setAddressForm({ ...addressForm, phone: e.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal" autoComplete="tel" />
                </label>
                <label className="text-sm font-medium text-slate-700">Address label
                  <select value={addressForm.label} onChange={(e) => setAddressForm({ ...addressForm, label: e.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal">
                    <option>Home</option><option>Work</option><option>Other</option>
                  </select>
                </label>
                <label className="text-sm font-medium text-slate-700 sm:col-span-2">Address line 1
                  <input required value={addressForm.line1} onChange={(e) => setAddressForm({ ...addressForm, line1: e.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal" autoComplete="address-line1" />
                </label>
                <label className="text-sm font-medium text-slate-700 sm:col-span-2">Address line 2 <span className="font-normal text-slate-500">(optional)</span>
                  <input value={addressForm.line2 || ""} onChange={(e) => setAddressForm({ ...addressForm, line2: e.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal" autoComplete="address-line2" />
                </label>
                <label className="text-sm font-medium text-slate-700">Landmark <span className="font-normal text-slate-500">(optional)</span>
                  <input value={addressForm.landmark || ""} onChange={(e) => setAddressForm({ ...addressForm, landmark: e.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal" />
                </label>
                <label className="text-sm font-medium text-slate-700">City
                  <input required value={addressForm.city} onChange={(e) => setAddressForm({ ...addressForm, city: e.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal" autoComplete="address-level2" />
                </label>
                <label className="text-sm font-medium text-slate-700">District <span className="font-normal text-slate-500">(optional)</span>
                  <input value={addressForm.district || ""} onChange={(e) => setAddressForm({ ...addressForm, district: e.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal" />
                </label>
                <label className="text-sm font-medium text-slate-700">State
                  <input required value={addressForm.state} onChange={(e) => setAddressForm({ ...addressForm, state: e.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal" autoComplete="address-level1" />
                </label>
                <label className="text-sm font-medium text-slate-700">PIN code
                  <input required maxLength={12} value={addressForm.pin_code} onChange={(e) => setAddressForm({ ...addressForm, pin_code: e.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal" autoComplete="postal-code" />
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700 sm:col-span-2">
                  <input type="checkbox" checked={addressForm.is_default} onChange={(e) => setAddressForm({ ...addressForm, is_default: e.target.checked })} className="h-4 w-4 accent-brand-primary" />
                  Set as my default address
                </label>
                {saveAddress.isError && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{saveAddress.error instanceof Error ? saveAddress.error.message : "Unable to save this address."}</p>}
                <div className="flex gap-3 sm:col-span-2">
                  <Button type="submit" disabled={saveAddress.isPending}>{saveAddress.isPending ? "Saving..." : "Save address"}</Button>
                  <Button type="button" variant="outline" onClick={() => { setShowAddressForm(false); setEditingAddress(null); saveAddress.reset(); }}>Cancel</Button>
                </div>
              </form>
            </Card>
          )}

          {!addressesLoading && !addressesError && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => { setEditingAddress(null); setAddressForm(emptyAddress); saveAddress.reset(); setShowAddressForm(true); }}
                className="flex min-h-[260px] flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-white text-slate-600 transition hover:border-sky-500 hover:bg-sky-50/30"
              >
                <Plus className="mb-2 h-12 w-12 text-slate-300" strokeWidth={1.5} />
                <span className="text-lg font-semibold">Add address</span>
              </button>
              {addresses?.map((address) => (
                <Card key={address.id} className="flex min-h-[260px] flex-col justify-between p-5">
                  <div className="text-sm leading-6 text-slate-800">
                    <div className="mb-1 flex items-center gap-2">
                      <strong className="text-base text-slate-900">{address.recipient_name}</strong>
                      {address.is_default && <Badge tone="green"><span className="inline-flex items-center gap-1"><Check className="h-3 w-3" /> Default</span></Badge>}
                    </div>
                    <div>{address.line1}</div>
                    {address.line2 && <div>{address.line2}</div>}
                    {address.landmark && <div>{address.landmark}</div>}
                    <div>{[address.city, address.district, address.state, address.pin_code].filter(Boolean).join(", ")}</div>
                    <div>India</div>
                    <div>Phone number: {address.phone}</div>
                    <div className="mt-1 text-sky-700">{address.label} address</div>
                  </div>
                  <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-sky-700">
                    <button type="button" onClick={() => { setEditingAddress(address); setAddressForm({ ...address }); setShowAddressForm(true); saveAddress.reset(); }} className="hover:underline">Edit</button>
                    <span aria-hidden="true" className="text-slate-400">|</span>
                    <button type="button" disabled={deleteAddress.isPending} onClick={() => deleteAddress.mutate(address.id)} className="hover:underline disabled:opacity-50">Remove</button>
                    {!address.is_default && <>
                      <span aria-hidden="true" className="text-slate-400">|</span>
                      <button type="button" disabled={setDefaultAddress.isPending} onClick={() => setDefaultAddress.mutate(address)} className="hover:underline disabled:opacity-50">Set as Default</button>
                    </>}
                  </div>
                </Card>
              ))}
              {addresses?.length === 0 && (
                <div className="flex min-h-[260px] items-center justify-center rounded-xl border border-slate-200 bg-white px-6 text-center text-sm text-slate-600">
                  You haven&apos;t saved an address yet. Add one to make checkout quicker.
                </div>
              )}
            </div>
          )}
          {(deleteAddress.isError || setDefaultAddress.isError) && (
            <p role="alert" className="mt-4 text-sm text-red-700">
              {addressActionError instanceof Error
                ? addressActionError.message
                : "Unable to update your address."}
            </p>
          )}
        </>
      )}

      {activeTab === "profile" && (
        <>
          <h1 className="mb-6 text-3xl font-medium text-slate-900">Login &amp; security</h1>
          <Card className="divide-y divide-slate-200 p-5 sm:p-6">
            <div className="flex flex-wrap justify-between gap-2 py-4 first:pt-0">
              <span className="font-medium text-slate-700">Name</span><span className="text-slate-900">{user.full_name}</span>
            </div>
            <div className="flex flex-wrap justify-between gap-2 py-4">
              <span className="font-medium text-slate-700">Email</span><span className="text-slate-900">{user.email || "Not provided"}</span>
            </div>
            <div className="flex flex-wrap justify-between gap-2 py-4 last:pb-0">
              <span className="font-medium text-slate-700">Mobile number</span><span className="text-slate-900">{user.mobile || "Not provided"}</span>
            </div>
          </Card>
        </>
      )}

      {activeTab === "contact" && (
        <>
          <h1 className="mb-6 text-3xl font-medium text-slate-900">Contact Us</h1>
          <Card className="space-y-4 p-5 sm:p-6">
            <p className="text-slate-600">For help with an order or our services, contact the store:</p>
            <p className="text-slate-900">Phone: {storeSettings?.contact_number || "Contact details are not available right now."}</p>
            {storeSettings?.whatsapp_number && <p className="text-slate-900">WhatsApp: {storeSettings.whatsapp_number}</p>}
            {storeSettings?.business_email && <p className="text-slate-900">Email: {storeSettings.business_email}</p>}
          </Card>
        </>
      )}

      {activeTab === "orders" && (
        <>
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-3xl font-medium text-slate-900">Your Orders</h1>
            <Link href="/products"><Button size="sm" variant="outline">Continue shopping</Button></Link>
          </div>
          {ordersLoading ? <LoadingState label="Loading your orders..." /> : null}
          {ordersError ? <ErrorState message={ordersErrorValue instanceof Error ? ordersErrorValue.message : "Unable to load your orders."} onRetry={() => refetchOrders()} /> : null}
          {!ordersLoading && !ordersError && (ordersData?.orders || []).length === 0 ? (
            <EmptyState title="No orders placed yet" description="Your order history and tracking updates will appear here." action={<Link href="/products"><Button size="sm">Start Shopping</Button></Link>} />
          ) : null}
          {(ordersData?.orders || []).map((order: any) => (
            <Card key={order.id} className="mb-4 space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><span className="font-bold text-slate-900">{order.order_number}</span><span className="ml-3 text-xs text-slate-500">{new Date(order.created_at).toLocaleDateString("en-IN")}</span></div>
                <div className="flex items-center gap-2">
                  <Badge tone={order.order_status === "cancelled" ? "red" : "blue"}>{order.order_status}</Badge>
                  <Badge tone={order.payment_status === "paid" ? "green" : "amber"}>Payment: {order.payment_status}</Badge>
                </div>
              </div>
              <div className="text-sm text-slate-600">{order.items?.length} item(s) · Total: <strong className="text-slate-900">₹{order.total_amount}</strong></div>
              {!["shipped", "delivered", "cancelled"].includes(order.order_status) && (
                <Button size="sm" variant="outline" disabled={cancelOrder.isPending} onClick={() => cancelOrder.mutate(order.id)}>
                  Cancel order
                </Button>
              )}
            </Card>
          ))}
          {cancelOrder.isError && <p role="alert" className="mt-3 text-sm text-red-700">{cancelOrder.error instanceof Error ? cancelOrder.error.message : "Unable to cancel this order."}</p>}
        </>
      )}

      {activeTab === "wishlist" && (
        <>
          <h1 className="mb-6 text-3xl font-medium text-slate-900">Saved Wishlist</h1>
          {wishlistLoading ? <LoadingState label="Loading your wishlist..." /> : null}
          {wishlistError ? <ErrorState message={wishlistErrorValue instanceof Error ? wishlistErrorValue.message : "Unable to load your wishlist."} onRetry={() => refetchWishlist()} /> : null}
          {!wishlistLoading && !wishlistError && (wishlistData?.items || []).length === 0 ? (
            <EmptyState title="Your wishlist is empty" description="Save products you like and they’ll be waiting here." action={<Link href="/products"><Button size="sm">Browse Products</Button></Link>} />
          ) : null}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {(wishlistData?.items || []).map((item: any) => (
              <Card key={item.id} className="flex items-center justify-between gap-3 p-4">
                <Link href={`/products/${item.slug}`} className="font-semibold text-slate-900 hover:text-brand-primary">{item.name}</Link>
                <span className="shrink-0 font-bold text-slate-900">₹{item.selling_price}</span>
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export default function AccountPage() {
  return (
    <Suspense fallback={<LoadingState label="Loading your account..." />}>
      <AccountContent />
    </Suspense>
  );
}
