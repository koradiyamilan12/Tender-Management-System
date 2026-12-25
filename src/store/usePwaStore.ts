"use client";

import { create } from "zustand";
import {
  detectPwaPlatform,
  isStandaloneDisplayMode,
  type PwaPlatform,
} from "@/lib/pwa/connectivity";

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export type SwStatus =
  | "unsupported"
  | "dev-disabled"
  | "registering"
  | "installed"
  | "active"
  | "waiting"
  | "error";

const INSTALL_DISMISSED_KEY = "tenderflow_pwa_install_dismissed_at";
const INSTALL_DISMISS_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function wasInstallRecentlyDismissed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(INSTALL_DISMISSED_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    return Number.isFinite(ts) && Date.now() - ts < INSTALL_DISMISS_TTL_MS;
  } catch {
    return false;
  }
}

interface PwaStoreState {
  installEvent: BeforeInstallPromptEvent | null;
  isStandalone: boolean;
  isInstalled: boolean;
  installDismissed: boolean;
  installDialogOpen: boolean;
  platform: PwaPlatform;

  swStatus: SwStatus;
  swVersion: string | null;
  swError: string | null;
  waitingWorker: ServiceWorker | null;
  lastUpdateCheckAt: string | null;

  unsavedChangesCount: number;

  initEnvironment: () => void;
  setInstallEvent: (event: BeforeInstallPromptEvent | null) => void;
  markInstalled: () => void;
  dismissInstallBanner: () => void;
  setInstallDialogOpen: (open: boolean) => void;
  promptNativeInstall: () => Promise<"accepted" | "dismissed" | "unavailable">;

  setSwState: (partial: Partial<Pick<PwaStoreState, "swStatus" | "swVersion" | "swError" | "waitingWorker" | "lastUpdateCheckAt">>) => void;
  checkForUpdates: () => Promise<boolean>;
  applyWaitingUpdate: () => void;

  registerUnsavedGuard: () => () => void;
}

export const usePwaStore = create<PwaStoreState>((set, get) => ({
  installEvent: null,
  isStandalone: false,
  isInstalled: false,
  installDismissed: false,
  installDialogOpen: false,
  platform: "other",

  swStatus: "unsupported",
  swVersion: null,
  swError: null,
  waitingWorker: null,
  lastUpdateCheckAt: null,

  unsavedChangesCount: 0,

  initEnvironment: () => {
    const standalone = isStandaloneDisplayMode();
    const platform = detectPwaPlatform();
    const dismissed = wasInstallRecentlyDismissed();
    set({
      isStandalone: standalone,
      isInstalled: standalone,
      platform,
      installDismissed: dismissed,
    });
  },

  setInstallEvent: (event) => set({ installEvent: event }),

  markInstalled: () => {
    set({ isInstalled: true, isStandalone: isStandaloneDisplayMode(), installEvent: null, installDialogOpen: false });
  },

  dismissInstallBanner: () => {
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(INSTALL_DISMISSED_KEY, String(Date.now()));
      } catch {
        /* Ignore */
      }
    }
    set({ installDismissed: true });
  },

  setInstallDialogOpen: (open) => set({ installDialogOpen: open }),

  promptNativeInstall: async () => {
    const event = get().installEvent;
    if (!event) return "unavailable";
    try {
      await event.prompt();
      const choice = await event.userChoice;
      if (choice.outcome === "accepted") {
        get().markInstalled();
      }
      set({ installEvent: null });
      return choice.outcome;
    } catch {
      return "unavailable";
    }
  },

  setSwState: (partial) => set(partial),

  checkForUpdates: async () => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return false;
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg) return false;
      await reg.update();
      set({ lastUpdateCheckAt: new Date().toISOString() });
      if (reg.waiting) {
        set({ waitingWorker: reg.waiting, swStatus: "waiting" });
        return true;
      }
      return false;
    } catch {
      return false;
    }
  },

  applyWaitingUpdate: () => {
    const worker = get().waitingWorker;
    if (!worker) return;
    if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
      let reloaded = false;
      navigator.serviceWorker.addEventListener(
        "controllerchange",
        () => {
          if (reloaded) return;
          reloaded = true;
          window.location.reload();
        },
        { once: true },
      );
    }
    worker.postMessage({ type: "SKIP_WAITING" });
    // Safety fallback if controllerchange doesn't fire (e.g., already uncontrolled)
    window.setTimeout(() => {
      window.location.reload();
    }, 2500);
  },

  registerUnsavedGuard: () => {
    set((s) => ({ unsavedChangesCount: s.unsavedChangesCount + 1 }));
    return () => {
      set((s) => ({ unsavedChangesCount: Math.max(0, s.unsavedChangesCount - 1) }));
    };
  },
}));
