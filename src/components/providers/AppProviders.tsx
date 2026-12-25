"use client";

import { useEffect, type ReactNode } from "react";
import { ThemeProvider, useTheme } from "next-themes";
import { Toaster } from "sonner";
import { ErrorBoundary } from "@/components/common/error-boundary";
import { useAppStore } from "@/store/useAppStore";
import { usePwaStore, type BeforeInstallPromptEvent } from "@/store/usePwaStore";

function ThemeMigration() {
  const { theme, setTheme } = useTheme();
  useEffect(() => {
    if (theme === "system") {
      const isDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      setTheme(isDark ? "dark" : "light");
    }
  }, [theme, setTheme]);
  return null;
}

function ThemedToaster() {
  const { resolvedTheme } = useTheme();
  return (
    <Toaster
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      position="top-right"
      richColors
      closeButton
      duration={3500}
      toastOptions={{
        style: {
          fontFamily: "var(--font-sans)",
          fontSize: "15px",
          lineHeight: "1.45",
          borderRadius: "12px",
          border: "1px solid var(--dialog-border)",
          boxShadow: "var(--shadow-md)",
        },
      }}
    />
  );
}

export function AppProviders({ children }: { children: ReactNode }) {
  const hydrate = useAppStore((s) => s.hydrate);
  const initEnvironment = usePwaStore((s) => s.initEnvironment);
  const setInstallEvent = usePwaStore((s) => s.setInstallEvent);
  const markInstalled = usePwaStore((s) => s.markInstalled);
  const setSwState = usePwaStore((s) => s.setSwState);

  // Check server session via /api/auth/session
  useEffect(() => {
    initEnvironment();
    void hydrate();
  }, [initEnvironment, hydrate]);

  // PWA install prompt listeners
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      markInstalled();
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [setInstallEvent, markInstalled]);

  // Service worker registration (production only, controlled updates)
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!("serviceWorker" in navigator)) {
      setSwState({ swStatus: "unsupported" });
      return;
    }
    if (process.env.NODE_ENV !== "production") {
      setSwState({ swStatus: "dev-disabled" });
      return;
    }
    setSwState({ swStatus: "registering" });
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((reg) => {
        if (reg.waiting) setSwState({ swStatus: "waiting", waitingWorker: reg.waiting });
        else if (reg.active) setSwState({ swStatus: "active" });
        else if (reg.installing) setSwState({ swStatus: "installed" });

        reg.addEventListener("updatefound", () => {
          const worker = reg.installing;
          if (!worker) return;
          worker.addEventListener("statechange", () => {
            if (worker.state === "installed" && navigator.serviceWorker.controller) {
              setSwState({ swStatus: "waiting", waitingWorker: worker });
            }
          });
        });
      })
      .catch((err) => {
        setSwState({
          swStatus: "error",
          swError: err instanceof Error ? err.message : "Service worker registration failed",
        });
      });
  }, [setSwState]);

  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="light"
      disableTransitionOnChange
      storageKey="tenderflow_theme"
    >
      <ThemeMigration />
      <ErrorBoundary>
        <ThemedToaster />
        {children}
      </ErrorBoundary>
    </ThemeProvider>
  );
}
