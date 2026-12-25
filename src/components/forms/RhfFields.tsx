"use client";

import { useId } from "react";
import { useFormContext } from "react-hook-form";
import { FormField } from "@/components/common/form-field";

export function RhfInput({
  name,
  label,
  required,
  type = "text",
  placeholder,
  readOnly = false,
  hint,
  step,
  min,
  max,
}: {
  name: string;
  label: string;
  required?: boolean;
  type?: string;
  placeholder?: string;
  readOnly?: boolean;
  hint?: string;
  step?: string | number;
  min?: string | number;
  max?: string | number;
}) {
  const inputId = useId();
  const {
    register,
    formState: { errors },
  } = useFormContext();
  const fieldError = errors[name]?.message;
  const errorText = typeof fieldError === "string" ? fieldError : undefined;

  return (
    <FormField
      label={label}
      htmlFor={inputId}
      required={required}
      hint={hint}
      error={errorText}
    >
      <input
        id={inputId}
        className="input"
        type={type}
        placeholder={placeholder}
        readOnly={readOnly}
        step={step}
        min={min}
        max={max}
        aria-invalid={Boolean(errorText) || undefined}
        {...register(name, type === "number" ? { valueAsNumber: true } : undefined)}
      />
    </FormField>
  );
}

export function RhfTextArea({
  name,
  label,
  required,
  placeholder,
  hint,
}: {
  name: string;
  label: string;
  required?: boolean;
  placeholder?: string;
  hint?: string;
}) {
  const inputId = useId();
  const {
    register,
    formState: { errors },
  } = useFormContext();
  const fieldError = errors[name]?.message;
  const errorText = typeof fieldError === "string" ? fieldError : undefined;

  return (
    <FormField
      label={label}
      htmlFor={inputId}
      required={required}
      hint={hint}
      error={errorText}
    >
      <textarea
        id={inputId}
        className="textarea"
        placeholder={placeholder}
        aria-invalid={Boolean(errorText) || undefined}
        {...register(name)}
      />
    </FormField>
  );
}

export function RhfSelect({
  name,
  label,
  required,
  options,
  placeholder = "Select an option…",
  hint,
}: {
  name: string;
  label: string;
  required?: boolean;
  options: Array<{ label: string; value: string }>;
  placeholder?: string;
  hint?: string;
}) {
  const inputId = useId();
  const {
    register,
    formState: { errors },
  } = useFormContext();
  const fieldError = errors[name]?.message;
  const errorText = typeof fieldError === "string" ? fieldError : undefined;

  return (
    <FormField
      label={label}
      htmlFor={inputId}
      required={required}
      hint={hint}
      error={errorText}
    >
      <select
        id={inputId}
        className="select"
        aria-invalid={Boolean(errorText) || undefined}
        {...register(name)}
      >
        <option value="">{placeholder}</option>
        {options.map((option) => (
          <option value={option.value} key={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </FormField>
  );
}
