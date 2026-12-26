"use client";

import { AlertTriangle, Download, Info, RefreshCw, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { ConfirmDialog } from "@/components/common";
import { usePwaStore } from "@/store/usePwaStore";

const InstallPromptDialog = dynamic(
  () => import("./InstallPromptDialog").then((m) => m.InstallPromptDialog),
  { ssr: false },
);

export function PwaStatusBanner() {
  const installEvent = usePwaStore((s) => s.installEvent);
  const isStandalone = usePwaStore((s) => s.isStandalone);
  const isInstalled = usePwaStore((s) => s.isInstalled);
  const installDismissed = usePwaStore((s) => s.installDismissed);
  const dismissInstallBanner = usePwaStore((s) => s.dismissInstallBanner);
  const installDialogOpen = usePwaStore((s) => s.installDialogOpen);
  const setInstallDialogOpen = usePwaStore((s) => s.setInstallDialogOpen);
  const promptNativeInstall = usePwaStore((s) => s.promptNativeInstall);

  const waitingWorker = usePwaStore((s) => s.waitingWorker);
  const applyWaitingUpdate = usePwaStore((s) => s.applyWaitingUpdate);
  const unsavedChangesCount = usePwaStore((s) => s.unsavedChangesCount);

  const [confirmUpdateOpen, setConfirmUpdateOpen] = useState(false);
  const [bannersReady, setBannersReady] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setBannersReady(true), 8000);
    return () => window.clearTimeout(timer);
  }, []);

  const hasUnsaved = unsavedChangesCount > 0;

  const handleUpdateClick = () => {
    if (hasUnsaved) {
      setConfirmUpdateOpen(true);
      return;
    }
    applyWaitingUpdate();
  };

  const showUpdateBanner = Boolean(waitingWorker);
  const showInstallBanner = Boolean(
    bannersReady &&
      !waitingWorker &&
      installEvent &&
      !isStandalone &&
      !isInstalled &&
      !installDismissed,
  );

  return (
    <>
      {(showUpdateBanner || showInstallBanner) && (
        <div className="no-print pointer-events-none fixed inset-x-3 bottom-[calc(76px+env(safe-area-inset-bottom))] z-[80] flex flex-col gap-2 md:bottom-5 md:left-auto md:right-5 md:w-[400px]">
          {showUpdateBanner && (
            <div
              role="status"
              className="raised-box raised-box-info pointer-events-auto flex items-center gap-2.5 rounded-[12px] border border-[var(--info-border)] bg-[var(--card)] p-3 shadow-[var(--shadow-md)]"
            >
              {hasUnsaved ? (
                <AlertTriangle size={18} className="shrink-0 text-[var(--warning-fg)]" />
              ) : (
                <RefreshCw size={18} className="shrink-0 text-[var(--info-fg)]" />
              )}
              <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-[var(--foreground)]">
                {hasUnsaved
                  ? "Update ready — save your changes first."
                  : "A new version of TenderFlow is ready."}
              </span>
              <button
                type="button"
                className="btn primary sm shrink-0"
                onClick={handleUpdateClick}
              >
                <RefreshCw size={15} /> Update
              </button>
            </div>
          )}

          {showInstallBanner && (
            <div
              role="region"
              aria-label="Install TenderFlow app"
              className="raised-box pointer-events-auto flex items-center gap-2.5 rounded-[12px] border border-[var(--border)] bg-[var(--card)] p-3 shadow-[var(--shadow-md)]"
            >
              <Download size={18} className="shrink-0 text-[var(--primary-text)]" />
              <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-[var(--foreground)]">
                Install <strong>TenderFlow</strong> on your device.
              </span>
              <button
                type="button"
                className="compact-icon shrink-0"
                aria-label="Install guide"
                title="Install guide"
                onClick={() => setInstallDialogOpen(true)}
              >
                <Info size={17} />
              </button>
              <button
                type="button"
                className="btn primary sm shrink-0"
                onClick={() => void promptNativeInstall()}
              >
                Install
              </button>
              <button
                type="button"
                className="compact-icon shrink-0"
                aria-label="Dismiss install suggestion"
                onClick={dismissInstallBanner}
              >
                <X size={17} />
              </button>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirmUpdateOpen}
        onOpenChange={setConfirmUpdateOpen}
        title="Refresh while edits are open?"
        description="You currently have unsaved edits in progress. Updating now will reload the page and discard unsaved form inputs."
        confirmLabel="Update & Reload"
        onConfirm={() => {
          setConfirmUpdateOpen(false);
          applyWaitingUpdate();
        }}
      />

      {installDialogOpen && <InstallPromptDialog />}
    </>
  );
}
