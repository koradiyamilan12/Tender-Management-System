"use client";

import { cn } from "@/lib/utils";

export function SkeletonBlock({ className }: { className?: string }) {
  return <div className={cn("tf-skeleton", className)} aria-hidden="true" />;
}

export function InlineLoader({ label = "Loading…" }: { label?: string }) {
  return (
    <span
      className="inline-flex items-center gap-2 text-[15px] font-medium text-[var(--muted-foreground)]"
      role="status"
    >
      <span className="tf-inline-spinner" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function ButtonLoader() {
  return <span className="tf-inline-spinner" aria-hidden="true" />;
}

export function FullPageLoader({
  title = "Loading TenderFlow…",
  description = "Connecting to your secure workspace",
}: {
  title?: string;
  description?: string;
}) {
  return (
    <div className="hydration-screen" role="status" aria-live="polite">
      <div className="hydration-card">
        <div className="tf-spinner" aria-hidden="true" />
        <h2 className="m-0 mb-1.5 text-[18px] font-semibold text-[var(--foreground)]">{title}</h2>
        <p className="m-0 text-[15.5px] text-[var(--muted-foreground)]">{description}</p>
      </div>
    </div>
  );
}

export function CardSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn("panel space-y-3 p-5", className)} aria-hidden="true">
      <div className="flex items-center justify-between gap-3">
        <SkeletonBlock className="h-4 w-28" />
        <SkeletonBlock className="h-10 w-10 rounded-[10px]" />
      </div>
      <SkeletonBlock className="h-8 w-24" />
      <SkeletonBlock className="h-3.5 w-36" />
    </div>
  );
}

export function ChartSkeleton({ height = 270 }: { height?: number }) {
  return (
    <div className="panel" aria-hidden="true">
      <div className="panel-head">
        <div className="space-y-2">
          <SkeletonBlock className="h-5 w-48" />
          <SkeletonBlock className="h-3.5 w-64" />
        </div>
      </div>
      <div className="panel-body">
        <div
          style={{ height }}
          className="tf-skeleton w-full rounded-[10px]"
          aria-hidden="true"
        />
      </div>
    </div>
  );
}

export function TableRowsSkeleton({ rows = 6, cols = 6 }: { rows?: number; cols?: number }) {
  const safeCols = Math.min(cols, 7);
  return (
    <div
      className="overflow-hidden rounded-[12px] border border-[var(--border)] bg-[var(--card)]"
      aria-busy="true"
      aria-label="Loading rows"
    >
      <div
        className="grid gap-3 border-b border-[var(--border)] bg-[var(--muted)] px-4 py-3.5"
        style={{ gridTemplateColumns: `repeat(${safeCols}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: safeCols }).map((_, i) => (
          <SkeletonBlock key={i} className="h-3.5 w-20" />
        ))}
      </div>
      <div className="divide-y divide-[var(--border)]">
        {Array.from({ length: rows }).map((_, r) => (
          <div
            key={r}
            className="grid items-center gap-3 px-4 py-4"
            style={{ gridTemplateColumns: `repeat(${safeCols}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: safeCols }).map((__, c) => (
              <SkeletonBlock
                key={c}
                className={cn("h-4", c === 0 ? "w-24" : c === 1 ? "w-4/5" : "w-3/5")}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function TableSkeleton({ rows = 6, cols = 6 }: { rows?: number; cols?: number }) {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading table data">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <SkeletonBlock className="h-8 w-52" />
          <SkeletonBlock className="h-4 w-80 max-w-full" />
        </div>
        <div className="flex gap-2">
          <SkeletonBlock className="h-10 w-24 rounded-[10px]" />
          <SkeletonBlock className="h-10 w-36 rounded-[10px]" />
        </div>
      </div>
      <div className="panel">
        <div className="panel-body space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <SkeletonBlock className="h-10 sm:col-span-2 rounded-[10px]" />
            <SkeletonBlock className="h-10 rounded-[10px]" />
            <SkeletonBlock className="h-10 rounded-[10px]" />
            <SkeletonBlock className="h-10 rounded-[10px]" />
          </div>
          <TableRowsSkeleton rows={rows} cols={cols} />
        </div>
      </div>
    </div>
  );
}

export function DetailSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading record details">
      <div className="flex flex-wrap items-center gap-2">
        <SkeletonBlock className="h-10 w-28 rounded-[10px]" />
        <SkeletonBlock className="h-10 w-24 rounded-[10px]" />
      </div>
      <div className="detail-hero">
        <div className="flex-1 space-y-2.5">
          <SkeletonBlock className="h-4 w-28" />
          <SkeletonBlock className="h-7 w-72 max-w-full" />
          <SkeletonBlock className="h-4 w-52" />
        </div>
        <div className="flex gap-2">
          <SkeletonBlock className="h-7 w-24 rounded-full" />
          <SkeletonBlock className="h-7 w-32 rounded-full" />
        </div>
      </div>
      <div className="panel p-6 space-y-4">
        <SkeletonBlock className="h-5 w-48" />
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-9">
          {Array.from({ length: 9 }).map((_, i) => (
            <div key={i} className="flex flex-col items-center gap-2">
              <SkeletonBlock className="h-9 w-9 rounded-full" />
              <SkeletonBlock className="h-3 w-14" />
            </div>
          ))}
        </div>
      </div>
      <div className="panel p-6">
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="space-y-2 border-b border-[var(--border)] pb-3">
              <SkeletonBlock className="h-3 w-24" />
              <SkeletonBlock className="h-4 w-48" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function FormSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading form">
      <div className="space-y-2">
        <SkeletonBlock className="h-8 w-64" />
        <SkeletonBlock className="h-4 w-96 max-w-full" />
      </div>
      <div className="panel">
        <div className="panel-body space-y-6">
          <SkeletonBlock className="h-12 w-full rounded-[10px]" />
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="space-y-2">
                <SkeletonBlock className="h-4 w-28" />
                <SkeletonBlock className="h-10 w-full rounded-[10px]" />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="space-y-2">
                <SkeletonBlock className="h-4 w-28" />
                <SkeletonBlock className="h-10 w-full rounded-[10px]" />
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-3 border-t border-[var(--border)] pt-5">
            <SkeletonBlock className="h-10 w-24 rounded-[10px]" />
            <SkeletonBlock className="h-10 w-36 rounded-[10px]" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function CalendarSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading calendar">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <SkeletonBlock className="h-8 w-52" />
          <SkeletonBlock className="h-4 w-80 max-w-full" />
        </div>
        <div className="flex gap-2">
          <SkeletonBlock className="h-10 w-24 rounded-[10px]" />
          <SkeletonBlock className="h-10 w-24 rounded-[10px]" />
        </div>
      </div>
      <div className="panel p-5 space-y-4">
        <div className="flex flex-wrap justify-between gap-3">
          <SkeletonBlock className="h-10 w-60 rounded-[10px]" />
          <SkeletonBlock className="h-10 w-52 rounded-[10px]" />
        </div>
        <div className="grid grid-cols-7 gap-1.5">
          {Array.from({ length: 35 }).map((_, i) => (
            <SkeletonBlock key={i} className="h-24 w-full rounded-[8px]" />
          ))}
        </div>
      </div>
    </div>
  );
}

export function NotificationSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="divide-y divide-[var(--border)]" aria-busy="true" aria-label="Loading notifications">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-start gap-3 py-4">
          <SkeletonBlock className="mt-1.5 h-2.5 w-2.5 rounded-full shrink-0" />
          <div className="flex-1 space-y-2">
            <SkeletonBlock className="h-4 w-2/5" />
            <SkeletonBlock className="h-3.5 w-4/5" />
            <SkeletonBlock className="h-3 w-32" />
          </div>
          <SkeletonBlock className="h-8 w-20 rounded-[8px] shrink-0" />
        </div>
      ))}
    </div>
  );
}

