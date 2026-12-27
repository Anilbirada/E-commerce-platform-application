"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, Bell, Boxes, ClipboardList, Printer, Settings, Shield, Plus, Database, Download, RotateCcw, Check, MapPin, Trash2, CreditCard, Users, QrCode, XCircle, Search } from "lucide-react";
import { apiFetch, API_BASE } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { Badge, Button, Card, ErrorState, LoadingState } from "@/components/ui/DesignSystem";
import { AdminSidebar, AdminTab } from "@/components/admin/AdminSidebar";
import { ExecutiveDashboard } from "@/components/admin/ExecutiveDashboard";

const TabLoader = () => <LoadingState label="Loading module..." />;

const OrderItemFulfilmentCard = dynamic(
  () => import("@/components/admin/EnterpriseModules").then((m) => m.OrderItemFulfilmentCard),
  { ssr: false }
);
const InvoicesPanel = dynamic(
  () => import("@/components/admin/EnterpriseModules").then((m) => m.InvoicesPanel),
  { ssr: false, loading: TabLoader }
);
const PricingManagerPanel = dynamic(
  () => import("@/components/admin/EnterpriseModules").then((m) => m.PricingManagerPanel),
  { ssr: false, loading: TabLoader }
);
const BulkInventoryPanel = dynamic(
  () => import("@/components/admin/EnterpriseModules").then((m) => m.BulkInventoryPanel),
  { ssr: false, loading: TabLoader }
);
const CouponsPanel = dynamic(
  () => import("@/components/admin/EnterpriseModules").then((m) => m.CouponsPanel),
  { ssr: false, loading: TabLoader }
);
const SuppliersAndBrandsPanel = dynamic(
  () => import("@/components/admin/EnterpriseModules").then((m) => m.SuppliersAndBrandsPanel),
  { ssr: false, loading: TabLoader }
);
const ReportsAndHealthPanel = dynamic(
  () => import("@/components/admin/EnterpriseModules").then((m) => m.ReportsAndHealthPanel),
  { ssr: false, loading: TabLoader }
);
const ProductManager = dynamic(
  () => import("@/components/admin/ProductManager").then((m) => m.ProductManager),
  { ssr: false, loading: TabLoader }
);
const BrandManagerPanel = dynamic(
  () => import("@/components/admin/BrandAndCategoryManagers").then((m) => m.BrandManagerPanel),
  { ssr: false, loading: TabLoader }
);
const CategorySubcategoryManagerPanel = dynamic(
  () => import("@/components/admin/BrandAndCategoryManagers").then((m) => m.CategorySubcategoryManagerPanel),
  { ssr: false, loading: TabLoader }
);
const DeliveryPolicyAndZonesPanel = dynamic(
  () => import("@/components/admin/BrandAndCategoryManagers").then((m) => m.DeliveryPolicyAndZonesPanel),
  { ssr: false, loading: TabLoader }
);
const BengaluruPincodeMappingsPanel = dynamic(
  () => import("@/components/admin/BengaluruPincodeMappingsPanel").then((m) => m.BengaluruPincodeMappingsPanel),
  { ssr: false, loading: TabLoader }
);
const StoreSettingsManager = dynamic(
  () => import("@/components/admin/StoreSettingsManager").then((m) => m.StoreSettingsManager),
  { ssr: false, loading: TabLoader }
);
const AdminAiAssistantWidget = dynamic(
  () => import("@/components/admin/AdminAiAssistantWidget").then((m) => m.AdminAiAssistantWidget),
  { ssr: false }
);
const AiPricingProfitManager = dynamic(
  () => import("@/components/admin/AiPricingProfitManager").then((m) => m.AiPricingProfitManager),
  { ssr: false, loading: TabLoader }
);
const AdminLiveNotificationPopup = dynamic(
  () => import("@/components/admin/AdminNotificationsCenter").then((m) => m.AdminLiveNotificationPopup),
  { ssr: false }
);
const AdminNotificationsDashboard = dynamic(
  () => import("@/components/admin/AdminNotificationsCenter").then((m) => m.AdminNotificationsDashboard),
  { ssr: false, loading: TabLoader }
);
const AdminTrendingPanel = dynamic(
  () => import("@/components/admin/AdminTrendingPanel").then((m) => m.AdminTrendingPanel),
  { ssr: false, loading: TabLoader }
);
const AdminHomepagePanel = dynamic(
  () => import("@/components/admin/AdminHomepagePanel").then((m) => m.AdminHomepagePanel),
  { ssr: false, loading: TabLoader }
);

