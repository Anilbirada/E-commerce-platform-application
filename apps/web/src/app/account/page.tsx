"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Bell,
  BriefcaseBusiness,
  Check,
  CheckCircle2,
  Clock,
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
  ShoppingCart,
  Trash2,
  X,
} from "lucide-react";
import { apiFetch, API_BASE } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { useToast } from "@/components/ui/ToastProvider";
import { ProductVisual } from "@/components/ui/ProductVisual";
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

const CANCELLATION_REASONS = [
  "Ordered by mistake",
  "Found a better price",
  "Delivery taking too long",
  "Ordered incorrect product",
  "Changed my mind",
  "Other",
];

const accountTiles = [
  { title: "Your Orders", description: "Track, cancel, or review past orders", icon: Package, tab: "orders", color: "text-blue-600 bg-blue-50" },
  { title: "Order Notifications", description: "Order confirmations & live status updates", icon: Bell, tab: "notifications", color: "text-purple-600 bg-purple-50" },
  { title: "Saved Wishlist", description: "View & move saved items to cart", icon: Heart, tab: "wishlist", color: "text-rose-500 bg-rose-50" },
  { title: "Your Addresses", description: "Manage delivery addresses & PIN codes", icon: MapPin, tab: "addresses", color: "text-amber-600 bg-amber-50" },
  { title: "Login & Security", description: "View profile details & credentials", icon: LockKeyhole, tab: "profile", color: "text-slate-700 bg-slate-100" },
  { title: "Printing Services", description: "Manage Xerox & document print jobs", icon: Printer, href: "/printing", color: "text-indigo-600 bg-indigo-50" },
  { title: "Business & Bulk", description: "B2B GSTIN & wholesale quotations", icon: BriefcaseBusiness, href: "/b2b", color: "text-teal-700 bg-teal-50" },
  { title: "Contact Support", description: "Get help from Adhya Fancy Store", icon: Headphones, tab: "contact", color: "text-emerald-700 bg-emerald-50" },
];

function AccountContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const qc = useQueryClient();
  const { showToast } = useToast();
  const { user, accessToken, refreshToken, setSession, clearSession } = useAuthStore();
  const activeTab = searchParams.get("tab") || "overview";

  const [profileName, setProfileName] = useState(user?.full_name || "");
  const [profileEmail, setProfileEmail] = useState(user?.email || "");
  const [profileMobile, setProfileMobile] = useState(user?.mobile || "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const updateProfile = useMutation({
    mutationFn: () =>
      apiFetch("/customers/profile", {
        method: "PATCH",
        body: JSON.stringify({
          full_name: profileName.trim(),
          email: profileEmail.trim() || null,
          mobile: profileMobile.trim() || null,
        }),
      }),
    onSuccess: (data: any) => {
      if (user && accessToken && refreshToken) {
        setSession(accessToken, refreshToken, {
          ...user,
          full_name: data.full_name ?? profileName.trim(),
          email: data.email ?? (profileEmail.trim() || null),
          mobile: data.mobile ?? (profileMobile.trim() || null),
        });
      }
      showToast("Profile updated successfully.", "success");
    },
    onError: (err: any) => showToast(err.message || "Failed to update profile", "error"),
  });

  const changePassword = useMutation({
    mutationFn: () =>
      apiFetch("/auth/change-password", {
        method: "POST",
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      }),
    onSuccess: (data: any) => {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      showToast(data?.message || "Password changed successfully.", "success");
    },
    onError: (err: any) => showToast(err.message || "Failed to change password", "error"),
  });

  const [ticketSubject, setTicketSubject] = useState("");
  const [ticketMessage, setTicketMessage] = useState("");

  const { data: ticketsData, refetch: refetchTickets } = useQuery({
    queryKey: ["my-support-tickets"],
    queryFn: () => apiFetch("/support/tickets"),
    enabled: Boolean(user && accessToken && activeTab === "contact"),
  });

  const { data: myNotifsData, refetch: refetchMyNotifs } = useQuery({
    queryKey: ["my-notifications"],
    queryFn: () => apiFetch("/notifications/me?limit=50"),
    enabled: Boolean(user && accessToken),
    refetchInterval: 30_000,
  });

  const markMyNotifRead = useMutation({
    mutationFn: (id: number) => apiFetch(`/notifications/${id}/read`, { method: "PATCH" }),
    onSuccess: () => refetchMyNotifs(),
  });

  const markAllMyNotifsRead = useMutation({
    mutationFn: () => apiFetch("/notifications/read-all", { method: "POST" }),
    onSuccess: () => {
      showToast("All notifications marked as read", "success");
      refetchMyNotifs();
    },
  });

  const createTicket = useMutation({
    mutationFn: () =>
      apiFetch("/support/tickets", {
        method: "POST",
        body: JSON.stringify({ subject: ticketSubject.trim(), message: ticketMessage.trim() }),
      }),
    onSuccess: () => {
      setTicketSubject("");
      setTicketMessage("");
      refetchTickets();
      showToast("Support ticket submitted! Our team will respond shortly.", "success");
    },
    onError: (err: any) => showToast(err.message || "Could not submit ticket", "error"),
  });

  const downloadInvoicePdf = async (orderId: number, orderNumber: string) => {
    try {
      const res = await fetch(`${API_BASE}/orders/${orderId}/invoice/pdf`, {
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      });
      if (!res.ok) throw new Error("Unable to download invoice PDF.");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Invoice-${orderNumber}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      showToast(err.message || "Invoice download failed", "error");
    }
  };

  const [editingAddress, setEditingAddress] = useState<Address | null>(null);
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [addressForm, setAddressForm] = useState<AddressFormValues>(emptyAddress);

  // Order cancellation dialog state
  const [cancelTargetOrder, setCancelTargetOrder] = useState<any>(null);
  const [cancelReason, setCancelReason] = useState(CANCELLATION_REASONS[0]);
  const [cancelNote, setCancelNote] = useState("");

  const {
    data: ordersData,
    isLoading: ordersLoading,
    isError: ordersError,
    error: ordersErrorValue,
    refetch: refetchOrders,
  } = useQuery({
    queryKey: ["my-orders"],
    queryFn: () => apiFetch("/orders"),
    enabled: !!user && (activeTab === "overview" || activeTab === "orders"),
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
    enabled: !!user && (activeTab === "overview" || activeTab === "wishlist"),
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
    enabled: !!user && (activeTab === "overview" || activeTab === "addresses"),
  });

  const { data: storeSettings } = useQuery({
    queryKey: ["public-settings"],
    queryFn: () => apiFetch("/settings"),
    enabled: !!user && (activeTab === "overview" || activeTab === "contact"),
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
      showToast("Address saved", "success");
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
    mutationFn: ({ id, reason, note }: { id: number; reason: string; note?: string }) =>
      apiFetch(`/orders/${id}/cancel`, {
        method: "POST",
        body: JSON.stringify({ reason, note }),
      }),
    onSuccess: (data: any) => {
      qc.invalidateQueries({ queryKey: ["my-orders"] });
      setCancelTargetOrder(null);
      setCancelNote("");
      showToast(data?.message || "Order cancelled successfully.", "success");
    },
    onError: (err: any) => showToast(err.message || "Unable to cancel order", "error"),
  });

  const removeWishlist = useMutation({
    mutationFn: (productId: number) =>
      apiFetch(`/customers/wishlist/${productId}`, { method: "DELETE" }),
    onSuccess: (data: any) => {
      qc.setQueryData(["wishlist"], data);
      qc.invalidateQueries({ queryKey: ["wishlist"] });
      showToast("Removed from Wishlist", "success");
    },
    onError: (err: any) => showToast(err.message || "Could not remove item", "error"),
  });

  const moveWishlistToCart = useMutation({
    mutationFn: async (item: any) => {
      await apiFetch("/cart/items", {
        method: "POST",
        body: JSON.stringify({
          product_id: item.product_id || item.id,
          variant_id: item.variants?.[0]?.id,
          quantity: 1,
        }),
      });
      return apiFetch(`/customers/wishlist/${item.product_id || item.id}`, {
        method: "DELETE",
      });
    },
    onSuccess: (data: any) => {
      qc.setQueryData(["wishlist"], data);
      qc.invalidateQueries({ queryKey: ["wishlist"] });
      qc.invalidateQueries({ queryKey: ["cart"] });
      showToast("Moved to Shopping Cart", "success");
    },
    onError: (err: any) => showToast(err.message || "Could not move to cart", "error"),
  });

  const addWishlistToCart = useMutation({
    mutationFn: (item: any) =>
      apiFetch("/cart/items", {
        method: "POST",
        body: JSON.stringify({
          product_id: item.product_id || item.id,
          variant_id: item.variants?.[0]?.id,
          quantity: 1,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["cart"] });
      showToast("Added to Shopping Cart", "success");
    },
    onError: (err: any) => showToast(err.message || "Could not add to cart", "error"),
  });

  const handleSignOut = async () => {
    try {
      await apiFetch("/auth/logout", { method: "POST" });
    } catch {
      // ignore network error on logout
    }
    clearSession();
    qc.removeQueries({ queryKey: ["wishlist"] });
    qc.removeQueries({ queryKey: ["my-orders"] });
    router.push("/");
  };

  const addressActionError = deleteAddress.error ?? setDefaultAddress.error;
  const openTab = (tab: string) => router.push(tab === "overview" ? "/account" : `/account?tab=${tab}`);

  if (!user) {
    return (
      <div className="mx-auto max-w-lg px-4 py-14 text-center">
        <Card className="space-y-4 p-8">
          <ShoppingBag className="mx-auto h-12 w-12 text-brand-primary" />
          <h1 className="text-xl font-bold text-brand-navy">Sign in to view your account</h1>
          <p className="text-sm text-brand-muted">Access your orders, saved wishlist, and delivery addresses.</p>
          <Link href="/auth"><Button>Sign In / Register</Button></Link>
        </Card>
      </div>
    );
  }

  const allOrders = ordersData?.orders || [];
  const pendingOrdersCount = allOrders.filter((o: any) =>
    ["pending", "confirmed", "processing", "packed", "shipped", "out_for_delivery"].includes(o.order_status)
  ).length;
  const completedOrdersCount = allOrders.filter((o: any) => o.order_status === "delivered").length;
  const wishlistCount = (wishlistData?.items || []).length;

  if (activeTab === "overview") {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8 space-y-8">
        {/* Clean Welcome Header */}
        <div className="rounded-2xl bg-gradient-to-r from-brand-navy to-brand-primary p-6 sm:p-8 text-white shadow-card flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-blue-200">Customer Dashboard</p>
            <h1 className="mt-1 text-2xl sm:text-3xl font-extrabold">
              Welcome back, {user.full_name}
            </h1>
            <p className="mt-1 text-sm text-blue-100">
              {user.email || user.mobile} • Manage your orders, saved wishlist &amp; delivery addresses
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={handleSignOut}
            className="bg-white text-brand-navy border-white hover:bg-blue-50"
          >
            <LogOut className="h-4 w-4" /> Sign out
          </Button>
        </div>

        {/* 4 Aligned Account KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <button type="button" onClick={() => openTab("orders")} className="text-left">
            <Card className="p-5 hover:shadow-md transition-shadow border border-slate-200/80 h-full">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-brand-muted uppercase">Total Orders</span>
                <Package className="w-5 h-5 text-brand-primary" />
              </div>
              <div className="mt-2 text-3xl font-extrabold text-brand-navy">{allOrders.length}</div>
              <div className="mt-1 text-xs text-brand-primary font-medium">View order history &rarr;</div>
            </Card>
          </button>

          <button type="button" onClick={() => openTab("orders")} className="text-left">
            <Card className="p-5 hover:shadow-md transition-shadow border border-slate-200/80 h-full">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-brand-muted uppercase">Pending Orders</span>
                <Clock className="w-5 h-5 text-amber-500" />
              </div>
              <div className="mt-2 text-3xl font-extrabold text-brand-navy">{pendingOrdersCount}</div>
              <div className="mt-1 text-xs text-brand-muted">Active &amp; in progress</div>
            </Card>
          </button>

          <button type="button" onClick={() => openTab("orders")} className="text-left">
            <Card className="p-5 hover:shadow-md transition-shadow border border-slate-200/80 h-full">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-brand-muted uppercase">Completed</span>
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              </div>
              <div className="mt-2 text-3xl font-extrabold text-brand-navy">{completedOrdersCount}</div>
              <div className="mt-1 text-xs text-brand-muted">Delivered orders</div>
            </Card>
          </button>

          <button type="button" onClick={() => openTab("wishlist")} className="text-left">
            <Card className="p-5 hover:shadow-md transition-shadow border border-slate-200/80 h-full">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-brand-muted uppercase">Saved Wishlist</span>
                <Heart className="w-5 h-5 text-pink-600" />
              </div>
              <div className="mt-2 text-3xl font-extrabold text-brand-navy">{wishlistCount}</div>
              <div className="mt-1 text-xs text-brand-primary font-medium">View saved items &rarr;</div>
            </Card>
          </button>
        </div>

        {/* Recent Orders + Account Summary Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Card className="lg:col-span-7 p-6 space-y-4 border border-slate-200/80">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-brand-navy">Recent Orders</h2>
              <button type="button" onClick={() => openTab("orders")} className="text-xs font-bold text-brand-primary hover:underline">
                View all ({allOrders.length})
              </button>
            </div>
            {allOrders.length === 0 ? (
              <div className="py-6 text-center text-sm text-brand-muted">
                No orders placed yet. <Link href="/products" className="text-brand-primary font-semibold underline">Start shopping</Link>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {allOrders.slice(0, 3).map((order: any) => (
                  <div key={order.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-sm text-brand-navy">{order.order_number}</div>
                      <div className="text-xs text-brand-muted">
                        {new Date(order.created_at).toLocaleDateString("en-IN")} · {order.item_count || order.items?.length || 1} item(s)
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-brand-navy">₹{Number(order.total_amount).toLocaleString("en-IN")}</span>
                      <Badge tone={order.order_status === "cancelled" ? "red" : order.order_status === "delivered" ? "green" : "blue"}>
                        {order.order_status}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="lg:col-span-5 p-6 space-y-4 border border-slate-200/80 bg-slate-50/70">
            <h2 className="text-lg font-bold text-brand-navy">Account &amp; Support Summary</h2>
            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-brand-muted">Full Name</span>
                <span className="font-semibold text-brand-navy">{user.full_name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-brand-muted">Email</span>
                <span className="font-semibold text-brand-navy">{user.email || "Not set"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-brand-muted">Saved Addresses</span>
                <span className="font-semibold text-brand-navy">{Array.isArray(addresses) ? addresses.length : 0}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-brand-muted">Store Support</span>
                <span className="font-semibold text-brand-navy">{storeSettings?.contact_number || "Available in Contact tab"}</span>
              </div>
            </div>
            <div className="pt-2 flex gap-2">
              <Button size="sm" variant="outline" onClick={() => openTab("addresses")} className="flex-1">Manage Addresses</Button>
              <Button size="sm" variant="outline" onClick={() => openTab("contact")} className="flex-1">Support</Button>
            </div>
          </Card>
        </div>

        {/* Clean Quick Account Navigation */}
        <div>
          <h2 className="text-lg font-bold text-brand-navy mb-4">Quick Actions</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {accountTiles.map(({ title, description, icon: Icon, tab, href, color }) => {
              const tile = (
                <>
                  <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${color}`}>
                    <Icon className="h-6 w-6" strokeWidth={1.8} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-base font-bold text-slate-900">{title}</span>
                    <span className="mt-0.5 block text-xs leading-5 text-slate-600">{description}</span>
                  </span>
                </>
              );
              const className = "flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 transition hover:border-blue-200 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-primary";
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
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <button
        type="button"
        onClick={() => openTab("overview")}
        className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-brand-primary hover:underline"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Dashboard
      </button>

      {activeTab === "addresses" && (
        <>
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-3xl font-bold text-slate-900">Your Addresses</h1>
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
                  <input required maxLength={6} value={addressForm.pin_code} onChange={(e) => setAddressForm({ ...addressForm, pin_code: e.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal" autoComplete="postal-code" />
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
        <div className="space-y-6">
          <div>
            <h1 className="text-3xl font-bold text-slate-900">Login &amp; Security</h1>
            <p className="mt-1 text-sm text-slate-600">
              Update your personal details or change your account password.
            </p>
          </div>

          <Card className="p-5 sm:p-6 space-y-4">
            <h2 className="text-lg font-bold text-brand-navy">Profile Details</h2>
            <form
              className="grid grid-cols-1 sm:grid-cols-2 gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (!profileName.trim()) {
                  showToast("Full name is required.", "error");
                  return;
                }
                updateProfile.mutate();
              }}
            >
              <label className="text-sm font-medium text-slate-700 sm:col-span-2">
                Full Name
                <input
                  required
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-normal"
                />
              </label>
              <label className="text-sm font-medium text-slate-700">
                Email Address
                <input
                  type="email"
                  value={profileEmail}
                  onChange={(e) => setProfileEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-normal"
                />
              </label>
              <label className="text-sm font-medium text-slate-700">
                Mobile Number
                <input
                  type="tel"
                  value={profileMobile}
                  onChange={(e) => setProfileMobile(e.target.value)}
                  placeholder="10-digit mobile number"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-normal"
                />
              </label>
              <div className="sm:col-span-2 flex items-center gap-3 pt-1">
                <Button type="submit" disabled={updateProfile.isPending}>
                  {updateProfile.isPending ? "Saving..." : "Save Profile Changes"}
                </Button>
              </div>
            </form>
          </Card>

          <Card className="p-5 sm:p-6 space-y-4">
            <h2 className="text-lg font-bold text-brand-navy">Change Password</h2>
            <form
              className="grid grid-cols-1 sm:grid-cols-3 gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (newPassword.length < 8) {
                  showToast("New password must be at least 8 characters.", "error");
                  return;
                }
                if (newPassword !== confirmPassword) {
                  showToast("New password and confirm password do not match.", "error");
                  return;
                }
                changePassword.mutate();
              }}
            >
              <label className="text-sm font-medium text-slate-700">
                Current Password
                <input
                  required
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  autoComplete="current-password"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-normal"
                />
              </label>
              <label className="text-sm font-medium text-slate-700">
                New Password (min 8 chars)
                <input
                  required
                  minLength={8}
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  autoComplete="new-password"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-normal"
                />
              </label>
              <label className="text-sm font-medium text-slate-700">
                Confirm New Password
                <input
                  required
                  minLength={8}
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-normal"
                />
              </label>
              <div className="sm:col-span-3 flex items-center gap-3 pt-1">
                <Button type="submit" disabled={changePassword.isPending}>
                  {changePassword.isPending ? "Updating Password..." : "Update Password"}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {activeTab === "notifications" && (
        <Card className="p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-brand-navy flex items-center gap-2">
                <Bell className="w-5 h-5 text-brand-primary" /> Order Notifications
                {(myNotifsData?.unread_count || 0) > 0 && (
                  <Badge tone="blue">{myNotifsData.unread_count} Unread</Badge>
                )}
              </h2>
              <p className="text-xs text-brand-muted">Order confirmations, payment updates, dispatch &amp; delivery alerts</p>
            </div>
            {(myNotifsData?.unread_count || 0) > 0 && (
              <Button size="sm" variant="outline" onClick={() => markAllMyNotifsRead.mutate()}>
                <Check className="w-3.5 h-3.5" /> Mark All Read
              </Button>
            )}
          </div>
          {(myNotifsData?.notifications || []).length === 0 ? (
            <EmptyState
              title="No notifications yet"
              description="When you place an order or its status changes, updates will appear here."
            />
          ) : (
            <div className="space-y-2.5">
              {(myNotifsData?.notifications || []).map((n: any) => (
                <div
                  key={n.id}
                  className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    !n.is_read ? "bg-blue-50/50 border-blue-200" : "bg-white border-slate-200"
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-brand-navy">{n.title}</span>
                      {!n.is_read && <Badge tone="amber">New</Badge>}
                    </div>
                    <p className="text-xs text-brand-muted leading-relaxed">{n.message}</p>
                    <div className="text-[11px] text-slate-400">
                      {n.created_at ? new Date(n.created_at).toLocaleString("en-IN") : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {n.order_id && (
                      <Link href="/account?tab=orders">
                        <Button size="sm" variant="outline">View Order</Button>
                      </Link>
                    )}
                    {!n.is_read && (
                      <Button size="sm" variant="outline" onClick={() => markMyNotifRead.mutate(n.id)}>
                        <Check className="w-3.5 h-3.5" /> Read
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {activeTab === "contact" && (
        <>
          <h1 className="mb-6 text-3xl font-bold text-slate-900">Contact Support</h1>
          <Card className="space-y-4 p-5 sm:p-6">
            <p className="text-slate-600">For help with an order, printing job, or delivery area, contact Adhya Fancy Store:</p>
            <p className="text-slate-900 font-medium">Phone: {storeSettings?.contact_number || "Contact details configurable in Admin Settings"}</p>
            {storeSettings?.whatsapp_number && <p className="text-slate-900 font-medium">WhatsApp: {storeSettings.whatsapp_number}</p>}
            {storeSettings?.business_email && <p className="text-slate-900 font-medium">Email: {storeSettings.business_email}</p>}
          </Card>
        </>
      )}

      {activeTab === "orders" && (
        <>
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-3xl font-bold text-slate-900">Your Orders</h1>
            <Link href="/products"><Button size="sm" variant="outline">Continue shopping</Button></Link>
          </div>
          {ordersLoading ? <LoadingState label="Loading your orders..." /> : null}
          {ordersError ? <ErrorState message={ordersErrorValue instanceof Error ? ordersErrorValue.message : "Unable to load your orders."} onRetry={() => refetchOrders()} /> : null}
          {!ordersLoading && !ordersError && allOrders.length === 0 ? (
            <EmptyState title="No orders placed yet" description="Your order history and tracking updates will appear here." action={<Link href="/products"><Button size="sm">Start Shopping</Button></Link>} />
          ) : null}
          <div className="space-y-4">
            {allOrders.map((order: any) => {
              const canCancel = ["pending", "confirmed", "processing"].includes(order.order_status);
              return (
                <Card key={order.id} className="p-5 space-y-3 border border-slate-200/80">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-slate-900">{order.order_number}</span>
                      <span className="ml-3 text-xs text-slate-500">{new Date(order.created_at).toLocaleDateString("en-IN")}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={order.order_status === "cancelled" ? "red" : order.order_status === "delivered" ? "green" : "blue"}>
                        {order.order_status}
                      </Badge>
                      <Badge tone={order.payment_status === "paid" ? "green" : "amber"}>
                        Payment: {order.payment_status}
                      </Badge>
                      {order.order_status === "cancelled" && order.refund_status === "initiated" && (
                        <Badge tone="green">Refund Initiated</Badge>
                      )}
                    </div>
                  </div>

                  <div className="text-sm text-slate-600">
                    {order.items?.length || order.item_count || 1} item(s) · Total:{" "}
                    <strong className="text-slate-900">₹{Number(order.total_amount).toLocaleString("en-IN")}</strong>
                    {order.fulfilment_type === "store_pickup" ? " · Store Pickup" : " · Home Delivery"}
                  </div>

                  {order.cancellation_reason && (
                    <div className="text-xs text-red-700 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
                      Cancelled: <strong>{order.cancellation_reason}</strong>
                      {order.cancellation_note ? ` — ${order.cancellation_note}` : ""}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => downloadInvoicePdf(order.id, order.order_number)}
                    >
                      Download Invoice PDF
                    </Button>
                    {canCancel && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setCancelTargetOrder(order);
                          setCancelReason(CANCELLATION_REASONS[0]);
                          setCancelNote("");
                        }}
                        className="border-red-200 text-red-700 hover:bg-red-50"
                      >
                        Cancel Order
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Order Cancellation Confirmation Modal */}
          {cancelTargetOrder && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
              <Card className="w-full max-w-md p-6 space-y-4 shadow-elevated">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-bold text-brand-navy">
                    Cancel Order {cancelTargetOrder.order_number}?
                  </h2>
                  <button
                    type="button"
                    aria-label="Close cancellation dialog"
                    onClick={() => setCancelTargetOrder(null)}
                    className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-xs text-brand-muted">
                  Please select a reason for cancelling this order. Eligible online payments will be refunded automatically.
                </p>
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-brand-navy mb-1">
                      Cancellation Reason
                    </label>
                    <select
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white"
                    >
                      {CANCELLATION_REASONS.map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-brand-navy mb-1">
                      Additional Details (Optional)
                    </label>
                    <textarea
                      rows={2}
                      value={cancelNote}
                      onChange={(e) => setCancelNote(e.target.value)}
                      placeholder="Any additional note..."
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setCancelTargetOrder(null)}
                  >
                    Keep Order
                  </Button>
                  <Button
                    type="button"
                    disabled={cancelOrder.isPending}
                    onClick={() =>
                      cancelOrder.mutate({
                        id: cancelTargetOrder.id,
                        reason: cancelReason,
                        note: cancelNote.trim() || undefined,
                      })
                    }
                    className="bg-red-600 hover:bg-red-700 text-white"
                  >
                    {cancelOrder.isPending ? "Cancelling..." : "Confirm Cancellation"}
                  </Button>
                </div>
              </Card>
            </div>
          )}
        </>
      )}

      {activeTab === "wishlist" && (
        <>
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-3xl font-bold text-slate-900">Saved Wishlist ({wishlistCount})</h1>
            <Link href="/products"><Button size="sm" variant="outline">Browse More</Button></Link>
          </div>
          {wishlistLoading ? <LoadingState label="Loading your wishlist..." /> : null}
          {wishlistError ? <ErrorState message={wishlistErrorValue instanceof Error ? wishlistErrorValue.message : "Unable to load your wishlist."} onRetry={() => refetchWishlist()} /> : null}
          {!wishlistLoading && !wishlistError && (wishlistData?.items || []).length === 0 ? (
            <EmptyState title="Your wishlist is empty" description="Save products you like and they’ll be waiting here." action={<Link href="/products"><Button size="sm">Browse Products</Button></Link>} />
          ) : null}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {(wishlistData?.items || []).map((item: any) => (
              <Card key={item.id} className="p-4 flex gap-4 items-center border border-slate-200/80">
                <Link href={`/products/${item.slug}`} className="w-24 h-24 rounded-xl overflow-hidden bg-slate-50 border border-slate-100 shrink-0">
                  <ProductVisual
                    imageUrl={item.image_url}
                    productName={item.name}
                    brandName={item.brand_name}
                    categoryName={item.category_name}
                    showLabel={false}
                  />
                </Link>
                <div className="flex-1 min-w-0 space-y-1.5">
                  <Link href={`/products/${item.slug}`} className="font-bold text-sm text-brand-navy hover:text-brand-primary line-clamp-2 block">
                    {item.name}
                  </Link>
                  <div className="flex items-center gap-2 flex-wrap">
                    {Number(item.selling_price) > 0 ? (
                      <span className="font-extrabold text-base text-brand-navy">
                        ₹{Number(item.selling_price).toLocaleString("en-IN")}
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-amber-700">Price Unavailable</span>
                    )}
                    <Badge tone={item.in_stock ? "green" : "blue"}>
                      {item.in_stock ? "In Stock" : "Store & Delivery"}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {Number(item.selling_price) > 0 && (
                      <>
                        <Button
                          size="sm"
                          disabled={moveWishlistToCart.isPending}
                          onClick={() => moveWishlistToCart.mutate(item)}
                        >
                          <ShoppingCart className="w-3.5 h-3.5" /> Move to Cart
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={addWishlistToCart.isPending}
                          onClick={() => addWishlistToCart.mutate(item)}
                        >
                          Add to Cart
                        </Button>
                      </>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={removeWishlist.isPending}
                      onClick={() => removeWishlist.mutate(item.product_id || item.id)}
                      aria-label={`Remove ${item.name} from wishlist`}
                      className="text-red-600 border-red-200 hover:bg-red-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </>
      )}

      {activeTab === "notifications" && (
        <Card className="p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-brand-navy flex items-center gap-2">
                <Bell className="w-5 h-5 text-brand-primary" /> Order Notifications
                {(myNotifsData?.unread_count || 0) > 0 && (
                  <Badge tone="blue">{myNotifsData.unread_count} Unread</Badge>
                )}
              </h2>
              <p className="text-xs text-brand-muted">Order confirmations, payment updates, dispatch &amp; delivery alerts</p>
            </div>
            {(myNotifsData?.unread_count || 0) > 0 && (
              <Button size="sm" variant="outline" onClick={() => markAllMyNotifsRead.mutate()}>
                <Check className="w-3.5 h-3.5" /> Mark All Read
              </Button>
            )}
          </div>
          {(myNotifsData?.notifications || []).length === 0 ? (
            <EmptyState
              title="No notifications yet"
              description="When you place an order or its status changes, updates will appear here."
            />
          ) : (
            <div className="space-y-2.5">
              {(myNotifsData?.notifications || []).map((n: any) => (
                <div
                  key={n.id}
                  className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    !n.is_read ? "bg-blue-50/50 border-blue-200" : "bg-white border-slate-200"
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-brand-navy">{n.title}</span>
                      {!n.is_read && <Badge tone="amber">New</Badge>}
                    </div>
                    <p className="text-xs text-brand-muted leading-relaxed">{n.message}</p>
                    <div className="text-[11px] text-slate-400">
                      {n.created_at ? new Date(n.created_at).toLocaleString("en-IN") : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {n.order_id && (
                      <Link href="/account?tab=orders">
                        <Button size="sm" variant="outline">View Order</Button>
                      </Link>
                    )}
                    {!n.is_read && (
                      <Button size="sm" variant="outline" onClick={() => markMyNotifRead.mutate(n.id)}>
                        <Check className="w-3.5 h-3.5" /> Read
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {activeTab === "contact" && (
        <div className="space-y-6">
          <div>
            <h1 className="text-3xl font-bold text-slate-900">Customer Support Tickets</h1>
            <p className="mt-1 text-sm text-slate-600">
              Raise an issue or track your support requests with ADHYA FANCY GENERAL STORE.
            </p>
          </div>
          <Card className="p-6 space-y-4">
            <h2 className="text-lg font-bold text-brand-navy">Create New Support Ticket</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!ticketSubject.trim() || !ticketMessage.trim()) return;
                createTicket.mutate();
              }}
              className="space-y-3"
            >
              <input
                required
                placeholder="Subject (e.g., Order delivery query, Product inquiry)"
                value={ticketSubject}
                onChange={(e) => setTicketSubject(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
              />
              <textarea
                required
                rows={3}
                placeholder="Describe how we can help..."
                value={ticketMessage}
                onChange={(e) => setTicketMessage(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
              />
              <Button type="submit" disabled={createTicket.isPending}>
                {createTicket.isPending ? "Submitting..." : "Submit Support Ticket"}
              </Button>
            </form>
          </Card>

          <Card className="p-6 space-y-3">
            <h2 className="text-lg font-bold text-brand-navy">My Support Tickets</h2>
            {(ticketsData?.tickets || []).length === 0 ? (
              <p className="text-sm text-brand-muted">No support tickets submitted yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {(ticketsData?.tickets || []).map((t: any) => (
                  <div key={t.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-sm text-brand-navy">{t.subject}</div>
                      <div className="text-xs text-brand-muted mt-0.5">{t.message}</div>
                    </div>
                    <Badge tone={t.status === "resolved" || t.status === "closed" ? "green" : "blue"}>
                      {t.status}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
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
