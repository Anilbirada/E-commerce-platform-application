"use client";

import React, { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  Check,
  CheckCheck,
  RefreshCw,
  Volume2,
  VolumeX,
  X,
  AlertTriangle,
  Mail,
  Settings,
  ExternalLink,
  Search,
} from "lucide-react";
import { apiFetch, API_BASE } from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { Badge, Button, Card } from "@/components/ui/DesignSystem";

function playOrderChime() {
  try {
    const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.setValueAtTime(1174.66, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {
    // Ignore browser autoplay restrictions cleanly
  }
}

export function AdminLiveNotificationPopup({
  onOpenOrders,
}: {
  onOpenOrders: () => void;
}) {
  const qc = useQueryClient();
  const { accessToken, user } = useAuthStore();
  const [popup, setPopup] = useState<any | null>(null);
  const [soundOn, setSoundOn] = useState(true);
  const lastSeenIdRef = useRef<number>(0);

  const { data: settingsData } = useQuery({
    queryKey: ["admin-notif-settings"],
    queryFn: () => apiFetch("/admin/notifications/settings"),
    enabled: !!accessToken && !!user?.is_staff,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (settingsData?.settings?.sound_enabled !== undefined) {
      setSoundOn(Boolean(settingsData.settings.sound_enabled));
    }
  }, [settingsData]);

  const handleIncoming = (notif: any) => {
    if (!notif?.id || notif.id <= lastSeenIdRef.current) return;
    lastSeenIdRef.current = notif.id;
    qc.invalidateQueries({ queryKey: ["admin-notifications"] });
    qc.invalidateQueries({ queryKey: ["admin-orders"] });
    qc.invalidateQueries({ queryKey: ["admin-dashboard"] });

    if (settingsData?.settings?.admin_popup_enabled === false) return;
    setPopup(notif);
    if (soundOn) playOrderChime();

    if (
      settingsData?.settings?.browser_notifications_enabled !== false &&
      typeof window !== "undefined" &&
      "Notification" in window &&
      window.Notification.permission === "granted"
    ) {
      try {
        new window.Notification(notif.title || "New Order Received!", { body: notif.message });
      } catch {
        // ignore
      }
    }
  };

  // Initial seed of latest notification ID + reliable 15s polling fallback
  useEffect(() => {
    if (!accessToken || !user?.is_staff) return;
    let active = true;

    const poll = async (isInitial: boolean) => {
      try {
        const url = isInitial
          ? "/admin/notifications?filter_type=unread&limit=5"
          : `/admin/notifications?after_id=${lastSeenIdRef.current}&limit=10`;
        const res = await apiFetch(url);
        if (!active) return;
        const list: any[] = res.notifications || [];
        if (isInitial) {
          const maxId = list.reduce((m, n) => Math.max(m, n.id || 0), 0);
          lastSeenIdRef.current = maxId;
        } else if (list.length > 0) {
          const newest = list[0];
          handleIncoming(newest);
        }
      } catch {
        // Silent fallback
      }
    };

    poll(true);
    const interval = setInterval(() => poll(false), 15_000);

    // Real-time Server-Sent Events stream with Authorization header
    const abort = new AbortController();
    (async () => {
      try {
        const res = await fetch(`${API_BASE}/admin/notifications/stream`, {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: abort.signal,
        });
        if (!res.ok || !res.body) return;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        while (active) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const parts = buf.split("\n\n");
          buf = parts.pop() || "";
          for (const chunk of parts) {
            const dataLine = chunk.split("\n").find((l) => l.startsWith("data: "));
            if (!dataLine) continue;
            try {
              const parsed = JSON.parse(dataLine.slice(6));
              if (parsed?.id) handleIncoming(parsed);
            } catch {
              // ignore heartbeat/non-json
            }
          }
        }
      } catch {
        // Polling fallback handles reconnects automatically
      }
    })();

    return () => {
      active = false;
      clearInterval(interval);
      abort.abort();
    };
  }, [accessToken, user?.is_staff, soundOn]);

  if (!popup) return null;
  const m = popup.metadata || {};

  return (
    <div
      role="alert"
      className="fixed top-4 right-4 z-[60] w-[calc(100vw-2rem)] sm:w-[400px] bg-white rounded-2xl shadow-2xl border-2 border-[#2563EB] overflow-hidden animate-in fade-in slide-in-from-top-3"
    >
      <div className="bg-gradient-to-r from-[#102A56] to-[#2563EB] text-white px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2 font-extrabold text-sm">
          <Bell className="w-4 h-4 text-amber-300 animate-bounce" />
          NEW ORDER RECEIVED!
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSoundOn((s) => !s)}
            title={soundOn ? "Mute sound" : "Enable sound"}
            className="p-1 rounded-lg hover:bg-white/10"
          >
            {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
          <button type="button" onClick={() => setPopup(null)} aria-label="Dismiss alert" className="p-1 rounded-lg hover:bg-white/10">
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="p-4 space-y-2 text-xs text-slate-700">
        <div className="grid grid-cols-2 gap-1.5">
          <div><span className="text-slate-500">Customer:</span> <strong className="text-[#102A56]">{m.customer_name || "Customer"}</strong></div>
          <div><span className="text-slate-500">Order ID:</span> <strong className="font-mono text-[#2563EB]">{popup.order_number || m.order_number}</strong></div>
          <div><span className="text-slate-500">Mobile:</span> <strong>{m.customer_mobile || "N/A"}</strong></div>
          <div><span className="text-slate-500">Amount:</span> <strong className="text-emerald-700 text-sm">₹{Number(m.total_amount || 0).toLocaleString("en-IN")}</strong></div>
        </div>
        {m.products?.length > 0 && (
          <div><span className="text-slate-500">Products:</span> <strong>{m.products.join(", ")}</strong> (Qty: {m.total_quantity || 1})</div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <Badge tone={m.payment_status === "paid" ? "green" : "amber"}>{m.payment_status_label || m.payment_status || "Pending"}</Badge>
          <span className="text-[11px] text-slate-500 truncate max-w-[200px]">{m.delivery_locality}</span>
        </div>
        <div className="flex gap-2 pt-2">
          <Button
            size="sm"
            className="flex-1"
            onClick={() => {
              setPopup(null);
              onOpenOrders();
            }}
          >
            View Order
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="flex-1"
            onClick={() => {
              setPopup(null);
              onOpenOrders();
            }}
          >
            Manage Order
          </Button>
        </div>
      </div>
    </div>
  );
}

const NOTIF_FILTERS = [
  { id: "all", label: "All" },
  { id: "unread", label: "Unread" },
  { id: "read", label: "Read" },
  { id: "new_orders", label: "New Orders" },
  { id: "cancellations", label: "Cancellations" },
  { id: "payments", label: "Payments" },
  { id: "refunds", label: "Refunds" },
  { id: "failed", label: "Failed Deliveries" },
];

export function AdminNotificationsDashboard({
  onOpenOrders,
}: {
  onOpenOrders: () => void;
}) {
  const qc = useQueryClient();
  const [subTab, setSubTab] = useState<"feed" | "settings">("feed");
  const [filterType, setFilterType] = useState("all");
  const [search, setSearch] = useState("");
  const [msg, setMsg] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["admin-notifications", filterType, search],
    queryFn: () => {
      const sp = new URLSearchParams({ filter_type: filterType, limit: "80" });
      if (search.trim()) sp.set("search", search.trim());
      return apiFetch(`/admin/notifications?${sp.toString()}`);
    },
    refetchInterval: 20_000,
  });

  const { data: settingsData } = useQuery({
    queryKey: ["admin-notif-settings"],
    queryFn: () => apiFetch("/admin/notifications/settings"),
  });

  const [cfgForm, setCfgForm] = useState<any>(null);
  useEffect(() => {
    if (settingsData?.settings && !cfgForm) {
      setCfgForm({
        ...settingsData.settings,
        admin_emails_str: (settingsData.settings.admin_emails || []).join(", "),
      });
    }
  }, [settingsData, cfgForm]);

  const markReadMut = useMutation({
    mutationFn: (id: number) => apiFetch(`/admin/notifications/${id}/read`, { method: "PATCH" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-notifications"] }),
  });

  const markAllMut = useMutation({
    mutationFn: () => apiFetch("/admin/notifications/read-all", { method: "POST" }),
    onSuccess: (res: any) => {
      setMsg(`Marked ${res.marked_read} notification(s) as read.`);
      qc.invalidateQueries({ queryKey: ["admin-notifications"] });
    },
  });

  const retryMut = useMutation({
    mutationFn: (id: number) => apiFetch(`/admin/notifications/${id}/retry`, { method: "POST" }),
    onSuccess: (res: any) => {
      setMsg(
        res.delivery_status === "sent"
          ? `Notification #${res.id} email delivered on retry!`
          : `Retry attempted (#${res.retry_count}): ${res.error_message || "Still failed"}`
      );
      qc.invalidateQueries({ queryKey: ["admin-notifications"] });
    },
  });

  const saveSettingsMut = useMutation({
    mutationFn: () =>
      apiFetch("/admin/notifications/settings", {
        method: "PATCH",
        body: JSON.stringify({
          admin_emails: String(cfgForm.admin_emails_str || "")
            .split(",")
            .map((s: string) => s.trim())
            .filter(Boolean),
          customer_email_enabled: Boolean(cfgForm.customer_email_enabled),
          admin_email_enabled: Boolean(cfgForm.admin_email_enabled),
          admin_popup_enabled: Boolean(cfgForm.admin_popup_enabled),
          customer_popup_enabled: Boolean(cfgForm.customer_popup_enabled),
          whatsapp_enabled: Boolean(cfgForm.whatsapp_enabled),
          sms_enabled: Boolean(cfgForm.sms_enabled),
          browser_notifications_enabled: Boolean(cfgForm.browser_notifications_enabled),
          sound_enabled: Boolean(cfgForm.sound_enabled),
        }),
      }),
    onSuccess: () => {
      setMsg("Notification settings saved live!");
      qc.invalidateQueries({ queryKey: ["admin-notif-settings"] });
    },
  });

  const notifications: any[] = data?.notifications || [];
  const providers = settingsData?.provider_status || {};

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-[#102A56] flex items-center gap-2">
            <Bell className="w-5 h-5 text-[#2563EB]" /> Real-Time Order Notifications
          </h2>
          <p className="text-xs text-slate-500">
            Unread: <strong className="text-[#2563EB]">{data?.unread_count ?? 0}</strong> • Failed Email Deliveries:{" "}
            <strong className="text-rose-600">{data?.failed_delivery_count ?? 0}</strong>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant={subTab === "feed" ? "primary" : "outline"} onClick={() => setSubTab("feed")}>
            <Bell className="w-3.5 h-3.5" /> Notification Center
          </Button>
          <Button size="sm" variant={subTab === "settings" ? "primary" : "outline"} onClick={() => setSubTab("settings")}>
            <Settings className="w-3.5 h-3.5" /> Notification Settings
          </Button>
          {subTab === "feed" && (
            <Button size="sm" variant="outline" onClick={() => markAllMut.mutate()} disabled={markAllMut.isPending}>
              <CheckCheck className="w-3.5 h-3.5" /> Mark All Read
            </Button>
          )}
        </div>
      </div>

      {msg && <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs font-bold text-[#102A56]">{msg}</div>}

      {subTab === "feed" && (
        <Card className="p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {NOTIF_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilterType(f.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border ${
                    filterType === f.id ? "bg-[#102A56] text-white border-[#102A56]" : "bg-white text-slate-600 border-slate-200"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by Order ID..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs"
              />
            </div>
          </div>

          <div className="space-y-2.5">
            {isLoading && <p className="text-xs text-slate-400 py-4 text-center">Loading notifications...</p>}
            {!isLoading && notifications.length === 0 && (
              <p className="text-xs text-slate-400 py-6 text-center">No notifications match this filter.</p>
            )}
            {notifications.map((n) => (
              <div
                key={n.id}
                className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  n.delivery_status === "failed"
                    ? "bg-rose-50/70 border-rose-200"
                    : !n.is_read
                      ? "bg-blue-50/50 border-blue-200"
                      : "bg-white border-slate-200"
                }`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-xs sm:text-sm text-[#102A56]">{n.title}</span>
                    <Badge tone={n.channel === "email" ? "slate" : "blue"}>{n.channel}</Badge>
                    <Badge tone={n.delivery_status === "failed" ? "red" : "green"}>{n.delivery_status}</Badge>
                    {!n.is_read && n.channel === "in_app" && <Badge tone="amber">Unread</Badge>}
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{n.message}</p>
                  {n.error_message && (
                    <p className="text-[11px] font-semibold text-rose-700 flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Delivery Error (Retries: {n.retry_count}): {n.error_message}
                    </p>
                  )}
                  <div className="text-[10px] text-slate-400">
                    {n.created_at ? new Date(n.created_at).toLocaleString("en-IN") : ""}
                    {n.recipient_address ? ` · To: ${n.recipient_address}` : ""}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {n.order_id && (
                    <Button size="sm" variant="outline" onClick={onOpenOrders}>
                      <ExternalLink className="w-3 h-3" /> Open Order
                    </Button>
                  )}
                  {!n.is_read && n.channel === "in_app" && (
                    <Button size="sm" variant="outline" onClick={() => markReadMut.mutate(n.id)}>
                      <Check className="w-3 h-3" /> Read
                    </Button>
                  )}
                  {n.channel === "email" && n.delivery_status === "failed" && (
                    <Button size="sm" onClick={() => retryMut.mutate(n.id)} disabled={retryMut.isPending}>
                      <RefreshCw className="w-3 h-3" /> Retry Email
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {subTab === "settings" && cfgForm && (
        <Card className="p-5 sm:p-6 max-w-3xl space-y-5">
          <div>
            <h3 className="font-extrabold text-base text-[#102A56]">Notification Channels &amp; Provider Status</h3>
            <div className="flex flex-wrap gap-2 mt-2">
              <Badge tone={providers.smtp_configured ? "green" : "amber"}>
                <Mail className="w-3 h-3 inline mr-1" /> SMTP Email: {providers.smtp_configured ? "Configured" : "Set SMTP_HOST/USER/PASSWORD in Render Env"}
              </Badge>
              <Badge tone={providers.whatsapp_api_configured ? "green" : "amber"}>
                WhatsApp API: {providers.whatsapp_api_configured ? "Configured" : "Not Configured"}
              </Badge>
              <Badge tone={providers.sms_api_configured ? "green" : "amber"}>
                SMS API: {providers.sms_api_configured ? "Configured" : "Not Configured"}
              </Badge>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#102A56] mb-1">Admin Notification Email Addresses (comma-separated)</label>
            <input
              type="text"
              value={cfgForm.admin_emails_str}
              onChange={(e) => setCfgForm({ ...cfgForm, admin_emails_str: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-bold text-[#102A56]">
            {[
              { k: "admin_popup_enabled", l: "Admin Real-Time In-App Pop-up" },
              { k: "sound_enabled", l: "Admin Notification Chime Sound" },
              { k: "browser_notifications_enabled", l: "Browser Desktop Notifications" },
              { k: "admin_email_enabled", l: "Admin New-Order Email Alerts" },
              { k: "customer_popup_enabled", l: "Customer Order Confirmation Pop-up" },
              { k: "customer_email_enabled", l: "Customer Order & Status Emails" },
              { k: "whatsapp_enabled", l: "WhatsApp Provider Notifications" },
              { k: "sms_enabled", l: "SMS Provider Notifications" },
            ].map((item) => (
              <label key={item.k} className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 cursor-pointer bg-slate-50/60">
                <input
                  type="checkbox"
                  checked={Boolean(cfgForm[item.k])}
                  onChange={(e) => setCfgForm({ ...cfgForm, [item.k]: e.target.checked })}
                  className="w-4 h-4 accent-[#2563EB]"
                />
                <span>{item.l}</span>
              </label>
            ))}
          </div>

          <Button size="sm" onClick={() => saveSettingsMut.mutate()} disabled={saveSettingsMut.isPending}>
            <Check className="w-4 h-4" /> Save Notification Settings
          </Button>
        </Card>
      )}
    </div>
  );
}
