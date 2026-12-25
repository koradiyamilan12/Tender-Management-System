import { Suspense, type ReactNode } from "react";
import type { Metadata } from "next";
import { AppShell } from "@/components/layout/AppShell";
import { FullPageLoader } from "@/components/loading/Skeletons";

export const metadata: Metadata = {
  robots: { index: false, follow: false, nocache: true },
};

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <FullPageLoader
          title="Loading workspace…"
          description="Preparing navigation and local data"
        />
      }
    >
      <AppShell>{children}</AppShell>
    </Suspense>
  );
}
