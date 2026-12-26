"use client";

import { create } from "zustand";
import { apiDelete, apiFetch, apiGet, apiPatch, apiPost, setCsrfToken } from "@/lib/api/client";
import {
  getSidebarCollapsedPref,
  getThemePref,
  setSidebarCollapsedPref,
  setThemePref,
} from "@/lib/storage/local-storage";
import { CURRENT_SCHEMA_VERSION } from "@/lib/app-info";
import type {
  AnyEntity,
  AppSettings,
  ModuleKey,
  User,
} from "@/types/domain";

export type ModuleVersionMap = Record<ModuleKey, number>;

const initialModuleVersions: ModuleVersionMap = {
  tenders: 0,
  bankGuarantees: 0,
  approvals: 0,
  payments: 0,
  agreements: 0,
  workOrders: 0,
  completions: 0,
  sites: 0,
  supervisors: 0,
  dailyUpdates: 0,
  documents: 0,
};

const ALL_MODULE_KEYS: ModuleKey[] = [
  "tenders",
  "bankGuarantees",
  "approvals",
  "payments",
  "agreements",
  "workOrders",
  "completions",
  "sites",
  "supervisors",
  "dailyUpdates",
  "documents",
];

export const API_ENDPOINT_FOR_MODULE: Record<ModuleKey, string> = {
  tenders: "/api/tenders",
  bankGuarantees: "/api/bank-guarantees",
  approvals: "/api/approvals",
  payments: "/api/payments",
  agreements: "/api/agreements",
  workOrders: "/api/work-orders",
  completions: "/api/completions",
  sites: "/api/sites",
  supervisors: "/api/supervisors",
  dailyUpdates: "/api/daily-updates",
  documents: "/api/documents",
};

export interface SessionUser extends User {
  orgId?: string;
  supervisorId?: string | null;
}

type StoreState = {
  settings: AppSettings;
  user: SessionUser | null;
  demoMode: boolean;
  unreadCount: number;
  hydrated: boolean;
  hydrating: boolean;
  initError: string | null;
  dataVersion: number;
  moduleVersions: ModuleVersionMap;
  notificationsVersion: number;
  auditVersion: number;
  hydrate: () => Promise<void>;
  refreshUnreadCount: () => Promise<void>;
  bumpDataVersion: (keys?: ModuleKey[]) => void;
  setSessionUser: (user: SessionUser | null, csrfToken?: string | null) => void;
  signOut: () => Promise<void>;
  addRecord: (
    key: ModuleKey,
    record: AnyEntity,
    action?: string,
    description?: string,
  ) => Promise<AnyEntity>;
  updateRecord: (
    key: ModuleKey,
    id: string,
    changes: Partial<AnyEntity>,
    action?: string,
    description?: string,
  ) => Promise<AnyEntity>;
  deleteRecord: (key: ModuleKey, id: string, description?: string) => Promise<void>;
  bulkDeleteRecords: (key: ModuleKey, ids: string[]) => Promise<number>;
  updateSettings: (changes: Partial<AppSettings>) => void;
  markNotification: (id: string, read: boolean) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  regenerateCalendarNotifications: () => Promise<void>;
};

const defaultSettings: AppSettings = {
  schemaVersion: CURRENT_SCHEMA_VERSION,
  sidebarCollapsed: false,
  theme: "light",
  initialized: true,
};

function bumpVersionsMap(current: ModuleVersionMap, keys: ModuleKey[]): ModuleVersionMap {
  const next = { ...current };
  for (const k of keys) next[k] = (next[k] ?? 0) + 1;
  return next;
}

let hydratePromise: Promise<void> | null = null;

