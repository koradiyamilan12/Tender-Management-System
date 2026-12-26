"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ButtonLoader } from "@/components/loading/Skeletons";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "outline"
  | "ghost"
  | "danger"
  | "success"
  | "warning"
  | "excel"
  | "soft"
  | "link"
  | "icon";

export type ButtonSize = "sm" | "md" | "lg" | "icon";

export function Button({
  variant = "secondary",
  size = "md",
  loading = false,
  loadingText,
  disabled,
  children,
  className = "",
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  loadingText?: string;
  children: ReactNode;
}) {
  const sizeClass = size === "md" ? "" : size;
  return (
    <button
      type={type}
      className={cn("btn", variant, sizeClass, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading && <ButtonLoader />}
      {loading && loadingText ? loadingText : children}
    </button>
  );
}

export function IconButton({
  label,
  compact = false,
  danger = false,
  loading = false,
  disabled,
  className = "",
  type = "button",
  children,
  ...props
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> & {
  label: string;
  compact?: boolean;
  danger?: boolean;
  loading?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type={type}
      aria-label={label}
      title={props.title ?? label}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        compact ? "compact-icon" : "icon-btn",
        danger && "danger",
        className,
      )}
      {...props}
    >
      {loading ? <ButtonLoader /> : children}
    </button>
  );
}
