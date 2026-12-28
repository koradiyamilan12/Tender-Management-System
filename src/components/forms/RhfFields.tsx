"use client";

import { useId } from "react";
import { Controller, useFormContext } from "react-hook-form";
import { DatePicker } from "@/components/common/date-picker";
import { FormField } from "@/components/common/form-field";
import { Select } from "@/components/common/select";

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
  "use no memo";
  const inputId = useId();
  const {
    control,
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
      {type === "date" ? (
        <Controller
          name={name}
          control={control}
          render={({ field }) => (
            <DatePicker
              id={inputId}
              name={field.name}
              value={typeof field.value === "string" ? field.value : String(field.value ?? "")}
              onChange={field.onChange}
              onBlur={field.onBlur}
              placeholder={placeholder ?? "Pick a date"}
              readOnly={readOnly}
              required={required}
              min={typeof min === "string" ? min : undefined}
              max={typeof max === "string" ? max : undefined}
              aria-invalid={Boolean(errorText) || undefined}
            />
          )}
        />
      ) : (
        <input
          id={inputId}
          className="input"
          type={type}
          placeholder={placeholder ?? `Enter ${label}`}
          readOnly={readOnly}
          step={step}
          min={min}
          max={max}
          aria-invalid={Boolean(errorText) || undefined}
          {...register(name, type === "number" ? { valueAsNumber: true } : undefined)}
        />
      )}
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
  "use no memo";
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
        placeholder={placeholder ?? `Enter ${label}`}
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
  "use no memo";
  const inputId = useId();
  const {
    control,
    formState: { errors },
  } = useFormContext();
  const fieldError = errors[name]?.message;
  const errorText = typeof fieldError === "string" ? fieldError : undefined;
  const hasEmptyOption = options.some((option) => option.value === "");
  const menuOptions = !required && !hasEmptyOption
    ? [{ value: "", label: placeholder }, ...options]
    : options;

  return (
    <FormField
      label={label}
      htmlFor={inputId}
      required={required}
      hint={hint}
      error={errorText}
    >
      <Controller
        name={name}
        control={control}
        render={({ field }) => (
          <Select
            id={inputId}
            name={field.name}
            value={typeof field.value === "string" ? field.value : String(field.value ?? "")}
            onChange={field.onChange}
            onBlur={field.onBlur}
            options={menuOptions}
            placeholder={placeholder}
            required={required}
            aria-invalid={Boolean(errorText) || undefined}
          />
        )}
      />
    </FormField>
  );
}
