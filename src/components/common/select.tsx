"use client";

import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Check, ChevronsUpDown } from "lucide-react";
import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps {
  id?: string;
  name?: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  contentClassName?: string;
  style?: CSSProperties;
  size?: "default" | "sm";
  align?: "start" | "center" | "end";
  "aria-label"?: string;
  "aria-invalid"?: boolean;
  "aria-required"?: boolean;
}

export function Select({
  id,
  name,
  value,
  onChange,
  onBlur,
  options,
  placeholder = "Select an option…",
  disabled = false,
  required = false,
  className,
  contentClassName,
  style,
  size = "default",
  align = "start",
  "aria-label": ariaLabel,
  "aria-invalid": ariaInvalid,
  "aria-required": ariaRequired,
}: SelectProps) {
  const selectedOption = options.find((opt) => opt.value === value);
  const displayLabel = selectedOption?.label ?? placeholder ?? "";
  const isPlaceholder = !selectedOption && Boolean(placeholder);

  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild disabled={disabled}>
        <button
          id={id}
          name={name}
          type="button"
          disabled={disabled}
          aria-label={ariaLabel}
          data-invalid={ariaInvalid ? "true" : undefined}
          data-required={ariaRequired ?? required ? "true" : undefined}
          onBlur={onBlur}
          className={cn("select-trigger", size === "sm" && "sm", className)}
          style={style}
        >
          <span className={cn("select-trigger-label", isPlaceholder && "is-placeholder")}>
            {displayLabel}
          </span>
          <ChevronsUpDown className="select-trigger-chevron" size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </DropdownMenu.Trigger>

      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align={align}
          sideOffset={4}
          collisionPadding={8}
          className={cn("select-content", contentClassName)}
        >
          {options.length === 0 ? (
            <div className={cn("select-empty", size === "sm" && "sm")}>
              No options available
            </div>
          ) : (
            <DropdownMenu.RadioGroup value={value} onValueChange={onChange}>
              {options.map((option) => (
                <DropdownMenu.RadioItem
                  key={option.value}
                  value={option.value}
                  disabled={option.disabled}
                  className={cn("select-item", size === "sm" && "sm")}
                >
                  <span className="select-item-label">{option.label}</span>
                  <span className="select-item-indicator" aria-hidden="true">
                    <DropdownMenu.ItemIndicator>
                      <Check size={16} strokeWidth={2} />
                    </DropdownMenu.ItemIndicator>
                  </span>
                </DropdownMenu.RadioItem>
              ))}
            </DropdownMenu.RadioGroup>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