export const useAppStore = create<StoreState>((set, get) => ({
  settings: defaultSettings,
  user: null,
  demoMode: false,
  unreadCount: 0,
  hydrated: false,
  hydrating: false,
  initError: null,
  dataVersion: 0,
  moduleVersions: { ...initialModuleVersions },
  notificationsVersion: 0,
  auditVersion: 0,

  hydrate: async () => {
    if (get().hydrated) return;
    if (hydratePromise) return hydratePromise;

    hydratePromise = (async () => {
      set({ hydrating: true, initError: null });
      const localTheme = getThemePref();
      const localCollapsed = getSidebarCollapsedPref();

      try {
        const res = await apiFetch<{
          authenticated: boolean;
          user: SessionUser | null;
          csrfToken: string | null;
          demoMode: boolean;
        }>("/api/auth/session", { skipAuthRedirect: true });

        setCsrfToken(res.csrfToken ?? null);

        let unreadCount = 0;
        let orgSettings: Partial<AppSettings> = {};
        if (res.authenticated && res.user) {
          const [notifRes, settingsRes] = await Promise.allSettled([
            apiGet<{ unreadCount: number }>("/api/notifications", { countOnly: "1" }),
            apiGet<Partial<AppSettings>>("/api/settings"),
          ]);
          if (notifRes.status === "fulfilled") {
            unreadCount = notifRes.value.unreadCount ?? 0;
          }
          if (settingsRes.status === "fulfilled") {
            orgSettings = settingsRes.value;
          }
        }

        set((state) => ({
          user: res.authenticated ? res.user : null,
          demoMode: Boolean(res.demoMode),
          unreadCount,
          settings: {
            ...defaultSettings,
            ...orgSettings,
            theme: localTheme,
            sidebarCollapsed: localCollapsed,
          },
          hydrated: true,
          hydrating: false,
          initError: null,
          dataVersion: state.dataVersion + 1,
          moduleVersions: bumpVersionsMap(state.moduleVersions, ALL_MODULE_KEYS),
        }));
      } catch (error) {
        set({
          user: null,
          hydrated: true,
          hydrating: false,
          initError: error instanceof Error ? error.message : "Could not reach TenderFlow server.",
          settings: {
            ...defaultSettings,
            theme: localTheme,
            sidebarCollapsed: localCollapsed,
          },
        });
      } finally {
        hydratePromise = null;
      }
    })();

    return hydratePromise;
  },

  refreshUnreadCount: async () => {
    if (!get().user) return;
    try {
      const res = await apiGet<{ unreadCount: number }>("/api/notifications", { countOnly: "1" });
      set({ unreadCount: res.unreadCount ?? 0 });
    } catch {
      /* Non-fatal */
    }
  },

  bumpDataVersion: (keys) => {
    set((state) => ({
      dataVersion: state.dataVersion + 1,
      moduleVersions: bumpVersionsMap(
        state.moduleVersions,
        keys && keys.length > 0 ? keys : ALL_MODULE_KEYS,
      ),
      notificationsVersion: state.notificationsVersion + 1,
      auditVersion: state.auditVersion + 1,
    }));
  },

  setSessionUser: (user, csrfToken) => {
    if (csrfToken !== undefined) setCsrfToken(csrfToken);
    set((state) => ({
      user,
      hydrated: true,
      initError: null,
      dataVersion: state.dataVersion + 1,
      moduleVersions: bumpVersionsMap(state.moduleVersions, ALL_MODULE_KEYS),
      notificationsVersion: state.notificationsVersion + 1,
      auditVersion: state.auditVersion + 1,
    }));
    if (user) {
      void get().refreshUnreadCount();
    } else {
      set({ unreadCount: 0 });
    }
  },

  signOut: async () => {
    try {
      await apiPost("/api/auth/logout");
    } catch {
      /* Clear client state regardless */
    }
    setCsrfToken(null);
    // Clear user-specific runtime caches in Cache Storage on logout
    if (typeof window !== "undefined" && "caches" in window) {
      try {
        const keys = await window.caches.keys();
        await Promise.all(
          keys
            .filter((k) => k.startsWith("tenderflow-pages-") || k.startsWith("tenderflow-runtime-"))
            .map((k) => window.caches.delete(k)),
        );
      } catch {
        /* Non-fatal */
      }
    }
    set({
      user: null,
      unreadCount: 0,
      moduleVersions: { ...initialModuleVersions },
    });
  },

  addRecord: async (key, record) => {
    const endpoint = API_ENDPOINT_FOR_MODULE[key];
    const res = await apiPost<{ item: AnyEntity }>(endpoint, record);
    const related: ModuleKey[] =
      key === "payments" || key === "agreements" || key === "workOrders" || key === "completions"
        ? [key, "tenders"]
        : [key];
    set((state) => ({
      dataVersion: state.dataVersion + 1,
      moduleVersions: bumpVersionsMap(state.moduleVersions, related),
      auditVersion: state.auditVersion + 1,
    }));
    return res.item;
  },

  updateRecord: async (key, id, changes) => {
    const endpoint = `${API_ENDPOINT_FOR_MODULE[key]}/${id}`;
    const res = await apiPatch<{ item: AnyEntity }>(endpoint, changes);
    const related: ModuleKey[] =
      key === "payments" || key === "agreements" || key === "workOrders" || key === "completions"
        ? [key, "tenders"]
        : [key];
    set((state) => ({
      dataVersion: state.dataVersion + 1,
      moduleVersions: bumpVersionsMap(state.moduleVersions, related),
      auditVersion: state.auditVersion + 1,
    }));
    return res.item;
  },

  deleteRecord: async (key, id) => {
    const endpoint = `${API_ENDPOINT_FOR_MODULE[key]}/${id}`;
    await apiDelete(endpoint);
    const related: ModuleKey[] =
      key === "payments" || key === "agreements" || key === "workOrders" || key === "completions"
        ? [key, "tenders"]
        : [key];
    set((state) => ({
      dataVersion: state.dataVersion + 1,
      moduleVersions: bumpVersionsMap(state.moduleVersions, related),
      auditVersion: state.auditVersion + 1,
    }));
  },

  bulkDeleteRecords: async (key, ids) => {
    if (key === "tenders") {
      const res = await apiPost<{ deletedCount: number }>("/api/tenders/bulk-delete", { ids });
      set((state) => ({
        dataVersion: state.dataVersion + 1,
        moduleVersions: bumpVersionsMap(state.moduleVersions, [key]),
        auditVersion: state.auditVersion + 1,
      }));
      return res.deletedCount;
    }
    let deleted = 0;
    for (const id of ids) {
      await apiDelete(`${API_ENDPOINT_FOR_MODULE[key]}/${id}`);
      deleted += 1;
    }
    set((state) => ({
      dataVersion: state.dataVersion + 1,
      moduleVersions: bumpVersionsMap(state.moduleVersions, [key]),
      auditVersion: state.auditVersion + 1,
    }));
    return deleted;
  },

  updateSettings: (changes) => {
    const nextSettings: AppSettings = { ...get().settings, ...changes };
    if (changes.theme) setThemePref(changes.theme);
    if (typeof changes.sidebarCollapsed === "boolean") {
      setSidebarCollapsedPref(changes.sidebarCollapsed);
    }
    set({ settings: nextSettings });

    // Persist non-UI org settings to D1 when user is Administrator
    const serverChanges: Record<string, unknown> = {};
    if (changes.maxUploadBytes !== undefined) serverChanges.maxUploadBytes = changes.maxUploadBytes;
    if (changes.allowedExtensions !== undefined) serverChanges.allowedExtensions = changes.allowedExtensions;
    if (Object.keys(serverChanges).length > 0 && get().user?.role === "Administrator") {
      void apiPatch("/api/settings", serverChanges).catch(() => {});
    }
  },

  markNotification: async (id, read) => {
    const res = await apiPost<{ unreadCount: number }>("/api/notifications", {
      action: "mark",
      id,
      read,
    });
    set((state) => ({
      unreadCount: res.unreadCount ?? state.unreadCount,
      notificationsVersion: state.notificationsVersion + 1,
    }));
  },

  markAllNotificationsRead: async () => {
    await apiPost("/api/notifications", { action: "markAllRead" });
    set((state) => ({
      unreadCount: 0,
      notificationsVersion: state.notificationsVersion + 1,
    }));
  },

  regenerateCalendarNotifications: async () => {
    try {
      const res = await apiPost<{ unreadCount: number }>("/api/notifications", {
        action: "regenerate",
      });
      set((state) => ({
        unreadCount: res.unreadCount ?? state.unreadCount,
        notificationsVersion: state.notificationsVersion + 1,
      }));
    } catch {
      /* Viewers cannot mutate notifications */
    }
  },
}));
