/**
 * Optional Web Push & Local Browser Notification helpers.
 * Preferences are stored as lightweight UI preferences in localStorage (no IndexedDB).
 */

import { readPref, writePref } from "@/lib/storage/local-storage";

export type NotificationCategoryKey =
  | "deadlines"
  | "approvals"
  | "payments"
  | "workOrders"
  | "siteAlerts"
  | "backupFailures";

export type NotificationPreferences = Record<NotificationCategoryKey, boolean>;

export const NOTIFICATION_PREF_KEY = "tenderflow_pref_notification_categories_v1";
const DISPATCHED_TAGS_KEY = "tenderflow_dispatched_notifs_v1";

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  deadlines: true,
  approvals: true,
  payments: true,
  workOrders: true,
  siteAlerts: true,
  backupFailures: true,
};

export const NOTIFICATION_CATEGORIES: Array<{
  key: NotificationCategoryKey;
  label: string;
  description: string;
}> = [
  { key: "deadlines", label: "Tender Deadlines", description: "Reminders before submission and opening dates" },
  { key: "approvals", label: "Approval Requests", description: "Stage changes and approval decisions" },
  { key: "payments", label: "Payment Updates", description: "Fee and EMD payment verification changes" },
  { key: "workOrders", label: "Work Order Updates", description: "New work orders and approaching completion dates" },
  { key: "siteAlerts", label: "Site Alerts", description: "Delayed or blocked site reports and safety incidents" },
  { key: "backupFailures", label: "Backup Failures", description: "Alerts when a backup fails" },
];

export interface PushConfigResponse {
  configured: boolean;
  publicKey?: string;
  message?: string;
}

export function isNotificationApiSupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export function isPushApiSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export function getNotificationPermission(): NotificationPermission | "unsupported" {
  if (!isNotificationApiSupported()) return "unsupported";
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationPermission | "unsupported"> {
  if (!isNotificationApiSupported()) return "unsupported";
  return Notification.requestPermission();
}

export async function loadNotificationPreferences(): Promise<NotificationPreferences> {
  const stored = readPref<Partial<NotificationPreferences>>(NOTIFICATION_PREF_KEY, {});
  return {
    ...DEFAULT_NOTIFICATION_PREFERENCES,
    ...stored,
  };
}

export async function saveNotificationPreferences(prefs: NotificationPreferences): Promise<void> {
  writePref(NOTIFICATION_PREF_KEY, prefs);
}

function hasDispatchedTag(tag: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.sessionStorage.getItem(DISPATCHED_TAGS_KEY);
    const list: string[] = raw ? (JSON.parse(raw) as string[]) : [];
    return list.includes(tag);
  } catch {
    return false;
  }
}

function markDispatchedTag(tag: string): void {
  if (typeof window === "undefined") return;
  try {
    const raw = window.sessionStorage.getItem(DISPATCHED_TAGS_KEY);
    const list: string[] = raw ? (JSON.parse(raw) as string[]) : [];
    const next = [...list.filter((t) => t !== tag), tag].slice(-100);
    window.sessionStorage.setItem(DISPATCHED_TAGS_KEY, JSON.stringify(next));
  } catch {
    /* Ignore */
  }
}

export async function showLocalNotification(options: {
  title: string;
  body: string;
  category: NotificationCategoryKey;
  url?: string;
  tag?: string;
  force?: boolean;
}): Promise<boolean> {
  if (!isNotificationApiSupported() || Notification.permission !== "granted") {
    return false;
  }

  const prefs = await loadNotificationPreferences();
  if (!options.force && !prefs[options.category]) {
    return false;
  }

  const tag = options.tag ?? `tf-${options.category}-${options.title}`;
  if (!options.force && hasDispatchedTag(tag)) {
    return false;
  }
  markDispatchedTag(tag);

  const notifOptions: NotificationOptions = {
    body: options.body,
    icon: "/icons/icon-192x192.png",
    badge: "/icons/favicon-32x32.png",
    tag,
    data: { url: options.url ?? "/notifications" },
  };

  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg?.active) {
        await reg.showNotification(options.title, notifOptions);
        return true;
      }
    }
    const notif = new Notification(options.title, notifOptions);
    notif.onclick = () => {
      window.focus();
      if (options.url) window.location.href = options.url;
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
}

export async function fetchPushConfig(): Promise<PushConfigResponse> {
  try {
    const res = await fetch("/api/push/config", { cache: "no-store" });
    if (!res.ok) return { configured: false, message: "Could not reach push config endpoint." };
    return (await res.json()) as PushConfigResponse;
  } catch {
    return { configured: false, message: "Could not reach push config endpoint." };
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function subscribeToWebPush(
  publicKey: string,
  categories: NotificationPreferences,
): Promise<{ ok: boolean; error?: string }> {
  if (!isPushApiSupported()) {
    return { ok: false, error: "Web Push API is not supported in this browser." };
  }
  if (Notification.permission !== "granted") {
    return { ok: false, error: "Notification permission has not been granted." };
  }
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
    const res = await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...sub.toJSON(), categories }),
    });
    if (!res.ok) {
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      return { ok: false, error: payload.error ?? "Failed to register push subscription." };
    }
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Push subscription failed.",
    };
  }
}

export async function unsubscribeFromWebPush(): Promise<void> {
  if (!isPushApiSupported()) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      const endpoint = sub.endpoint;
      await sub.unsubscribe();
      await fetch("/api/push/subscribe", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint }),
      }).catch(() => {});
    }
  } catch {
    /* Non-fatal */
  }
}

export async function getActivePushSubscription(): Promise<PushSubscription | null> {
  if (!isPushApiSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    return (await reg?.pushManager.getSubscription()) ?? null;
  } catch {
    return null;
  }
}
