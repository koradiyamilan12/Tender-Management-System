"use client";

import {
  Bell,
  BellRing,
  Download,
  FileArchive,
  RefreshCw,
  Smartphone,
  Trash2,
  Wifi,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Button,
  ConfirmDialog,
  PageHeader,
  Panel,
} from "@/components/common";
import { APP_VERSION } from "@/lib/app-info";
import { checkRealConnectivity } from "@/lib/pwa/connectivity";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  NOTIFICATION_CATEGORIES,
  fetchPushConfig,
  getActivePushSubscription,
  getNotificationPermission,
  isPushApiSupported,
  loadNotificationPreferences,
  requestNotificationPermission,
  saveNotificationPreferences,
  showLocalNotification,
  subscribeToWebPush,
  unsubscribeFromWebPush,
  type NotificationCategoryKey,
  type NotificationPreferences,
  type PushConfigResponse,
} from "@/lib/pwa/notifications";
import { usePwaStore } from "@/store/usePwaStore";
import { dateTime } from "@/utils/format";

async function clearStaticCaches(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if ("serviceWorker" in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg?.active) {
        const res = await new Promise<{ ok: boolean }>((resolve) => {
          const channel = new MessageChannel();
          const timer = window.setTimeout(() => resolve({ ok: false }), 4000);
          channel.port1.onmessage = (event: MessageEvent<{ ok: boolean }>) => {
            window.clearTimeout(timer);
            resolve(event.data);
          };
          reg.active?.postMessage({ type: "CLEAR_STATIC_CACHE" }, [channel.port2]);
        });
        if (res.ok) return true;
      }
    } catch {
      /* Fallback below */
    }
  }
  if ("caches" in window) {
    try {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((k) => k.startsWith("tenderflow-")).map((k) => caches.delete(k)),
      );
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function PwaSettingsView() {
  const {
    installEvent,
    isStandalone,
    isInstalled,
    platform,
    swStatus,
    swVersion,
    swError,
    waitingWorker,
    lastUpdateCheckAt,
    unsavedChangesCount,
    setInstallDialogOpen,
    promptNativeInstall,
    checkForUpdates,
    applyWaitingUpdate,
  } = usePwaStore();

  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [checkingNetwork, setCheckingNetwork] = useState(false);
  const [clearCacheConfirm, setClearCacheConfirm] = useState(false);

  const [notifPerm, setNotifPerm] = useState<NotificationPermission | "unsupported">("unsupported");
  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferences>(
    DEFAULT_NOTIFICATION_PREFERENCES,
  );
  const [pushConfig, setPushConfig] = useState<PushConfigResponse>({ configured: false });
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushSupported, setPushSupported] = useState(false);

  useEffect(() => {
    setNotifPerm(getNotificationPermission());
    setPushSupported(isPushApiSupported());
    void loadNotificationPreferences().then(setNotifPrefs);
    void fetchPushConfig().then(setPushConfig);
    void getActivePushSubscription().then((sub) => setPushSubscribed(Boolean(sub)));
  }, []);

  const swStatusLabel: Record<typeof swStatus, string> = {
    unsupported: "Not supported by this browser",
    "dev-disabled": "Update checks run in the installed app",
    registering: "Starting…",
    installed: "Starting…",
    active: "Running",
    waiting: "Update ready",
    error: `Error: ${swError ?? "Could not start"}`,
  };

  const handleCheckUpdate = async () => {
    if (swStatus === "dev-disabled") {
      toast.info("App updates are checked in the installed app.");
      return;
    }
    setCheckingUpdate(true);
    const hasUpdate = await checkForUpdates();
    setCheckingUpdate(false);
    if (hasUpdate) {
      toast.success("A new version of TenderFlow is ready to apply.");
    } else {
      toast.success("You are running the latest version of TenderFlow.");
    }
  };

  const handleVerifyNetwork = async () => {
    setCheckingNetwork(true);
    const reachable = await checkRealConnectivity();
    setCheckingNetwork(false);
    if (reachable) {
      toast.success("TenderFlow server is reachable.");
    } else {
      toast.warning("Cannot reach the server. Check your internet connection — live records need it.");
    }
  };

  const handleClearCache = async () => {
    const ok = await clearStaticCaches();
    setClearCacheConfirm(false);
    if (ok) {
      toast.success("Temporary files cleared.");
    } else {
      toast.error("Could not clear browser cache.");
    }
  };

  const handleRequestNotifications = async () => {
    const perm = await requestNotificationPermission();
    setNotifPerm(perm);
    if (perm === "granted") {
      toast.success("Browser notifications enabled.");
      void showLocalNotification({
        title: "TenderFlow Notifications Active",
        body: "You will receive enabled tender, approval, and site alerts.",
        category: "deadlines",
        url: "/settings/pwa",
        force: true,
      });
    } else if (perm === "denied") {
      toast.warning("Notifications were blocked by the browser. In-app alerts remain active.");
    }
  };

  const handleToggleNotifCategory = async (key: NotificationCategoryKey, checked: boolean) => {
    const next = { ...notifPrefs, [key]: checked };
    setNotifPrefs(next);
    await saveNotificationPreferences(next);
  };

  const handleToggleWebPush = async () => {
    if (pushSubscribed) {
      await unsubscribeFromWebPush();
      setPushSubscribed(false);
      toast.success("Push notifications turned off.");
      return;
    }
    if (!pushConfig.configured || !pushConfig.publicKey) {
      toast.info("Push notifications are not available on this server. In-app alerts still work.");
      return;
    }
    if (notifPerm !== "granted") {
      const perm = await requestNotificationPermission();
      setNotifPerm(perm);
      if (perm !== "granted") {
        toast.warning("Please allow notifications in your browser first.");
        return;
      }
    }
    const res = await subscribeToWebPush(pushConfig.publicKey, notifPrefs);
    if (res.ok) {
      setPushSubscribed(true);
      toast.success("Push notifications turned on.");
    } else {
      toast.error(res.error ?? "Could not turn on push notifications.");
    }
  };

  return (
    <>
      <PageHeader
        title="App Settings"
        description="Install TenderFlow on your device, check for updates, test your connection, and manage notifications."
        actions={
          <Link className="btn secondary" href="/settings">
            <FileArchive size={18} /> Settings &amp; Backup
          </Link>
        }
      />

      <div className="two-column" style={{ marginTop: 0 }}>
        <Panel
          title="Application & Updates"
          subtitle="Check whether the app is installed and whether an update is available."
        >
          <div className="key-values">
            <div className="key-value">
              <span>Installation Status</span>
              <strong>
                {isStandalone
                  ? "Installed (Standalone Mode)"
                  : isInstalled
                    ? "Installed"
                    : "Running in Browser"}
              </strong>
            </div>
            <div className="key-value">
              <span>Application Version</span>
              <strong className="font-mono">v{APP_VERSION}</strong>
            </div>
            <div className="key-value">
              <span>Detected Platform</span>
              <strong className="capitalize">{platform.replace(/-/g, " ")}</strong>
            </div>
            <div className="key-value">
              <span>App status</span>
              <strong>
                {swStatusLabel[swStatus]}
                {swVersion ? ` (v${swVersion})` : ""}
              </strong>
            </div>
            <div className="key-value">
              <span>Update Availability</span>
              <strong>{waitingWorker ? "Update ready to install" : "Up to date"}</strong>
            </div>
            <div className="key-value">
              <span>Last Update Check</span>
              <strong>{lastUpdateCheckAt ? dateTime(lastUpdateCheckAt) : "Not checked yet"}</strong>
            </div>
          </div>

          <div className="action-row" style={{ marginTop: 18 }}>
            {!isStandalone && !isInstalled && (
              installEvent ? (
                <Button variant="primary" onClick={() => void promptNativeInstall()}>
                  <Download size={18} /> Install TenderFlow
                </Button>
              ) : (
                <Button variant="primary" onClick={() => setInstallDialogOpen(true)}>
                  <Smartphone size={18} /> How to Install
                </Button>
              )
            )}
            <Button onClick={() => void handleCheckUpdate()} disabled={checkingUpdate}>
              <RefreshCw size={18} className={checkingUpdate ? "animate-spin" : undefined} />
              Check for Updates
            </Button>
            {waitingWorker && (
              <Button
                variant="primary"
                onClick={() => {
                  if (unsavedChangesCount > 0) {
                    toast.warning("Save your changes before applying the update.");
                    return;
                  }
                  applyWaitingUpdate();
                }}
              >
                <Download size={18} /> Apply Update
              </Button>
            )}
          </div>
        </Panel>

        <Panel
          title="Connection & Storage"
          subtitle="TenderFlow needs an internet connection for live records. Clearing temporary files does not delete your data."
        >
          <div className="key-values">
            <div className="key-value">
              <span>Data storage</span>
              <strong>Secure online storage</strong>
            </div>
          </div>

          <div className="action-row" style={{ marginTop: 18 }}>
            <Button onClick={() => void handleVerifyNetwork()} disabled={checkingNetwork}>
              <Wifi size={18} /> {checkingNetwork ? "Checking…" : "Check Connection"}
            </Button>
            <Button onClick={() => setClearCacheConfirm(true)}>
              <Trash2 size={18} /> Clear Temporary Files
            </Button>
          </div>
        </Panel>
      </div>

      <div style={{ marginTop: 18 }}>
        <Panel
          title="Notifications"
          subtitle="Choose which alerts you want. Notifications stay off until you enable them."
        >
          <div className="key-values" style={{ marginBottom: 16 }}>
            <div className="key-value">
              <span>Browser Permission</span>
              <strong className="capitalize">{notifPerm}</strong>
            </div>
            <div className="key-value">
              <span>Push notifications</span>
              <strong>
                {pushConfig.configured
                  ? pushSubscribed
                    ? "On — alerts sent to this device"
                    : "Available — not enabled on this device"
                  : "Not available — in-app alerts still work"}
              </strong>
            </div>
          </div>

          <div className="action-row" style={{ marginBottom: 18 }}>
            {notifPerm !== "granted" && notifPerm !== "unsupported" && (
              <Button variant="primary" onClick={() => void handleRequestNotifications()}>
                <BellRing size={18} /> Enable Browser Notifications
              </Button>
            )}
            {notifPerm === "granted" && (
              <Button
                onClick={() => {
                  void showLocalNotification({
                    title: "TenderFlow Test Alert",
                    body: "Browser notifications are working on this device.",
                    category: "deadlines",
                    url: "/settings/pwa",
                    force: true,
                  }).then((shown) => {
                    if (shown) toast.success("Test notification sent.");
                    else toast.info("Could not send the test notification. Check your device's notification settings.");
                  });
                }}
              >
                <Bell size={18} /> Send Test Notification
              </Button>
            )}
            {pushSupported && pushConfig.configured && (
              <Button onClick={() => void handleToggleWebPush()}>
                <BellRing size={18} />
                {pushSubscribed ? "Turn Off Push Alerts" : "Turn On Push Alerts"}
              </Button>
            )}
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {NOTIFICATION_CATEGORIES.map((cat) => (
              <label
                key={cat.key}
                className="flex cursor-pointer items-start gap-3 rounded-[10px] border border-[var(--border)] bg-[var(--surface-elevated)] p-3.5 transition-colors hover:border-[var(--border-strong)]"
              >
                <input
                  type="checkbox"
                  className="mt-1 h-[18px] w-[18px] accent-[var(--primary)]"
                  checked={notifPrefs[cat.key]}
                  onChange={(e) => void handleToggleNotifCategory(cat.key, e.target.checked)}
                />
                <span className="min-w-0">
                  <strong className="block text-[15.5px] text-[var(--foreground)]">{cat.label}</strong>
                  <span className="block text-[14px] text-[var(--muted-foreground)]">
                    {cat.description}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </Panel>
      </div>

      <ConfirmDialog
        open={clearCacheConfirm}
        onOpenChange={setClearCacheConfirm}
        title="Clear temporary files?"
        description="This removes temporary app files from this device. Your records and documents are not affected."
        confirmLabel="Clear Temporary Files"
        onConfirm={() => void handleClearCache()}
      />
    </>
  );
}
