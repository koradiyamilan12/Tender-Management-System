"use client";

import {
  CheckCircle2,
  Download,
  Laptop,
  Share,
  Smartphone,
  PlusSquare,
  MoreVertical,
  Globe,
} from "lucide-react";
import { AppDialog, Button } from "@/components/common";
import { usePwaStore } from "@/store/usePwaStore";

export function InstallPromptDialog() {
  const open = usePwaStore((s) => s.installDialogOpen);
  const setOpen = usePwaStore((s) => s.setInstallDialogOpen);
  const installEvent = usePwaStore((s) => s.installEvent);
  const isStandalone = usePwaStore((s) => s.isStandalone);
  const isInstalled = usePwaStore((s) => s.isInstalled);
  const platform = usePwaStore((s) => s.platform);
  const promptNativeInstall = usePwaStore((s) => s.promptNativeInstall);

  const handleInstall = async () => {
    await promptNativeInstall();
  };

  return (
    <AppDialog
      open={open}
      onOpenChange={setOpen}
      title="Install TenderFlow"
      description="Add TenderFlow to your device for quick access and a full-screen experience."
      footer={
        <>
          <Button onClick={() => setOpen(false)}>Close</Button>
          {installEvent && !isStandalone && !isInstalled && (
            <Button variant="primary" onClick={() => void handleInstall()}>
              <Download size={18} /> Install TenderFlow
            </Button>
          )}
        </>
      }
    >
      {isStandalone || isInstalled ? (
        <div className="notice" style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <CheckCircle2 size={22} className="shrink-0 text-[var(--success)]" />
          <div>
            <strong>TenderFlow is already installed.</strong>
            <div className="small muted">
              You are running TenderFlow as an installed app, connected to secure online storage.
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {installEvent && (
            <div className="raised-box raised-box-primary rounded-[12px] border border-[var(--primary-border)] bg-[var(--primary-soft)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <strong className="block text-[15px] text-[var(--foreground)]">
                    One-click installation ready
                  </strong>
                  <span className="text-[15px] text-[var(--muted-foreground)]">
                    Add TenderFlow to your desktop or home screen in seconds.
                  </span>
                </div>
                <Button variant="primary" onClick={() => void handleInstall()}>
                  <Download size={18} /> Install Now
                </Button>
              </div>
            </div>
          )}

          <div className="grid gap-3">
            {/* iOS Safari */}
            <div
              className={`raised-box rounded-[12px] border p-4 ${
                platform === "ios-safari" || platform === "ios-other"
                  ? "raised-box-primary border-[var(--primary-border)] bg-[var(--primary-soft)]"
                  : "border-[var(--border)] bg-[var(--surface-elevated)]"
              }`}
            >
              <div className="flex items-center gap-2 font-semibold text-[var(--foreground)]">
                <Smartphone size={18} className="text-[var(--primary)]" />
                iPhone / iPad (Safari)
                {(platform === "ios-safari" || platform === "ios-other") && (
                  <span className="badge info ml-auto">Your device</span>
                )}
              </div>
              <ol className="mt-2.5 space-y-1.5 pl-5 text-[15px] text-[var(--muted-foreground)]">
                <li>Open TenderFlow in <strong>Safari</strong>.</li>
                <li>
                  Tap the <Share size={14} className="mx-0.5 inline align-text-bottom" />{" "}
                  <strong>Share</strong> button in the browser toolbar.
                </li>
                <li>
                  Scroll down and choose{" "}
                  <PlusSquare size={14} className="mx-0.5 inline align-text-bottom" />{" "}
                  <strong>Add to Home Screen</strong>.
                </li>
                <li>Tap <strong>Add</strong> in the top-right corner to install.</li>
              </ol>
            </div>

            {/* Android Chrome */}
            <div
              className={`raised-box rounded-[12px] border p-4 ${
                platform === "android-chrome"
                  ? "raised-box-primary border-[var(--primary-border)] bg-[var(--primary-soft)]"
                  : "border-[var(--border)] bg-[var(--surface-elevated)]"
              }`}
            >
              <div className="flex items-center gap-2 font-semibold text-[var(--foreground)]">
                <Smartphone size={18} className="text-[var(--success)]" />
                Android (Google Chrome)
                {platform === "android-chrome" && (
                  <span className="badge info ml-auto">Your device</span>
                )}
              </div>
              <ol className="mt-2.5 space-y-1.5 pl-5 text-[15px] text-[var(--muted-foreground)]">
                <li>
                  Tap the{" "}
                  <MoreVertical size={14} className="mx-0.5 inline align-text-bottom" />{" "}
                  <strong>menu icon</strong> (three dots) in Chrome.
                </li>
                <li>
                  Select <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                </li>
                <li>Confirm installation to launch TenderFlow standalone.</li>
              </ol>
            </div>

            {/* Desktop Chrome / Edge */}
            <div
              className={`raised-box rounded-[12px] border p-4 ${
                platform === "desktop-chrome-edge"
                  ? "raised-box-primary border-[var(--primary-border)] bg-[var(--primary-soft)]"
                  : "border-[var(--border)] bg-[var(--surface-elevated)]"
              }`}
            >
              <div className="flex items-center gap-2 font-semibold text-[var(--foreground)]">
                <Laptop size={18} className="text-[var(--approval)]" />
                Desktop (Chrome / Edge)
                {platform === "desktop-chrome-edge" && (
                  <span className="badge info ml-auto">Your browser</span>
                )}
              </div>
              <ol className="mt-2.5 space-y-1.5 pl-5 text-[15px] text-[var(--muted-foreground)]">
                <li>
                  Click the <strong>Install TenderFlow</strong> button in the address bar (or
                  browser menu → <strong>Save and share / Apps → Install TenderFlow</strong>).
                </li>
                <li>TenderFlow will open in its own dedicated window with taskbar/dock icon.</li>
              </ol>
            </div>

            {/* Firefox fallback */}
            {platform === "firefox" && (
              <div className="raised-box rounded-[12px] border border-[var(--border)] bg-[var(--surface-elevated)] p-4">
                <div className="flex items-center gap-2 font-semibold text-[var(--foreground)]">
                  <Globe size={18} className="text-[var(--warning)]" />
                  Mozilla Firefox
                  <span className="badge info ml-auto">Your browser</span>
                </div>
                <p className="mt-2 mb-0 text-[15px] text-[var(--muted-foreground)]">
                  Firefox does not support instant app installation. Bookmark
                  TenderFlow for quick access, or use Chrome or Edge for the installed app experience.
                </p>
              </div>
            )}
          </div>

          <div className="raised-box rounded-[10px] border border-[var(--border)] bg-[var(--muted)] px-3.5 py-2.5 text-[14px] text-[var(--muted-foreground)]">
            <strong>Installable app benefits:</strong> instant launch and a full-screen standalone layout.
          </div>
        </div>
      )}
    </AppDialog>
  );
}
