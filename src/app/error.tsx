"use client";

import { AlertTriangle, House, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("TenderFlow route error:", error);
  }, [error]);

  return (
    <main className="hydration-screen">
      <div className="hydration-card">
        <div
          className="empty-icon-wrap mx-auto"
          style={{ background: "var(--danger-soft)", color: "var(--danger-fg)" }}
        >
          <AlertTriangle size={40} strokeWidth={1.6} />
        </div>
        <h2 className="m-0 mb-2 text-[22px] font-semibold text-[var(--foreground)]">
          Unable to load this screen
        </h2>
        <p className="muted m-0 mb-6 text-[15px] leading-relaxed">
          An unexpected issue prevented this page from opening. Your saved records have not been affected.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <button type="button" className="btn primary" onClick={reset}>
            <RotateCcw size={18} /> Try again
          </button>
          <Link className="btn secondary" href="/dashboard">
            <House size={18} /> Go to Dashboard
          </Link>
        </div>
      </div>
    </main>
  );
}
