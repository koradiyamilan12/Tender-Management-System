"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useMemo, useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { z } from "zod";
import { AppDialog, Button } from "@/components/common";
import { RhfInput, RhfSelect, RhfTextArea } from "@/components/forms/RhfFields";
import type { AnyEntity, Site, Tender, WorkOrder } from "@/types/domain";

export type FormValues = Record<string, string | number>;
export type ContextData = { tenders: Tender[]; sites: Site[]; workOrders: WorkOrder[] };

export type Field = {
  name: string;
  label: string;
  type?: "text" | "number" | "date" | "textarea" | "select" | "email" | "tel";
  required?: boolean;
  options?: (
    ctx: ContextData,
    values: FormValues,
    existing?: AnyEntity,
  ) => { value: string; label: string }[];
};

export type Configuration = {
  title: string;
  description: string;
  singular: string;
  fields: Field[];
  columns: string[];
  blank: () => FormValues;
  build: (
    values: FormValues,
    ctx: ContextData,
    id: string,
    existing?: AnyEntity,
  ) => AnyEntity;
};

function initialFor(entity: AnyEntity | undefined, config: Configuration): FormValues {
  if (!entity) return config.blank();
  const baseObj = config.blank();
  Object.entries(entity).forEach(([key, value]) => {
    if (typeof value === "string" || typeof value === "number") {
      baseObj[key] = value;
    }
  });
  return baseObj;
}

function buildZodSchema(config: Configuration) {
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const field of config.fields) {
    if (field.type === "number") {
      shape[field.name] = field.required
        ? z
            .number({ invalid_type_error: "Enter a valid number" })
            .min(0, "Must not be negative")
        : z.number().optional();
    } else if (field.name === "email") {
      shape[field.name] = field.required
        ? z.string().trim().email("Enter a valid email address")
        : z.string().optional();
    } else if (field.name === "mobile") {
      shape[field.name] = field.required
        ? z.string().trim().regex(/^\d{10}$/, "Enter a valid 10-digit mobile number")
        : z.string().optional();
    } else {
      shape[field.name] = field.required
        ? z.string().trim().min(1, `${field.label} is required`)
        : z.string().optional();
    }
  }
  return z.object(shape);
}

export function RecordEditor({
  open,
  onClose,
  config,
  ctx,
  entity,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  config: Configuration;
  ctx: ContextData;
  entity?: AnyEntity;
  onSave: (values: FormValues) => void | Promise<void>;
}) {
  "use no memo";
  const [saving, setSaving] = useState(false);
  const schema = useMemo(() => buildZodSchema(config), [config]);
  const methods = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: initialFor(entity, config),
  });

  useEffect(() => {
    if (open) {
      methods.reset(initialFor(entity, config));
    }
  }, [open, entity, config, methods]);

  const currentValues = methods.watch();

  return (
    <AppDialog
      open={open}
      onOpenChange={onClose}
      title={`${entity ? "Edit" : "Add"} ${config.singular}`}
      description="Fill in the details below and save. You can edit this record later."
    >
      <FormProvider {...methods}>
        <form
          onSubmit={methods.handleSubmit(async (vals) => {
            setSaving(true);
            try {
              await onSave(vals);
            } finally {
              setSaving(false);
            }
          })}
          noValidate
        >
          <div className="form-grid two">
            {config.fields.map((field) =>
              field.type === "textarea" ? (
                <RhfTextArea
                  key={field.name}
                  name={field.name}
                  label={field.label}
                  required={field.required}
                />
              ) : field.type === "select" ? (
                <RhfSelect
                  key={field.name}
                  name={field.name}
                  label={field.label}
                  required={field.required}
                  options={field.options?.(ctx, currentValues, entity) ?? []}
                />
              ) : (
                <RhfInput
                  key={field.name}
                  name={field.name}
                  label={field.label}
                  required={field.required}
                  type={field.type ?? "text"}
                />
              ),
            )}
          </div>
          <div className="form-actions">
            <Button type="button" variant="danger" onClick={onClose}>
              Cancel
            </Button>
            <Button type="button" variant="warning" onClick={() => methods.reset(initialFor(entity, config))}>
              Reset
            </Button>
            <Button type="submit" variant="success" loading={saving} loadingText="Saving…">
              Save {config.singular}
            </Button>
          </div>
        </form>
      </FormProvider>
    </AppDialog>
  );
}
