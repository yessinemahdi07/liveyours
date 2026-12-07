import { useCallback, useEffect, useState } from "react";
import { Bell, CheckCheck, Clock3, Send } from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import SectionArtwork from "../components/SectionArtwork";
import type { InAppNotification, NotificationPreference, NotificationType } from "../lib/contracts";

const CATEGORY_LABELS: Record<NotificationType, string> = {
  application_deadline: "Application deadlines",
  application_follow_up: "Application follow-ups",
  opportunity_match: "Approved opportunities",
  application_status: "Application status changes",
  ingestion_summary: "Feed check summaries",
  automation_failure: "Automation failures",
  telegram_test: "Telegram connection tests",
};

export default function Notifications() {
  const [items, setItems] = useState<InAppNotification[]>([]);
  const [preferences, setPreferences] = useState<NotificationPreference[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [telegramReady, setTelegramReady] = useState(false);
  const [telegramLoading, setTelegramLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [result, telegram, preferenceResult] = await Promise.all([
        api.getNotifications(),
        api.getTelegramNotificationStatus(),
        api.getNotificationPreferences(),
      ]);
      setItems(result.notifications);
      setUnreadCount(result.unread_count);
      setTelegramReady(telegram.ready);
      setPreferences(preferenceResult.preferences);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Notifications could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  const updatePreference = async (
    type: NotificationType,
    key: "in_app_enabled" | "telegram_enabled",
    enabled: boolean,
  ) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api.updateNotificationPreference(type, { [key]: enabled });
      setPreferences((current) => current.map((item) => item.notification_type === type ? result.preference : item));
      setNotice("Notification preference saved.");
      if (key === "in_app_enabled" && !enabled) await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Notification preference could not be saved.");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) void load(); });
    return () => { active = false; };
  }, [load]);

  const markAllRead = async () => {
    setBusy(true);
    setError("");
    try {
      await api.markAllNotificationsRead();
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Notifications could not be updated.");
    } finally {
      setBusy(false);
    }
  };

  const sendTelegramTest = async () => {
    setTelegramLoading(true);
    setError("");
    setNotice("");
    try {
      const result = await api.sendTelegramTestNotification();
      setNotice(result.delivery_status === "sent"
        ? "Test notification delivered to the configured Telegram chat."
        : result.delivery_status === "failed"
          ? "Test notification failed. Check its delivery status below before trying again."
          : "Test notification queued; delivery status will update as the scheduler processes it.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Telegram test delivery failed.");
    } finally {
      setTelegramLoading(false);
    }
  };

  const openNotification = async (item: InAppNotification) => {
    if (!item.read_at) {
      try {
        const result = await api.markNotificationRead(item.id);
        setItems((current) => current.map((value) => value.id === item.id ? result.notification : value));
        setUnreadCount((count) => Math.max(0, count - 1));
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "This notification could not be marked as read.");
      }
    }
  };

  return (
    <div className="mx-auto w-full max-w-4xl p-4 pb-8 sm:p-6 md:p-8">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-violet-700">Career workspace</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#211D2B]">Notifications</h1>
          <p className="mt-1 text-sm text-[#777181]">Choose which career updates appear here and which may be sent to Telegram.</p>
        </div>
        <SectionArtwork variant="notifications" compact />
        <button type="button" onClick={() => void markAllRead()} disabled={busy || unreadCount === 0} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#DCD5E7] bg-white px-3 text-sm font-semibold text-violet-800 disabled:opacity-50">
          <CheckCheck size={16} /> Mark all read
        </button>
      </header>

      {error && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {notice && <p role="status" className="mb-4 rounded-xl bg-violet-50 p-3 text-sm text-violet-900">{notice}</p>}
      <section aria-label="Telegram notification delivery" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EAE5F2] bg-white p-4 shadow-sm">
        <div>
          <h2 className="text-sm font-semibold text-[#393443]">Telegram delivery</h2>
          <p className="mt-1 text-xs text-[#777181]">{telegramReady ? "Enabled for new deadline reminders." : "Off until enabled and configured on the server."}</p>
        </div>
        <button type="button" onClick={() => void sendTelegramTest()} disabled={!telegramReady || telegramLoading} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-violet-200 bg-violet-50 px-3 text-sm font-semibold text-violet-800 disabled:opacity-50">
          <Send size={15} aria-hidden="true" /> {telegramLoading ? "Sending…" : "Send test message"}
        </button>
      </section>
      <section aria-label="Notification preferences" className="mb-4 rounded-2xl border border-[#EAE5F2] bg-white p-4 shadow-sm sm:p-5">
        <h2 className="text-sm font-semibold text-[#393443]">Notification preferences</h2>
        <p className="mt-1 text-xs text-[#777181]">Telegram delivery also requires the server integration to be enabled.</p>
        {loading ? <p role="status" className="mt-3 text-sm text-[#777181]">Loading preferences…</p> : (
          <div className="mt-3 divide-y divide-[#F0EDF4]">
            {preferences.map((preference) => (
              <div key={preference.notification_type} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span className="min-w-40 flex-1 text-sm font-medium text-[#393443]">{CATEGORY_LABELS[preference.notification_type]}</span>
                <label className="inline-flex min-h-10 items-center gap-2 text-xs text-[#625D6D]">
                  <input type="checkbox" checked={preference.in_app_enabled} disabled={busy} onChange={(event) => void updatePreference(preference.notification_type, "in_app_enabled", event.currentTarget.checked)} className="h-4 w-4 accent-violet-700" />
                  In app
                </label>
                <label className="inline-flex min-h-10 items-center gap-2 text-xs text-[#625D6D]">
                  <input type="checkbox" checked={preference.telegram_enabled} disabled={busy} onChange={(event) => void updatePreference(preference.notification_type, "telegram_enabled", event.currentTarget.checked)} className="h-4 w-4 accent-violet-700" />
                  Telegram
                </label>
              </div>
            ))}
          </div>
        )}
      </section>
      <section aria-label="Notification list" className="overflow-hidden rounded-2xl border border-[#EAE5F2] bg-white shadow-sm">
        {loading ? <p role="status" className="p-6 text-sm text-[#777181]">Loading notifications…</p>
          : items.length === 0 ? <div className="p-8 text-center">
            <Bell className="mx-auto h-8 w-8 text-violet-400" aria-hidden="true" />
            <h2 className="mt-3 text-sm font-semibold text-[#393443]">You’re all caught up</h2>
            <p className="mt-1 text-sm text-[#777181]">Deadline and follow-up reminders will appear here.</p>
          </div>
            : <ul className="divide-y divide-[#F0EDF4]">{items.map((item) => (
              <li key={item.id} className={`p-4 sm:p-5 ${item.read_at ? "bg-white" : "bg-violet-50/60"}`}>
                <div className="flex items-start gap-3">
                  <span className={`mt-0.5 rounded-xl p-2 ${item.read_at ? "bg-[#F4F1F8] text-[#777181]" : "bg-violet-100 text-violet-800"}`}>
                    <Clock3 size={17} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-[#393443]">{item.title}</p>
                    <p className="mt-1 text-sm leading-6 text-[#625D6D]">{item.body}</p>
                    {item.telegram_delivery_status && <p className="mt-2 text-xs text-[#777181]">Telegram: {item.telegram_delivery_status === "sent" ? "delivered" : item.telegram_delivery_status === "failed" ? "needs attention" : item.telegram_delivery_status === "sending" ? "sending" : "queued"}</p>}
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <time className="text-xs text-[#888291]" dateTime={item.created_at}>{new Date(item.created_at).toLocaleString()}</time>
                      <Link to={item.target_path} onClick={() => void openNotification(item)} className="inline-flex min-h-9 items-center rounded-lg px-3 text-xs font-semibold text-violet-800 hover:bg-violet-100">
                        Open
                      </Link>
                    </div>
                  </div>
                </div>
              </li>
            ))}</ul>}
      </section>
      <p className="mt-4 text-xs leading-5 text-[#888291]">Notifications stay in LiveYours. Telegram sends reminder titles and text only after you enable the integration in server configuration.</p>
    </div>
  );
}
