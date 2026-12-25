"use client";

import * as Tooltip from "@radix-ui/react-tooltip";
import { ArrowUpRight, Info } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function StatCard({
  label,
  value,
  note,
  icon,
  tone = "default",
  tooltip,
  href,
  loading = false,
}: {
  label: string;
  value: string | number;
  note?: string;
  icon?: ReactNode;
  tone?: "default" | "blue" | "green" | "amber" | "red" | "purple";
  tooltip?: string;
  href?: string;
  loading?: boolean;
}) {
  const inner = (
    <>
      <div className="stat-head">
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <span className="truncate">{label}</span>
          {tooltip && (
            <Tooltip.Root>
              <Tooltip.Trigger asChild>
                <button
                  type="button"
                  aria-label={`About ${label}`}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  className="inline-flex h-5.5 w-5.5 shrink-0 items-center justify-center rounded-full text-[var(--muted-foreground)] transition-colors hover:bg-[var(--accent)] hover:text-[var(--foreground)]"
                >
                  <Info size={14} />
                </button>
              </Tooltip.Trigger>
              <Tooltip.Portal>
                <Tooltip.Content
                  side="top"
                  sideOffset={6}
                  className="z-[100] max-w-[260px] rounded-[10px] border border-[var(--dialog-border)] bg-[var(--surface-active)] px-3 py-2 text-[14.5px] leading-snug text-[var(--popover-foreground)] shadow-[var(--shadow-md)]"
                >
                  {tooltip}
                </Tooltip.Content>
              </Tooltip.Portal>
            </Tooltip.Root>
          )}
        </span>
        {icon && (
          <span className={cn("stat-icon", tone !== "default" && tone)} aria-hidden="true">
            {icon}
          </span>
        )}
      </div>
      {loading ? (
        <div className="mt-3.5 space-y-2" aria-hidden="true">
          <div className="tf-skeleton h-8 w-24 rounded-[8px]" />
          <div className="tf-skeleton h-3.5 w-32 rounded-[6px]" />
        </div>
      ) : (
        <>
          <div className="stat-value">{value}</div>
          {(note || href) && (
            <div className="stat-note flex items-center justify-between gap-2">
              <span className="truncate">{note}</span>
              {href && (
                <ArrowUpRight
                  size={14}
                  className="shrink-0 text-[var(--muted-foreground)] opacity-0 transition-opacity group-hover:opacity-100"
                  aria-hidden="true"
                />
              )}
            </div>
          )}
        </>
      )}
    </>
  );

  if (href) {
    return (
      <Link
        href={href}
        prefetch={false}
        className="stat-card interactive group no-underline"
      >
        {inner}
      </Link>
    );
  }

  return <article className="stat-card">{inner}</article>;
}