export default function AdminPortalPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const { user, accessToken } = useAuthStore();
  const [hydrated, setHydrated] = useState(false);
  const [tab, setTab] = useState<AdminTab>("dashboard");

  useEffect(() => {
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (hydrated && (!user?.is_staff || !accessToken)) {
      router.replace("/auth?next=/admin");
    }
  }, [hydrated, user, accessToken, router]);
  const [period, setPeriod] = useState("30d");
  const [globalSearch, setGlobalSearch] = useState("");
  const [qrFile, setQrFile] = useState<File | null>(null);
  const [qrMsg, setQrMsg] = useState("");
  const [editingRulePrices, setEditingRulePrices] = useState<Record<number, string>>({});
  const [pinForm, setPinForm] = useState({ pin_code: "", area_name: "", city: "", state: "Karnataka", base_charge: "40", estimated_days: "1-3 days" });
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<any>(null);
  const [imgProductId, setImgProductId] = useState("");
  const [imgFile, setImgFile] = useState<File | null>(null);
  const [imgPrimary, setImgPrimary] = useState(true);
  const [imgMsg, setImgMsg] = useState("");

  // New Product Form State
  const [prodForm, setProdForm] = useState({
    name: "",
    sku: "",
    category_id: "",
    mrp: "",
    selling_price: "",
    wholesale_price: "",
    initial_stock: "10",
  });

  // Settings Form State
  const [bizForm, setBizForm] = useState({
    store_display_name: "",
    contact_number: "",
    whatsapp_number: "",
    business_email: "",
    physical_address: "",
    gstin: "",
    google_maps_url: "",
  });

  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState("");
  const [orderPaymentFilter, setOrderPaymentFilter] = useState("");
  const [orderDateFrom, setOrderDateFrom] = useState("");
  const [orderDateTo, setOrderDateTo] = useState("");
  const [orderSort, setOrderSort] = useState<"latest" | "oldest">("latest");
  const [orderPage, setOrderPage] = useState(1);
  const [ocrPreview, setOcrPreview] = useState<any>(null);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrMsg, setOcrMsg] = useState("");

  const isAuthorizedAdmin = Boolean(hydrated && user?.is_staff && accessToken);

  const { data: dash, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["admin-dashboard"],
    queryFn: () => apiFetch("/admin/dashboard"),
    enabled: isAuthorizedAdmin,
  });

  const { data: analyticsData, refetch: refetchAnalytics } = useQuery({
    queryKey: ["admin-analytics", period],
    queryFn: () => apiFetch(`/admin/analytics?period=${period}`),
    enabled: isAuthorizedAdmin,
  });

  const { data: catsData } = useQuery({
    queryKey: ["categories"],
    queryFn: () => apiFetch("/categories"),
  });

  const { data: invData } = useQuery({
    queryKey: ["admin-inventory"],
    queryFn: () => apiFetch("/inventory"),
    enabled: !!user?.is_staff && tab === "inventory",
  });

  const orderQueryParams = new URLSearchParams();
  if (orderSearch.trim()) orderQueryParams.set("q", orderSearch.trim());
  if (orderStatusFilter) orderQueryParams.set("status_filter", orderStatusFilter);
  if (orderPaymentFilter) orderQueryParams.set("payment_status", orderPaymentFilter);
  if (orderDateFrom) orderQueryParams.set("date_from", orderDateFrom);
  if (orderDateTo) orderQueryParams.set("date_to", orderDateTo);
  orderQueryParams.set("sort", orderSort);
  orderQueryParams.set("page", String(orderPage));
  orderQueryParams.set("page_size", "20");

  const { data: ordersData } = useQuery({
    queryKey: [
      "admin-orders",
      orderSearch,
      orderStatusFilter,
      orderPaymentFilter,
      orderDateFrom,
      orderDateTo,
      orderSort,
      orderPage,
    ],
    queryFn: () => apiFetch(`/admin/orders?${orderQueryParams.toString()}`),
    enabled: !!user?.is_staff && tab === "orders",
  });

  const { data: printData } = useQuery({
    queryKey: ["admin-printing"],
    queryFn: () => apiFetch("/printing/staff/orders"),
    enabled: !!user?.is_staff && tab === "printing",
  });

  const { data: cmProducts } = useQuery({
    queryKey: ["cm-products"],
    queryFn: () => apiFetch("/catalogue-manager/products"),
    enabled: !!user?.is_staff && tab === "catalogue",
  });

  const { data: cmBatches } = useQuery({
    queryKey: ["cm-batches"],
    queryFn: () => apiFetch("/catalogue-manager/batches"),
    enabled: !!user?.is_staff && tab === "catalogue",
  });

  const { data: deliveryAreas } = useQuery({
    queryKey: ["admin-delivery-areas"],
    queryFn: () => apiFetch("/delivery/areas"),
    enabled: !!user?.is_staff && tab === "delivery",
  });

  const { data: paymentsData } = useQuery({
    queryKey: ["admin-payments"],
    queryFn: () => apiFetch("/admin/payments"),
    enabled: !!user?.is_staff && tab === "payments",
  });

  const { data: refundsData } = useQuery({
    queryKey: ["admin-refunds"],
    queryFn: () => apiFetch("/admin/refunds"),
    enabled: !!user?.is_staff && tab === "payments",
  });

  const { data: customersData } = useQuery({
    queryKey: ["admin-customers"],
    queryFn: () => apiFetch("/admin/customers"),
    enabled: !!user?.is_staff && tab === "customers",
  });

  const { data: printRulesData } = useQuery({
    queryKey: ["admin-print-rules"],
    queryFn: () => apiFetch("/printing/admin/price-rules"),
    enabled: !!user?.is_staff && tab === "printing",
  });

  const { data: pubSettings } = useQuery({
    queryKey: ["public-settings"],
    queryFn: () => apiFetch("/settings"),
  });

  const verifyUpiPayment = useMutation({
    mutationFn: ({ id, decision, notes }: { id: number; decision: "approve" | "reject"; notes?: string }) =>
      apiFetch(`/admin/payments/${id}/verify-upi`, {
        method: "POST",
        body: JSON.stringify({ decision, notes }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-payments"] });
      qc.invalidateQueries({ queryKey: ["admin-dashboard"] });
      qc.invalidateQueries({ queryKey: ["admin-orders"] });
    },
  });

  const processRefund = useMutation({
    mutationFn: ({ id, decision }: { id: number; decision: "process" | "reject" }) =>
      apiFetch(`/admin/refunds/${id}/process`, {
        method: "POST",
        body: JSON.stringify({ decision }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-refunds"] });
      qc.invalidateQueries({ queryKey: ["admin-orders"] });
    },
  });

  const updateCustomerClass = useMutation({
    mutationFn: ({ id, customer_type }: { id: number; customer_type: string }) =>
      apiFetch(`/admin/customers/${id}/classification`, {
        method: "PATCH",
        body: JSON.stringify({ customer_type }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-customers"] }),
  });

  const updatePrintRule = useMutation({
    mutationFn: ({ id, price_per_page }: { id: number; price_per_page: number }) =>
      apiFetch(`/printing/admin/price-rules/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ price_per_page }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-print-rules"] }),
  });

  const handleUpiQrUpload = async () => {
    if (!qrFile) return;
    setQrMsg("Uploading UPI QR...");
    const fd = new FormData();
    fd.append("file", qrFile);
    const res = await fetch(`${API_BASE}/settings/upi-qr`, {
      method: "POST",
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      body: fd,
    });
    const data = await res.json();
    if (res.ok) {
      setQrMsg(`UPI QR uploaded: ${data.upi_qr_image_url}`);
      setQrFile(null);
      qc.invalidateQueries({ queryKey: ["public-settings"] });
    } else {
      setQrMsg(data.detail || "Upload failed");
    }
  };

  const addDeliveryArea = useMutation({
    mutationFn: () =>
      apiFetch("/delivery/areas", {
        method: "POST",
        body: JSON.stringify({
          pin_code: pinForm.pin_code.trim(),
          area_name: pinForm.area_name.trim(),
          city: pinForm.city.trim(),
          state: pinForm.state.trim(),
          base_charge: Number(pinForm.base_charge || 40),
          estimated_days: pinForm.estimated_days.trim(),
        }),
      }),
    onSuccess: () => {
      setPinForm({ pin_code: "", area_name: "", city: "", state: "Karnataka", base_charge: "40", estimated_days: "1-3 days" });
      qc.invalidateQueries({ queryKey: ["admin-delivery-areas"] });
    },
  });

  const removeDeliveryArea = useMutation({
    mutationFn: (pin: string) => apiFetch(`/delivery/areas/${pin}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-delivery-areas"] }),
  });

  const { data: imgDash } = useQuery({
    queryKey: ["cm-image-dashboard"],
    queryFn: () => apiFetch("/catalogue-manager/image-dashboard"),
    enabled: !!user?.is_staff && tab === "catalogue",
  });

  const approveProduct = useMutation({
    mutationFn: (id: number) =>
      apiFetch(`/catalogue-manager/products/${id}/approve`, {
        method: "POST",
        body: JSON.stringify({ publish: true }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["cm-products"] }),
  });

  const rollbackBatch = useMutation({
    mutationFn: (batchId: number) =>
      apiFetch(`/catalogue-manager/import/${batchId}/rollback`, { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["cm-batches"] });
      qc.invalidateQueries({ queryKey: ["cm-products"] });
    },
  });

  const handleCsvUpload = async (commit: boolean) => {
    if (!csvFile) return;
    const fd = new FormData();
    fd.append("file", csvFile);
    const res = await fetch(`${API_BASE}/catalogue-manager/import/csv?commit=${commit}`, {
      method: "POST",
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      body: fd,
    });
    const data = await res.json();
    setImportPreview(data);
    if (commit) {
      qc.invalidateQueries({ queryKey: ["cm-batches"] });
      qc.invalidateQueries({ queryKey: ["cm-products"] });
    }
  };

  const handleImageUpload = async () => {
    if (!imgProductId || !imgFile) return;
    setImgMsg("");
    const fd = new FormData();
    fd.append("file", imgFile);
    const res = await fetch(
      `${API_BASE}/catalogue-manager/products/${imgProductId}/images/upload?is_primary=${imgPrimary}`,
      {
        method: "POST",
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
        body: fd,
      }
    );
    const data = await res.json();
    if (res.ok) {
      setImgMsg(`Uploaded image: ${data.image_url}`);
      setImgFile(null);
      qc.invalidateQueries({ queryKey: ["cm-products"] });
      qc.invalidateQueries({ queryKey: ["products"] });
    } else {
      setImgMsg(data.detail || "Upload failed");
    }
  };

  const createProduct = useMutation({
    mutationFn: () =>
      apiFetch("/products", {
        method: "POST",
        body: JSON.stringify({
          name: prodForm.name,
          sku: prodForm.sku,
          category_id: Number(prodForm.category_id),
          mrp: Number(prodForm.mrp),
          selling_price: Number(prodForm.selling_price),
          wholesale_price: prodForm.wholesale_price ? Number(prodForm.wholesale_price) : undefined,
          variants: [
            {
              sku: prodForm.sku,
              title: "Standard",
              mrp: Number(prodForm.mrp),
              selling_price: Number(prodForm.selling_price),
              initial_stock: Number(prodForm.initial_stock),
            },
          ],
        }),
      }),
    onSuccess: () => {
      setProdForm({ name: "", sku: "", category_id: "", mrp: "", selling_price: "", wholesale_price: "", initial_stock: "10" });
      qc.invalidateQueries({ queryKey: ["admin-dashboard"] });
      qc.invalidateQueries({ queryKey: ["products"] });
      qc.invalidateQueries({ queryKey: ["category-products"] });
      qc.invalidateQueries({ queryKey: ["storefront-bff"] });
      qc.invalidateQueries({ queryKey: ["cm-products"] });
    },
  });

  const updateOrderStatus = useMutation({
    mutationFn: ({ id, order_status }: { id: number; order_status: string }) =>
      apiFetch(`/admin/orders/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ order_status }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-orders"] }),
  });

  const updateSettings = useMutation({
    mutationFn: () =>
      apiFetch("/settings", {
        method: "PATCH",
        body: JSON.stringify(
          Object.fromEntries(Object.entries(bizForm).filter(([, v]) => v.trim() !== ""))
        ),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["public-settings"] }),
  });

  const { data: adminNotifBadge } = useQuery({
    queryKey: ["admin-notifications", "unread", ""],
    queryFn: () => apiFetch("/admin/notifications?filter_type=unread&limit=1"),
    enabled: isAuthorizedAdmin,
    refetchInterval: 20_000,
  });

  if (!hydrated) {
    return (
      <div className="min-h-screen bg-[#F6F8FC] flex items-center justify-center p-6">
        <LoadingState label="Verifying admin session..." />
      </div>
    );
  }

  if (!user?.is_staff || !accessToken) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16 text-center">
        <Card className="p-8 space-y-4">
          <Shield className="w-12 h-12 text-brand-error mx-auto" />
          <h1 className="text-xl font-bold text-brand-navy">Staff Access Required</h1>
          <p className="text-sm text-brand-muted">
            Your administrator session has expired or you are not signed in. Redirecting to Sign In...
          </p>
          <Button onClick={() => router.replace("/auth?next=/admin")}>Sign In as Admin</Button>
        </Card>
      </div>
    );
  }

  const now = new Date();
  const istHour = Number(
    new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      hour12: false,
    }).format(now)
  );
  const greeting =
    istHour < 12 ? "Good Morning" : istHour < 17 ? "Good Afternoon" : "Good Evening";
  const istNow = now.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <div className="min-h-screen bg-[#F6F8FC] flex">
      <AdminSidebar
        activeTab={tab}
        onSelectTab={setTab}
        unreadNotifications={adminNotifBadge?.unread_count || 0}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200/80 px-4 sm:px-8 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-[#102A56] tracking-tight">
              {greeting}, {user.full_name || "Admin"}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Welcome to Adhya Fancy General Store Executive Dashboard · {istNow} IST · Roles: {user.roles?.join(", ")}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setTab("notifications")}
              aria-label="Open Order Notifications"
              className="relative p-2.5 rounded-xl border border-slate-200 bg-white hover:bg-blue-50 text-[#102A56] transition-colors"
            >
              <Bell className="w-4 h-4" />
              {(adminNotifBadge?.unread_count || 0) > 0 && (
                <span className="absolute -top-1.5 -right-1.5 px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold">
                  {adminNotifBadge.unread_count > 99 ? "99+" : adminNotifBadge.unread_count}
                </span>
              )}
            </button>
            <div className="relative flex-1 sm:flex-none min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && globalSearch.trim()) {
                    setTab("catalogue");
                  }
                }}
                placeholder="Search SKU, order, customer..."
                className="pl-9 pr-3.5 py-2 rounded-xl border border-slate-200 bg-[#F6F8FC] text-sm w-full sm:w-64 focus:outline-none focus:border-[#2563EB]"
              />
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 pb-24 lg:pb-8 space-y-6 max-w-[1600px] w-full mx-auto">

      {(tab === "dashboard" || tab === "analytics") && (
        isLoading ? <LoadingState label="Loading executive analytics..." /> :
        error ? <ErrorState message={(error as Error).message} onRetry={() => refetch()} /> : (
          <ExecutiveDashboard
            dash={dash}
            analytics={analyticsData}
            period={period}
            onPeriodChange={setPeriod}
            onRefresh={() => { refetch(); refetchAnalytics(); }}
            onNavigate={setTab}
            isRefreshing={isFetching}
          />
        )
      )}

      {tab === "homepage_cms" && <AdminHomepagePanel />}
      {tab === "trending" && <AdminTrendingPanel />}
      {tab === "invoices" && <InvoicesPanel />}
      {tab === "ai_pricing" && <AiPricingProfitManager />}
      {tab === "pricing" && <PricingManagerPanel />}
      {tab === "coupons" && <CouponsPanel />}
      {tab === "brands" && <BrandManagerPanel />}
      {tab === "categories" && <CategorySubcategoryManagerPanel />}
      {tab === "suppliers" && <SuppliersAndBrandsPanel mode="suppliers" />}
      {(tab === "reports" || tab === "audit" || tab === "health") && <ReportsAndHealthPanel mode={tab} />}
      {(tab === "customized" || tab === "staff" || tab === "wholesale" || tab === "refunds") && (
        <Card className="p-6 space-y-2">
          <h2 className="text-xl font-extrabold text-[#102A56] capitalize">{tab} Management</h2>
          <p className="text-sm text-slate-600">
            {tab === "refunds"
              ? "Manage refund requests and payment reconciliations in the Payments & Refunds section."
              : tab === "wholesale"
              ? "Manage wholesale customers and B2B classifications in Customers & Product Pricing."
              : "Use the corresponding operational module or RBAC API endpoints to manage records."}
          </p>
          <div className="pt-2 flex gap-2">
            {tab === "refunds" && <Button size="sm" onClick={() => setTab("payments")}>Open Payments &amp; Refunds</Button>}
            {tab === "wholesale" && <Button size="sm" onClick={() => setTab("customers")}>Open Customers &amp; B2B</Button>}
          </div>
        </Card>
      )}

      {tab === "catalogue" && (
        <div className="space-y-6">
          {imgDash?.summary && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <Card className="p-4">
                <div className="text-xs text-brand-muted">Total Products</div>
                <div className="text-2xl font-bold text-brand-navy">{imgDash.summary.total_products}</div>
              </Card>
              <Card className="p-4">
                <div className="text-xs text-brand-muted">Images Imported</div>
                <div className="text-2xl font-bold text-brand-primary">{imgDash.summary.total_images_imported}</div>
              </Card>
              <Card className="p-4">
                <div className="text-xs text-brand-muted">Mapped Products</div>
                <div className="text-2xl font-bold text-emerald-600">{imgDash.summary.successfully_mapped_products}</div>
              </Card>
              <Card className="p-4">
                <div className="text-xs text-brand-muted">Missing Images</div>
                <div className="text-2xl font-bold text-amber-600">{imgDash.summary.products_with_missing_images}</div>
              </Card>
            </div>
          )}

          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-lg text-brand-navy">Real Product Catalogue Manager</h2>
                <p className="text-xs text-brand-muted">
                  CSV Bulk Import (Preview &amp; Commit), Batch Rollback, Reference Price Tracking &amp; Approval Queue
                </p>
              </div>
              <a
                href={`${API_BASE}/catalogue-manager/export`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold hover:bg-slate-50"
              >
                <Download className="w-4 h-4" /> Export CSV
              </a>
            </div>

            <div className="flex flex-wrap items-center gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
              <input type="file" accept=".csv" onChange={(e) => setCsvFile(e.target.files?.[0] || null)} className="text-xs" />
              <Button size="sm" variant="outline" onClick={() => handleCsvUpload(false)} disabled={!csvFile}>
                Preview CSV
              </Button>
              <Button size="sm" onClick={() => handleCsvUpload(true)} disabled={!csvFile}>
                Commit Import
              </Button>
            </div>
            {importPreview && (
              <div className="p-3 rounded-xl bg-blue-50 text-xs text-brand-navy">
                Preview/Result: {JSON.stringify(importPreview)}
              </div>
            )}

            {/* Bulk OCR Title & Specification Key Cleaner (BUG-006 / BUG-014 / IMPROVEMENT-002) */}
            <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-sm text-brand-navy">
                    Catalogue OCR Title &amp; Specification Cleaner
                  </div>
                  <p className="text-xs text-slate-600">
                    Detects OCR artifacts (e.g. &quot;Eariings&quot; &rarr; &quot;Earrings&quot;, &quot;Fingers Rings&quot; &rarr; &quot;Finger Rings&quot;) and normalizes specification keys to Title Case.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={ocrBusy}
                    onClick={async () => {
                      setOcrBusy(true);
                      try {
                        const res = await apiFetch("/admin/catalogue/ocr-cleaner/preview");
                        setOcrPreview(res);
                        setOcrMsg("");
                      } catch (e: any) {
                        setOcrMsg(e.message || "Preview failed");
                      } finally {
                        setOcrBusy(false);
                      }
                    }}
                  >
                    {ocrBusy ? "Scanning..." : "Scan & Preview"}
                  </Button>
                  <Button
                    size="sm"
                    disabled={ocrBusy || !ocrPreview || (ocrPreview.total_suggestions || 0) === 0}
                    onClick={async () => {
                      setOcrBusy(true);
                      try {
                        const res = await apiFetch("/admin/catalogue/ocr-cleaner/apply", {
                          method: "POST",
                          body: JSON.stringify({}),
                        });
                        setOcrMsg(`Applied OCR & spec cleanup to ${res.updated_count} products.`);
                        setOcrPreview(null);
                        qc.invalidateQueries({ queryKey: ["cm-products"] });
                      } catch (e: any) {
                        setOcrMsg(e.message || "Apply failed");
                      } finally {
                        setOcrBusy(false);
                      }
                    }}
                  >
                    Apply Cleanups
                  </Button>
                </div>
              </div>
              {ocrMsg && (
                <div className="text-xs font-semibold text-emerald-800 bg-white rounded-xl border border-emerald-200 px-3 py-2">
                  {ocrMsg}
                </div>
              )}
              {ocrPreview && (
                <div className="text-xs bg-white rounded-xl border border-emerald-200 p-3 space-y-1.5">
                  <div className="font-bold text-emerald-800">
                    Found {ocrPreview.total_suggestions || 0} product(s) needing OCR title or specification key normalization.
                  </div>
                  {(ocrPreview.suggestions || []).slice(0, 8).map((c: any) => (
                    <div key={c.product_id} className="text-slate-700 border-t border-slate-100 pt-1">
                      <strong>{c.sku}</strong>: {c.original_name} &rarr; <span className="text-emerald-700 font-semibold">{c.suggested_name}</span>
                      {c.specs_changed ? " (+ Spec keys Title-Cased)" : ""}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-4 rounded-xl bg-blue-50/50 border border-blue-100 space-y-3">
              <div className="font-bold text-sm text-brand-navy">Upload Product Photograph</div>
              <div className="flex flex-wrap items-center gap-3">
                <select
                  value={imgProductId}
                  onChange={(e) => setImgProductId(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs min-w-[220px]"
                >
                  <option value="">Select Product</option>
                  {(cmProducts?.items || []).map((p: any) => (
                    <option key={p.id} value={p.id}>
                      {p.sku} — {p.name} ({p.image_count} imgs)
                    </option>
                  ))}
                </select>
                <input type="file" accept=".jpg,.jpeg,.png,.webp" onChange={(e) => setImgFile(e.target.files?.[0] || null)} className="text-xs" />
                <label className="flex items-center gap-1.5 text-xs font-medium">
                  <input type="checkbox" checked={imgPrimary} onChange={(e) => setImgPrimary(e.target.checked)} />
                  Set as Primary
                </label>
                <Button size="sm" onClick={handleImageUpload} disabled={!imgProductId || !imgFile}>
                  Upload Photo
                </Button>
              </div>
              {imgMsg && <p className="text-xs font-semibold text-brand-primary">{imgMsg}</p>}
            </div>
          </Card>

          <Card className="p-5 space-y-3">
            <h3 className="font-bold text-brand-navy">Import Batches</h3>
            <div className="space-y-2">
              {(cmBatches?.batches || []).map((b: any) => (
                <div key={b.id} className="p-3 rounded-xl border border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <strong>{b.batch_code}</strong> ({b.source_format}) — Imported: {b.imported_count}, Duplicates: {b.skipped_duplicate_count}, Status: <Badge tone={b.status === "rolled_back" ? "red" : "green"}>{b.status}</Badge>
                  </div>
                  {b.status !== "rolled_back" && (
                    <Button size="sm" variant="outline" onClick={() => rollbackBatch.mutate(b.id)}>
                      <RotateCcw className="w-3.5 h-3.5" /> Rollback
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-5 space-y-3">
            <h3 className="font-bold text-brand-navy">Catalogue Provenance &amp; Approval ({cmProducts?.items?.length || 0} products)</h3>
            <div className="overflow-x-auto max-h-[420px]">
              <table className="w-full text-xs text-left">
                <thead className="text-brand-muted border-b sticky top-0 bg-white">
                  <tr>
                    <th className="py-2">SKU</th>
                    <th className="py-2">Product</th>
                    <th className="py-2">MRP / Ref / Shop</th>
                    <th className="py-2">Source</th>
                    <th className="py-2">Status</th>
                    <th className="py-2">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {(cmProducts?.items || []).slice(0, 50).map((p: any) => (
                    <tr key={p.id} className="border-b last:border-0">
                      <td className="py-2 font-mono">{p.sku}</td>
                      <td className="py-2 font-medium">{p.name}</td>
                      <td className="py-2">₹{p.mrp} / ₹{p.online_reference_price ?? "-"} / <strong>₹{p.shop_selling_price}</strong></td>
                      <td className="py-2">{p.source_name || "-"}</td>
                      <td className="py-2"><Badge tone={p.publication_status === "published" ? "green" : "amber"}>{p.verification_status} / {p.publication_status}</Badge></td>
                      <td className="py-2">
                        {p.publication_status !== "published" && (
                          <Button size="sm" variant="outline" onClick={() => approveProduct.mutate(p.id)}>
                            <Check className="w-3 h-3" /> Approve
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {tab === "products" && <ProductManager categories={catsData?.categories || []} />}

      {tab === "inventory" && <BulkInventoryPanel items={invData?.items || []} />}

      {tab === "orders" && (
        <Card className="p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-extrabold text-[#102A56]">Order &amp; Item-Level Fulfilment Management</h2>
              <p className="text-xs text-slate-500">
                Showing {(ordersData?.orders || []).length} of {ordersData?.total ?? (ordersData?.orders || []).length} orders
              </p>
            </div>
            {(orderSearch || orderStatusFilter || orderPaymentFilter || orderDateFrom || orderDateTo || orderSort !== "latest") && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setOrderSearch("");
                  setOrderStatusFilter("");
                  setOrderPaymentFilter("");
                  setOrderDateFrom("");
                  setOrderDateTo("");
                  setOrderSort("latest");
                  setOrderPage(1);
                }}
              >
                Clear Filters
              </Button>
            )}
          </div>

          {/* Search & Filter Toolbar (BUG-004) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
            <input
              type="search"
              value={orderSearch}
              onChange={(e) => {
                setOrderSearch(e.target.value);
                setOrderPage(1);
              }}
              placeholder="Search Order ID, customer, mobile, product..."
              aria-label="Search orders"
              className="lg:col-span-2 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
            />
            <select
              value={orderStatusFilter}
              onChange={(e) => {
                setOrderStatusFilter(e.target.value);
                setOrderPage(1);
              }}
              aria-label="Filter by order status"
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium"
            >
              <option value="">All Order Statuses</option>
              {["pending", "confirmed", "processing", "packed", "shipped", "out_for_delivery", "delivered", "cancelled", "returned"].map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <select
              value={orderPaymentFilter}
              onChange={(e) => {
                setOrderPaymentFilter(e.target.value);
                setOrderPage(1);
              }}
              aria-label="Filter by payment status"
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium"
            >
              <option value="">All Payment Statuses</option>
              {["pending", "pending_verification", "paid", "failed", "refunded"].map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <input
              type="date"
              value={orderDateFrom}
              onChange={(e) => {
                setOrderDateFrom(e.target.value);
                setOrderPage(1);
              }}
              aria-label="Orders from date"
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
            />
            <select
              value={orderSort}
              onChange={(e) => {
                setOrderSort(e.target.value as "latest" | "oldest");
                setOrderPage(1);
              }}
              aria-label="Sort orders"
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium"
            >
              <option value="latest">Newest First</option>
              <option value="oldest">Oldest First</option>
            </select>
          </div>

          {(ordersData?.orders || []).length === 0 ? (
            <p className="text-sm text-slate-500">No orders match the current filters.</p>
          ) : (
            <>
              {(ordersData?.orders || []).map((o: any) => (
                <div key={o.id} className="p-4 rounded-2xl border border-slate-200 bg-white space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="font-bold text-base text-[#102A56]">{o.order_number} — ₹{Number(o.total_amount).toLocaleString("en-IN")}</div>
                      <div className="text-xs text-slate-500">
                        Order Status: <strong>{o.order_status}</strong> · Payment: <strong>{o.payment_status}</strong> ({o.payment_method}) · Type: {o.order_type?.toUpperCase()}
                      </div>
                    </div>
                    <select
                      value={o.order_status}
                      onChange={(e) => updateOrderStatus.mutate({ id: o.id, order_status: e.target.value })}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold"
                    >
                      {["pending", "confirmed", "processing", "packed", "shipped", "out_for_delivery", "delivered", "cancelled", "returned"].map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                  <OrderItemFulfilmentCard
                    order={o}
                    onUpdated={() => {
                      qc.invalidateQueries({ queryKey: ["admin-orders"] });
                      qc.invalidateQueries({ queryKey: ["admin-dashboard"] });
                    }}
                  />
                </div>
              ))}
              {(ordersData?.total || 0) > 20 && (
                <div className="flex items-center justify-center gap-3 pt-2">
                  <Button size="sm" variant="outline" disabled={orderPage <= 1} onClick={() => setOrderPage((p) => Math.max(1, p - 1))}>
                    Previous
                  </Button>
                  <span className="text-xs font-bold text-[#102A56]">
                    Page {orderPage} of {Math.max(1, Math.ceil((ordersData?.total || 0) / 20))}
                  </span>
                  <Button size="sm" variant="outline" disabled={orderPage * 20 >= (ordersData?.total || 0)} onClick={() => setOrderPage((p) => p + 1)}>
                    Next
                  </Button>
                </div>
              )}
            </>
          )}
        </Card>
      )}

      {tab === "payments" && (
        <div className="space-y-6">
          <Card className="p-5 space-y-3">
            <h2 className="font-bold text-brand-navy">Payment Records &amp; UPI QR Verification</h2>
            {(paymentsData?.payments || []).length === 0 ? (
              <p className="text-sm text-brand-muted">No payment records found yet.</p>
            ) : (
              <div className="space-y-2">
                {(paymentsData?.payments || []).map((p: any) => (
                  <div key={p.id} className="p-3 rounded-xl border border-slate-100 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-sm">
                        {p.order_number || `Order #${p.order_id}`} — ₹{Number(p.amount).toLocaleString("en-IN")} ({p.provider.toUpperCase()})
                      </div>
                      <div className="text-xs text-brand-muted">
                        Status: <strong>{p.status}</strong>
                        {p.upi_reference ? ` • UPI UTR: ${p.upi_reference}` : ""}
                        {p.provider_payment_id ? ` • Txn: ${p.provider_payment_id}` : ""}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={p.status === "captured" ? "green" : p.status === "rejected" || p.status === "failed" ? "red" : "amber"}>
                        {p.status}
                      </Badge>
                      {p.provider === "upi_qr" && p.status === "pending_verification" && (
                        <>
                          <Button
                            size="sm"
                            onClick={() => verifyUpiPayment.mutate({ id: p.id, decision: "approve", notes: "Verified in bank/UPI records" })}
                            disabled={verifyUpiPayment.isPending}
                          >
                            <Check className="w-3.5 h-3.5" /> Verify &amp; Confirm
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => verifyUpiPayment.mutate({ id: p.id, decision: "reject", notes: "UTR not found in merchant records" })}
                            disabled={verifyUpiPayment.isPending}
                            className="text-red-600 border-red-200"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Reject
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-5 space-y-3">
            <h2 className="font-bold text-brand-navy">Refund Requests</h2>
            {(refundsData?.refunds || []).length === 0 ? (
              <p className="text-sm text-brand-muted">No refund requests.</p>
            ) : (
              (refundsData?.refunds || []).map((r: any) => (
                <div key={r.id} className="p-3 rounded-xl border border-slate-100 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-sm">{r.order_number || `Order #${r.order_id}`} — ₹{r.amount}</div>
                    <div className="text-xs text-brand-muted">Reason: {r.reason} • Status: {r.status}</div>
                  </div>
                  {r.status === "requested" && (
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => processRefund.mutate({ id: r.id, decision: "process" })}>Process Refund</Button>
                      <Button size="sm" variant="outline" onClick={() => processRefund.mutate({ id: r.id, decision: "reject" })}>Reject</Button>
                    </div>
                  )}
                </div>
              ))
            )}
          </Card>
        </div>
      )}

      {tab === "customers" && (
        <Card className="p-5 space-y-3">
          <h2 className="font-bold text-brand-navy">Customer Directory &amp; Wholesale Classification</h2>
          <div className="divide-y divide-slate-100">
            {(customersData?.customers || []).map((c: any) => (
              <div key={c.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-sm text-brand-navy">{c.full_name}</div>
                  <div className="text-xs text-brand-muted">
                    {c.email || "No email"} • {c.mobile || "No mobile"} • {c.order_count} orders • ₹{Number(c.total_spent).toLocaleString("en-IN")} spent
                  </div>
                </div>
                <select
                  value={c.customer_type || "individual"}
                  onChange={(e) => updateCustomerClass.mutate({ id: c.id, customer_type: e.target.value })}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium"
                >
                  <option value="individual">Individual (Retail)</option>
                  <option value="wholesale">Wholesale Customer</option>
                  <option value="business">Business Customer</option>
                </select>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === "printing" && (
        <div className="space-y-6">
          <Card className="p-5 space-y-3">
            <h2 className="font-bold text-brand-navy">Printing Price Rules (Configurable without code changes)</h2>
            <div className="space-y-2">
              {(printRulesData?.price_rules || []).map((r: any) => (
                <div key={r.id} className="p-3 rounded-xl border border-slate-100 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-sm">{r.service_name || `${r.color_mode.toUpperCase()} ${r.paper_size} (${r.sided})`}</div>
                    <div className="text-xs text-brand-muted">
                      Basis: <strong>{r.pricing_basis}</strong> • Binding: ₹{r.binding_price} • Lamination: ₹{r.lamination_price_per_page}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step="0.5"
                      value={editingRulePrices[r.id] ?? String(r.price_per_page)}
                      onChange={(e) => setEditingRulePrices({ ...editingRulePrices, [r.id]: e.target.value })}
                      className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-bold"
                    />
                    <Button
                      size="sm"
                      onClick={() => updatePrintRule.mutate({ id: r.id, price_per_page: Number(editingRulePrices[r.id] ?? r.price_per_page) })}
                    >
                      Save ₹
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-5 space-y-3">
            <h2 className="font-bold text-brand-navy">Printing Staff Queue</h2>
            {(printData?.orders || []).map((p: any) => (
              <div key={p.id} className="p-3 rounded-xl border border-slate-100 flex items-center justify-between">
                <div>
                  <div className="font-semibold text-sm">{p.print_order_number} — {p.color_mode.toUpperCase()} {p.paper_size} ({p.copies} copies)</div>
                  <div className="text-xs text-brand-muted">Status: {p.status} • Quote: ₹{p.quoted_amount ?? "Manual"}</div>
                </div>
                <Badge tone="blue">{p.status}</Badge>
              </div>
            ))}
          </Card>
        </div>
      )}

      {tab === "delivery" && (
        <div className="space-y-6">
          <DeliveryPolicyAndZonesPanel />
          <BengaluruPincodeMappingsPanel />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Card className="lg:col-span-5 p-6 space-y-4">
            <h2 className="font-bold text-lg text-brand-navy">Add Serviceable PIN Code</h2>
            <p className="text-xs text-brand-muted">Only configured 6-digit Indian PIN codes are accepted for home delivery.</p>
            <div className="space-y-3">
              <input
                maxLength={6}
                placeholder="6-digit PIN Code (e.g. 560001)"
                value={pinForm.pin_code}
                onChange={(e) => setPinForm({ ...pinForm, pin_code: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
              />
              <input
                placeholder="Area / Locality Name"
                value={pinForm.area_name}
                onChange={(e) => setPinForm({ ...pinForm, area_name: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  placeholder="City"
                  value={pinForm.city}
                  onChange={(e) => setPinForm({ ...pinForm, city: e.target.value })}
                  className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
                <input
                  placeholder="State"
                  value={pinForm.state}
                  onChange={(e) => setPinForm({ ...pinForm, state: e.target.value })}
                  className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="number"
                  placeholder="Delivery Fee (₹)"
                  value={pinForm.base_charge}
                  onChange={(e) => setPinForm({ ...pinForm, base_charge: e.target.value })}
                  className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
                <input
                  placeholder="Est. Days (e.g. 1-2 days)"
                  value={pinForm.estimated_days}
                  onChange={(e) => setPinForm({ ...pinForm, estimated_days: e.target.value })}
                  className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              {addDeliveryArea.isError && (
                <p className="text-xs text-brand-error font-medium">
                  {(addDeliveryArea.error as Error)?.message || "Invalid PIN code."}
                </p>
              )}
              <Button onClick={() => addDeliveryArea.mutate()} disabled={addDeliveryArea.isPending} className="w-full">
                {addDeliveryArea.isPending ? "Saving..." : "Add Serviceable PIN"}
              </Button>
            </div>
          </Card>

          <Card className="lg:col-span-7 p-6 space-y-4">
            <h2 className="font-bold text-lg text-brand-navy">
              Configured Delivery Areas ({deliveryAreas?.areas?.length || 0})
            </h2>
            <div className="divide-y divide-slate-100">
              {(deliveryAreas?.areas || []).map((a: any) => (
                <div key={a.pin_code} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-bold text-sm text-brand-navy">
                      {a.pin_code} — {a.area_name}
                    </div>
                    <div className="text-xs text-brand-muted">
                      {a.city}, {a.state} • Fee: ₹{a.base_charge} • {a.estimated_days}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => removeDeliveryArea.mutate(a.pin_code)}
                    className="text-red-600 border-red-200 hover:bg-red-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          </Card>
        </div>
        </div>
      )}

      {tab === "settings" && <StoreSettingsManager pubSettings={pubSettings} />}
      {tab === "notifications" && <AdminNotificationsDashboard onOpenOrders={() => setTab("orders")} />}
        </main>
      </div>
      <AdminLiveNotificationPopup onOpenOrders={() => setTab("orders")} />
      <AdminAiAssistantWidget />
    </div>
  );
}
