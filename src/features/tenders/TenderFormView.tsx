"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, FileUp, RotateCcw, Save, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Breadcrumb, Button, PageHeader, Panel } from "@/components/common";
import { RhfInput, RhfSelect, RhfTextArea } from "@/components/forms/RhfFields";
import { validateFile } from "@/lib/storage/file-validation";
import { apiPatch, apiPost } from "@/lib/api/client";
import { useModuleRecords } from "@/hooks/useDbQueries";
import { useAppStore } from "@/store/useAppStore";
import { usePwaStore } from "@/store/usePwaStore";
import type { Site, Supervisor, Tender } from "@/types/domain";
import { formatErrorForUser } from "@/utils/errors";

const categories = [
  "Road & Bridge",
  "Building & Civil",
  "Water Supply",
  "Electrical",
  "Mechanical",
  "IT & Consultancy",
  "Civil Works",
  "Electrical Works",
  "Services",
].map((value) => ({ value, label: value }));

const tenderSchema = z
  .object({
    tenderId: z.string().trim().min(1, "Tender ID is required"),
    name: z.string().trim().min(1, "Tender name is required"),
    department: z.string().trim().min(1, "Department is required"),
    category: z.string().min(1, "Choose a category"),
    applicationDate: z.string().min(1, "Application date is required"),
    submissionDeadline: z.string().min(1, "Submission deadline is required"),
    description: z.string().optional(),
    amount: z
      .number({ invalid_type_error: "Enter a valid amount" })
      .positive("Amount must be greater than zero"),
    emdAmount: z
      .number({ invalid_type_error: "Enter a valid EMD amount" })
      .min(0, "Must not be negative"),
    feeAmount: z
      .number({ invalid_type_error: "Enter a valid fee" })
      .min(0, "Must not be negative"),
    siteName: z.string().trim().min(1, "Site name is required"),
    district: z.string().trim().min(1, "District is required"),
    taluka: z.string().optional(),
    supervisorId: z.string(),
    assignedEmployee: z.string().trim(),
    notes: z.string().optional(),
  })
  .refine((v) => !v.applicationDate || !v.submissionDeadline || v.submissionDeadline >= v.applicationDate, {
    message: "Deadline must be on or after application date",
    path: ["submissionDeadline"],
  });

type TenderFormValues = z.infer<typeof tenderSchema>;

function defaultValuesFor(tender?: Tender): TenderFormValues {
  if (tender) {
    return {
      tenderId: tender.tenderId,
      name: tender.name,
      department: tender.department,
      category: tender.category,
      applicationDate: tender.applicationDate,
      submissionDeadline: tender.submissionDeadline,
      description: tender.description ?? "",
      amount: tender.amount,
      emdAmount: tender.emdAmount,
      feeAmount: tender.feeAmount,
      siteName: tender.siteName,
      district: tender.district,
      taluka: tender.taluka ?? "",
      supervisorId: tender.supervisorId ?? "",
      assignedEmployee: tender.assignedEmployee,
      notes: tender.notes ?? "",
    };
  }
  return {
    tenderId: "",
    name: "",
    department: "",
    category: "",
    applicationDate: "",
    submissionDeadline: "",
    description: "",
    amount: 0,
    emdAmount: 0,
    feeAmount: 0,
    siteName: "",
    district: "",
    taluka: "",
    supervisorId: "",
    assignedEmployee: "",
    notes: "",
  };
}

