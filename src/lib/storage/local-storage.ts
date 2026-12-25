/**
 * Lightweight UI preferences persisted in localStorage.
 * NEVER store authentication tokens, business records, file binaries, or sensitive data here.
 */

const PREFIX = "tenderflow_pref_";

export const PREF_KEYS = {
  theme: `${PREFIX}theme`,
  sidebarCollapsed: `${PREFIX}sidebar_collapsed`,
  tenderFilters: `${PREFIX}tender_filters`,
  calendarView: `${PREFIX}calendar_view`,
  documentFilters: `${PREFIX}document_filters`,
  lastRoute: `${PREFIX}last_route`,
} as const;

function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

export function readPref<T>(key: string, fallback: T): T {
  if (!isBrowser()) return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writePref<T>(key: string, value: T): void {
  if (!isBrowser()) return;
  try {
    const serialized = JSON.stringify(value);
    if (serialized.length > 8 * 1024) {
      return;
    }
    window.localStorage.setItem(key, serialized);
  } catch {
    /* Non-fatal: UI preferences fall back to in-memory state. */
  }
}

export function removePref(key: string): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* Ignore storage errors */
  }
}

export function getThemePref(): "light" | "dark" {
  const theme = readPref<string>(PREF_KEYS.theme, "light");
  if (theme === "dark") return "dark";
  if (theme === "system") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return "light";
}

export function setThemePref(theme: "light" | "dark"): void {
  writePref(PREF_KEYS.theme, theme);
}

export function getSidebarCollapsedPref(): boolean {
  return readPref<boolean>(PREF_KEYS.sidebarCollapsed, false);
}

export function setSidebarCollapsedPref(collapsed: boolean): void {
  writePref(PREF_KEYS.sidebarCollapsed, collapsed);
}
