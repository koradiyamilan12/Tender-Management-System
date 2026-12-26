"use client";

import { Check, Minus } from "lucide-react";
import { forwardRef, useEffect, useRef, type InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "size"> {
  indeterminate?: boolean;
  size?: "default" | "sm";
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(
  ({ className, indeterminate = false, size = "default", ...props }, forwardedRef) => {
    const innerRef = useRef<HTMLInputElement | null>(null);

    useEffect(() => {
      if (innerRef.current) {
        innerRef.current.indeterminate = indeterminate;
      }
    }, [indeterminate]);

    const setRef = (node: HTMLInputElement | null) => {
      innerRef.current = node;
      if (typeof forwardedRef === "function") {
        forwardedRef(node);
      } else if (forwardedRef) {
        forwardedRef.current = node;
      }
    };

    return (
      <span className={cn("tf-checkbox", size === "sm" && "sm", className)}>
        <input
          {...props}
          ref={setRef}
          type="checkbox"
          className="tf-checkbox-input"
          data-indeterminate={indeterminate ? "true" : undefined}
        />
        <span className="tf-checkbox-box" aria-hidden="true">
          <Check className="tf-checkbox-check" size={size === "sm" ? 12 : 13} strokeWidth={2.75} />
          <Minus className="tf-checkbox-minus" size={size === "sm" ? 12 : 13} strokeWidth={2.75} />
        </span>
      </span>
    );
  },
);

Checkbox.displayName = "Checkbox";