export function ActivitySkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="divide-y divide-[var(--border)]" aria-busy="true" aria-label="Loading activity">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-start gap-3 py-3.5">
          <SkeletonBlock className="mt-1.5 h-2.5 w-2.5 rounded-full shrink-0" />
          <div className="flex-1 space-y-1.5">
            <SkeletonBlock className="h-4 w-3/5" />
            <SkeletonBlock className="h-3 w-2/5" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function DocumentSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading documents">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <SkeletonBlock className="h-8 w-56" />
          <SkeletonBlock className="h-4 w-80 max-w-full" />
        </div>
        <SkeletonBlock className="h-10 w-36 rounded-[10px]" />
      </div>
      <div className="two-column" style={{ marginTop: 0 }}>
        <FormSkeleton />
        <div className="panel p-6">
          <TableRowsSkeleton rows={5} cols={4} />
        </div>
      </div>
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading dashboard">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <SkeletonBlock className="h-9 w-72 max-w-full" />
          <SkeletonBlock className="h-4 w-80 max-w-full" />
        </div>
        <div className="flex gap-2">
          <SkeletonBlock className="h-10 w-24 rounded-[10px]" />
          <SkeletonBlock className="h-10 w-36 rounded-[10px]" />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <CardSkeleton className="h-40" />
        <CardSkeleton className="h-40" />
        <CardSkeleton className="h-40" />
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <ChartSkeleton height={220} />
        <ChartSkeleton height={220} />
      </div>
    </div>
  );
}

export function SidebarSkeleton() {
  return (
    <div className="space-y-4 p-4" aria-hidden="true">
      <div className="flex items-center gap-3 pb-2">
        <SkeletonBlock className="h-10 w-10 rounded-[10px]" />
        <div className="flex-1 space-y-1.5">
          <SkeletonBlock className="h-4 w-24" />
          <SkeletonBlock className="h-3 w-32" />
        </div>
      </div>
      {Array.from({ length: 8 }).map((_, i) => (
        <SkeletonBlock key={i} className="h-10 w-full rounded-[10px]" />
      ))}
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading page">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <SkeletonBlock className="h-8 w-56" />
          <SkeletonBlock className="h-4 w-80 max-w-full" />
        </div>
        <SkeletonBlock className="h-10 w-36 rounded-[10px]" />
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
      </div>
      <div className="panel p-6">
        <TableRowsSkeleton rows={5} cols={5} />
      </div>
    </div>
  );
}
