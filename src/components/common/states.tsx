"use client";

import { AlertTriangle, FileQuestion, Lock, RotateCcw } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "./button";

export function EmptyState({
  icon,
  title = "No records found",
  message = "Add a new entry or adjust your active filters to display information here.",
  action,
}: {
  icon?: ReactNode;
  title?: string;
  message?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty-icon-wrap" aria-hidden="true">
        {icon ?? <FileQuestion size={36} strokeWidth={1.6} />}
      </div>
      <h3>{title}</h3>
      <p>{message}</p>
      {action && <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = "Unable to load this information",
  message = "Check your internet connection and try again. Your saved records are safe.",
  onRetry,
  action,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
  action?: ReactNode;
}) {
  return (
    <div className="empty" role="alert">
      <div
        className="empty-icon-wrap"
        style={{ background: "var(--danger-soft)", color: "var(--danger-fg)" }}
        aria-hidden="true"
      >
        <AlertTriangle size={36} strokeWidth={1.6} />
      </div>
      <h3>{title}</h3>
      <p>{message}</p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
        {onRetry && (
          <Button variant="primary" onClick={onRetry}>
            <RotateCcw size={17} /> Try again
          </Button>
        )}
        {action}
      </div>
    </div>
  );
}

export function AccessDeniedState({
  title = "Access restricted",
  message = "Your current role does not have permission to view this section. Contact an Administrator if you need access.",
  action,
}: {
  title?: string;
  message?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty" role="alert">
      <div
        className="empty-icon-wrap"
        style={{ background: "var(--warning-soft)", color: "var(--warning-fg)" }}
        aria-hidden="true"
      >
        <Lock size={34} strokeWidth={1.6} />
      </div>
      <h3>{title}</h3>
      <p>{message}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}


