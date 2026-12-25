"use client";

import * as React from "react";

export function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex h-6 items-center rounded-[5px] border border-[var(--border)] bg-[var(--muted)] px-2 font-mono text-[13.5px] font-medium text-[var(--muted-foreground)]">
      {children}
    </kbd>
  );
}