export function TenderFormView({ tender }: { tender?: Tender }) {
  const router = useRouter();
  const { data: sites } = useModuleRecords<Site>("sites");
  const { data: supervisors } = useModuleRecords<Supervisor>("supervisors");
  const bumpDataVersion = useAppStore((s) => s.bumpDataVersion);
  const settings = useAppStore((s) => s.settings);
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const methods = useForm<TenderFormValues>({
    resolver: zodResolver(tenderSchema),
    defaultValues: defaultValuesFor(tender),
  });

  const { handleSubmit, reset, formState } = methods;
  const registerUnsavedGuard = usePwaStore((s) => s.registerUnsavedGuard);

  useEffect(() => {
    if (!formState.isDirty && !saving) return;
    return registerUnsavedGuard();
  }, [formState.isDirty, saving, registerUnsavedGuard]);

  const save = async (formValues: TenderFormValues, submit: boolean) => {
    if (file) {
      try {
        validateFile(file, {
          maxBytes: settings.maxUploadBytes,
          allowedExtensions: settings.allowedExtensions,
        });
      } catch (error) {
        toast.error(formatErrorForUser(error));
        return;
      }
    }

    setSaving(true);
    try {
      const trimmedSiteName = formValues.siteName.trim();
      const site =
        sites.find((item) => item.name.toLowerCase() === trimmedSiteName.toLowerCase()) ??
        (tender?.siteId && tender.siteName.trim().toLowerCase() === trimmedSiteName.toLowerCase()
          ? sites.find((item) => item.id === tender.siteId)
          : undefined);
      const supervisor = supervisors.find((item) => item.id === formValues.supervisorId);
      // Only inherit the previous site/supervisor snapshot fields when the same
      // site name or supervisor selection is still in place; otherwise the old
      // snapshot would go stale next to the new (or cleared) link.
      const sameSiteName = Boolean(
        tender &&
          tender.siteName.trim().toLowerCase() === trimmedSiteName.toLowerCase(),
      );
      const supervisorSelected = formValues.supervisorId.trim().length > 0;

      const payload = {
        tenderId: formValues.tenderId.trim(),
        tenderNumber: tender?.tenderNumber || formValues.tenderId.trim(),
        name: formValues.name.trim(),
        referenceNumber: tender?.referenceNumber ?? "",
        department: formValues.department.trim(),
        organization: tender?.organization ?? "Gujarat Public Works Authority",
        category: formValues.category,
        tenderType: tender?.tenderType ?? "Open Tender",
        description: formValues.description ?? "",
        applicationDate: formValues.applicationDate,
        submissionDeadline: formValues.submissionDeadline,
        openingDate: tender?.openingDate ?? "",
        amount: Number(formValues.amount),
        emdAmount: Number(formValues.emdAmount),
        feeAmount: Number(formValues.feeAmount),
        securityDeposit: tender?.securityDeposit ?? Math.round(Number(formValues.amount) * 0.05),
        validityDays: tender?.validityDays ?? 120,
        paymentMode: tender?.paymentMode ?? "NEFT",
        financialRemarks: tender?.financialRemarks ?? "",
        siteId:
          site?.id ??
          (tender?.siteId && tender.siteName.trim().toLowerCase() === trimmedSiteName.toLowerCase()
            ? tender.siteId
            : null),
        siteName: site?.name ?? trimmedSiteName,
        siteAddress: site?.address ?? (sameSiteName ? (tender?.siteAddress ?? "") : ""),
        district: formValues.district.trim(),
        taluka: formValues.taluka ?? "",
        city: site?.city ?? (sameSiteName ? (tender?.city ?? "") : ""),
        state: site?.state ?? (sameSiteName ? (tender?.state ?? "Gujarat") : "Gujarat"),
        pinCode: site?.pinCode ?? (sameSiteName ? (tender?.pinCode ?? "") : ""),
        supervisorId: supervisor?.id ?? (formValues.supervisorId.trim() || null),
        supervisorName:
          supervisor?.name ?? (supervisorSelected ? (tender?.supervisorName ?? "") : ""),
        siteContact:
          supervisor?.mobile ?? (supervisorSelected ? (tender?.siteContact ?? "") : ""),
        assignedEmployee: formValues.assignedEmployee.trim(),
        notes: formValues.notes ?? "",
        internalRemarks: tender?.internalRemarks ?? "",
        submit,
        ...(tender?.revision ? { expectedRevision: tender.revision } : {}),
      };

      const res = tender
        ? await apiPatch<{ item: Tender }>(`/api/tenders/${tender.id}`, payload)
        : await apiPost<{ item: Tender }>("/api/tenders", payload);
      const target = res.item;

      let uploadFailed = false;
      if (file) {
        try {
          const fd = new FormData();
          fd.append("file", file);
          fd.append("tenderId", target.id);
          fd.append("title", `Tender attachment — ${target.tenderId}`);
          fd.append("category", "Tender Documents");
          fd.append("description", "Tender registration attachment.");
          await apiPost("/api/documents/upload", fd);
        } catch (uploadErr) {
          uploadFailed = true;
          toast.warning(
            `Tender saved, but attachment upload failed: ${formatErrorForUser(uploadErr)}`,
          );
        }
      }

      bumpDataVersion(file && !uploadFailed ? ["tenders", "documents"] : ["tenders"]);
      if (!uploadFailed) {
        toast.success(
          tender
            ? "Tender updated successfully."
            : submit
              ? "Tender submitted successfully."
              : "Tender draft saved successfully.",
        );
      }
      router.push(`/tenders/${target.id}`);
    } catch (error) {
      toast.error(formatErrorForUser(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormProvider {...methods}>
      <form onSubmit={handleSubmit((vals) => void save(vals, true))} noValidate>
        {tender && (
          <Breadcrumb
            items={[
              { label: "Dashboard", href: "/dashboard" },
              { label: "Tenders", href: "/tenders" },
              { label: tender.tenderId, href: `/tenders/${tender.id}` },
              { label: "Edit" },
            ]}
          />
        )}
        {!tender && (
          <Breadcrumb
            items={[
              { label: "Dashboard", href: "/dashboard" },
              { label: "Tenders", href: "/tenders" },
              { label: "Register Tender" },
            ]}
          />
        )}
        <PageHeader
          title={tender ? "Edit Tender" : "Register Tender"}
          description={
            tender
              ? "Update the tender details below."
              : "Fill in the tender details below. You can save a draft and submit it later."
          }
        />
        <Panel>
          <p className="tender-form-intro">
            Fill in the tender details below. Fields marked * are required.
            You can save a draft at any time and finish it later.
          </p>
          <section className="form-section">
            <h3 className="form-section-title">1. Tender Information</h3>
            <div className="form-grid">
              <RhfInput
                name="tenderId"
                label="Tender Number"
                required
                placeholder="e.g., GTD/2026/016"
              />
              <RhfInput
                name="name"
                label="Tender Name"
                required
                placeholder="e.g., Construction of road from…"
              />
              <RhfInput name="department" label="Department" required />
              <RhfSelect
                name="category"
                label="Tender Category"
                required
                options={categories}
              />
              <RhfInput
                name="applicationDate"
                label="Application Date"
                required
                type="date"
              />
              <RhfInput
                name="submissionDeadline"
                label="Submission Deadline"
                required
                type="date"
              />
            </div>
            <div className="form-grid one" style={{ marginTop: 16 }}>
              <RhfTextArea name="description" label="Tender Description" />
            </div>
          </section>
          <section className="form-section">
            <h3 className="form-section-title">2. Financial Details</h3>
            <div className="form-grid">
              <RhfInput
                name="amount"
                label="Estimated Tender Amount (₹)"
                required
                type="number"
                placeholder="e.g., 1250000"
              />
              <RhfInput
                name="emdAmount"
                label="EMD Amount (₹)"
                required
                type="number"
                placeholder="e.g., 25000"
              />
              <RhfInput
                name="feeAmount"
                label="Tender Fee (₹)"
                required
                type="number"
                placeholder="e.g., 500"
              />
            </div>
          </section>
          <section className="form-section">
            <h3 className="form-section-title">3. Project Site & Supervisor</h3>
            <div className="form-grid">
              <RhfInput name="siteName" label="Project Site" required />
              <RhfInput name="district" label="District" required />
              <RhfInput name="taluka" label="Taluka" />
              <RhfSelect
                name="supervisorId"
                label="Assigned Supervisor"
                options={supervisors.map((item) => ({
                  value: item.id,
                  label: `${item.name} — ${item.supervisorId}`,
                }))}
              />
              <RhfInput
                name="assignedEmployee"
                label="Assigned Employee"
                placeholder="Employee responsible for this tender"
              />
            </div>
          </section>
          <section className="form-section">
            <h3 className="form-section-title">4. Documents & Notes</h3>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="supporting-document-input">
                  Supporting Document <span className="muted">(optional)</span>
                </label>
                <input
                  id="supporting-document-input"
                  className="input"
                  style={{ paddingTop: 9 }}
                  type="file"
                  aria-describedby="supporting-document-hint"
                  onChange={(event) =>
                    setFile(event.currentTarget.files?.[0] ?? null)
                  }
                />
                <p id="supporting-document-hint" className="small muted mt-1">
                  Accepted file types and size limits are set in Settings.
                </p>
                {file && (
                  <div className="small muted mt-2 flex items-center gap-1.5">
                    <FileUp size={18} className="shrink-0" />
                    <span>{file.name} ({Math.ceil(file.size / 1024)} KB)</span>
                  </div>
                )}
              </div>
              <RhfTextArea name="notes" label="Tender Notes" />
            </div>
          </section>
          <p className="small muted" style={{ margin: "0 0 12px" }}>
            &ldquo;Save as Draft&rdquo; keeps the tender private. &ldquo;Submit Tender&rdquo; sends it for
            department verification and starts the approval process.
          </p>
          <div className="form-actions">
            <Button type="button" variant="danger" onClick={() => router.back()}>
              <ArrowLeft size={18} /> Cancel
            </Button>
            <Button
              type="button"
              variant="warning"
              onClick={() => {
                reset(defaultValuesFor(tender));
                setFile(null);
              }}
            >
              <RotateCcw size={18} /> Reset
            </Button>
            {(!tender || tender.workflowStage === "Draft") && (
              <Button
                type="button"
                variant="primary"
                loading={saving}
                onClick={handleSubmit((vals) => void save(vals, false))}
              >
                <Save size={18} /> Save as Draft
              </Button>
            )}
            <Button type="submit" variant="success" loading={saving} loadingText="Saving…">
              <Send size={17} /> {tender ? "Update Tender" : "Submit Tender"}
            </Button>
          </div>
        </Panel>
      </form>
    </FormProvider>
  );
}
