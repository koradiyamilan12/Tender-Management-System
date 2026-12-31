"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, FileSpreadsheet, Landmark, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import {
  AppDialog,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  PageHeader,
  Panel,
  SearchInput,
  Select,
  StatusBadge,
} from "@/components/common";
import { InlineLoader, TableRowsSkeleton } from "@/components/loading/Skeletons";
import { RhfInput, RhfSelect, RhfTextArea } from "@/components/forms/RhfFields";
import { useDebouncedValue, useModuleRecords } from "@/hooks/useDbQueries";
import { useAppStore } from "@/store/useAppStore";
import type { BankGuarantee, Tender } from "@/types/domain";
import { downloadXlsx } from "@/utils/export";
import { currency, date, generateId, recordStamp } from "@/utils/format";

const guaranteeTypes = [
  "Bid Security",
  "Performance",
  "Advance Payment",
  "Retention",
  "Mobilization",
].map((value) => ({ value, label: value }));

const guaranteeStatuses = [
  "Active",
  "Expiring Soon",
  "Expired",
  "Released",
  "Cancelled",
  "Claimed",
].map((value) => ({ value, label: value }));

const confirmationStatuses = ["Pending", "Confirmed", "Rejected"].map(
  (value) => ({ value, label: value }),
);

const bgSchema = z
  .object({
    guaranteeId: z.string().trim().min(1, "Guarantee ID is required"),
    guaranteeNumber: z.string().trim().min(1, "Bank guarantee number is required"),
    tenderId: z.string().min(1, "Select a tender"),
    guaranteeType: z.enum([
      "Bid Security",
      "Performance",
      "Advance Payment",
      "Retention",
      "Mobilization",
    ]),
    beneficiary: z.string().trim().min(1, "Beneficiary is required"),
    applicant: z.string().trim().min(1, "Applicant is required"),
    issuingBank: z.string().trim().min(1, "Issuing bank is required"),
    bankBranch: z.string().trim().min(1, "Bank branch is required"),
    guaranteeAmount: z
      .number({ invalid_type_error: "Enter a valid amount" })
      .positive("Amount must be greater than zero"),
    issueDate: z.string().min(1, "Issue date is required"),
    expiryDate: z.string().min(1, "Expiry date is required"),
    claimExpiryDate: z.string().min(1, "Claim expiry date is required"),
    status: z.enum([
      "Active",
      "Expiring Soon",
      "Expired",
      "Released",
      "Cancelled",
      "Claimed",
    ]),
    confirmationStatus: z.enum(["Pending", "Confirmed", "Rejected"]),
    remarks: z.string().optional(),
  })
  .refine((v) => !v.issueDate || !v.expiryDate || v.expiryDate >= v.issueDate, {
    message: "Expiry date must be after issue date",
    path: ["expiryDate"],
  })
  .refine((v) => !v.expiryDate || !v.claimExpiryDate || v.claimExpiryDate >= v.expiryDate, {
    message: "Claim expiry must be after expiry date",
    path: ["claimExpiryDate"],
  });

type BgFormValues = z.infer<typeof bgSchema>;

const blankValues = (): BgFormValues => ({
  guaranteeId: `BG-${Date.now().toString().slice(-6)}`,
  guaranteeNumber: "",
  tenderId: "",
  guaranteeType: "Performance",
  beneficiary: "",
  applicant: "",
  issuingBank: "",
  bankBranch: "",
  guaranteeAmount: 0,
  issueDate: "",
  expiryDate: "",
  claimExpiryDate: "",
  status: "Active",
  confirmationStatus: "Pending",
  remarks: "",
});

function DetailGrid({ item }: { item: BankGuarantee }) {
  const entries: Array<[string, string]> = [
    ["Guarantee ID", item.guaranteeId],
    ["Guarantee Number", item.guaranteeNumber],
    ["Tender", item.tenderName],
    ["Guarantee Type", item.guaranteeType],
    ["Beneficiary", item.beneficiary],
    ["Applicant", item.applicant],
    ["Issuing Bank", item.issuingBank],
    ["Bank Branch", item.bankBranch],
    ["Guarantee Amount", currency(item.guaranteeAmount)],
    ["Issue Date", date(item.issueDate)],
    ["Expiry Date", date(item.expiryDate)],
    ["Claim Expiry Date", date(item.claimExpiryDate)],
    ["Status", item.status],
    ["Confirmation Status", item.confirmationStatus],
    ["Remarks", item.remarks || "—"],
  ];
  return (
    <div className="key-values">
      {entries.map(([label, value]) => (
        <div className="key-value" key={label}>
          <span>{label}</span>
          <strong>{value}</strong>
        </div>
      ))}
    </div>
  );
}

export function BankGuaranteesView() {
  const user = useAppStore((s) => s.user);
  const isAdmin = user?.role === "Administrator";
  const { data: guarantees, loading, error, reload } =
    useModuleRecords<BankGuarantee>("bankGuarantees");
  const { data: tenders } = useModuleRecords<Tender>("tenders");
  const addRecord = useAppStore((s) => s.addRecord);
  const updateRecord = useAppStore((s) => s.updateRecord);
  const deleteRecord = useAppStore((s) => s.deleteRecord);
  const [editor, setEditor] = useState<BankGuarantee | "new" | null>(null);
  const [target, setTarget] = useState<BankGuarantee | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [selected, setSelected] = useState<BankGuarantee | null>(null);
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query, 200);
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 25;

  const methods = useForm<BgFormValues>({
    resolver: zodResolver(bgSchema),
    defaultValues: blankValues(),
  });

  useEffect(() => {
    if (editor === "new") {
      methods.reset(blankValues());
    } else if (editor) {
      methods.reset({
        guaranteeId: editor.guaranteeId,
        guaranteeNumber: editor.guaranteeNumber,
        tenderId: editor.tenderId,
        guaranteeType: editor.guaranteeType,
        beneficiary: editor.beneficiary,
        applicant: editor.applicant,
        issuingBank: editor.issuingBank,
        bankBranch: editor.bankBranch,
        guaranteeAmount: editor.guaranteeAmount,
        issueDate: editor.issueDate,
        expiryDate: editor.expiryDate,
        claimExpiryDate: editor.claimExpiryDate,
        status: editor.status,
        confirmationStatus: editor.confirmationStatus,
        remarks: editor.remarks ?? "",
      });
    }
  }, [editor, methods]);

  const rows = useMemo(() => {
    const search = debouncedQuery.trim().toLowerCase();
    return guarantees
      .filter((item) => {
        if (status && item.status !== status) return false;
        if (!search) return true;
        return (
          item.guaranteeId.toLowerCase().includes(search) ||
          item.guaranteeNumber.toLowerCase().includes(search) ||
          item.tenderName.toLowerCase().includes(search) ||
          item.issuingBank.toLowerCase().includes(search) ||
          item.bankBranch.toLowerCase().includes(search) ||
          item.applicant.toLowerCase().includes(search) ||
          item.beneficiary.toLowerCase().includes(search) ||
          (item.remarks ?? "").toLowerCase().includes(search)
        );
      })
      .sort(
        (a, b) =>
          b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id),
      );
  }, [guarantees, debouncedQuery, status]);

  useEffect(() => {
    setPage(1);
  }, [debouncedQuery, status]);

  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const visibleRows = useMemo(
    () => rows.slice((safePage - 1) * pageSize, safePage * pageSize),
    [rows, safePage, pageSize],
  );

  const save = async (values: BgFormValues) => {
    const existing = editor && editor !== "new" ? editor : undefined;
    const tender = tenders.find((item) => item.id === values.tenderId);
    const duplicate = guarantees.find(
      (item) =>
        item.id !== existing?.id &&
        (item.guaranteeId.toLowerCase() === values.guaranteeId.trim().toLowerCase() ||
          item.guaranteeNumber.toLowerCase() === values.guaranteeNumber.trim().toLowerCase()),
    );
    if (duplicate) {
      toast.error("Guarantee ID or bank guarantee number already exists.");
      return;
    }
    const stamp = recordStamp();
    const entity: BankGuarantee = {
      ...values,
      currency: "INR",
      guaranteeId: values.guaranteeId.trim(),
      guaranteeNumber: values.guaranteeNumber.trim(),
      tenderName: tender?.name ?? "Tender no longer available",
      guaranteeAmount: Number(values.guaranteeAmount),
      remarks: values.remarks ?? "",
      id: existing?.id ?? generateId(),
      createdAt: existing?.createdAt ?? stamp,
      updatedAt: stamp,
    };
    const payload = existing?.revision
      ? ({ ...entity, expectedRevision: existing.revision } as BankGuarantee)
      : entity;
    try {
      if (existing) {
        await updateRecord(
          "bankGuarantees",
          existing.id,
          payload,
          "Bank guarantee updated",
          `${entity.guaranteeNumber} was updated.`,
        );
      } else {
        await addRecord(
          "bankGuarantees",
          entity,
          "Bank guarantee created",
          `${entity.guaranteeNumber} was created.`,
        );
      }
      toast.success(`Bank guarantee ${existing ? "updated" : "added"} successfully.`);
      setEditor(null);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not save bank guarantee.",
      );
    }
  };

  const exportRows = rows.map((item) => ({
    "Guarantee ID": item.guaranteeId,
    "Guarantee Number": item.guaranteeNumber,
    Tender: item.tenderName,
    "Guarantee Type": item.guaranteeType,
    Beneficiary: item.beneficiary,
    Applicant: item.applicant,
    "Issuing Bank": item.issuingBank,
    Branch: item.bankBranch,
    "Guarantee Amount": item.guaranteeAmount,
    "Issue Date": date(item.issueDate),
    "Expiry Date": date(item.expiryDate),
    "Claim Expiry": date(item.claimExpiryDate),
    Status: item.status,
    Confirmation: item.confirmationStatus,
    Remarks: item.remarks,
  }));

  return (
    <>
      <PageHeader
        title="Bank Guarantees"
        description="Track bank guarantees linked to tenders, including amounts, dates, and bank confirmation."
        actions={
          <>
            <Button
              variant="excel"
              onClick={() =>
                downloadXlsx(exportRows, "bank-guarantees", {
                  title: "Bank Guarantees Register",
                  sheetName: "Bank Guarantees",
                })
              }
            >
              <FileSpreadsheet /> Excel
            </Button>
            {isAdmin && (
              <Button variant="primary" onClick={() => setEditor("new")}>
                <Plus /> Add Bank Guarantee
              </Button>
            )}
          </>
        }
      />
      {editor === null ? (
      <Panel
        title="Bank Guarantee Register"
        subtitle={`${rows.length} matching record${rows.length === 1 ? "" : "s"}`}
        actions={loading && guarantees.length > 0 ? <InlineLoader label="Refreshing…" /> : undefined}
      >
        <div className="filter-grid" style={{ gridTemplateColumns: "2fr 1fr" }}>
          <SearchInput
            placeholder="Search guarantee, bank, tender, applicant…"
            value={query}
            onChange={setQuery}
          />
          <Select
            aria-label="Filter by status"
            value={status}
            onChange={setStatus}
            options={[
              { value: "", label: "All statuses" },
              ...guaranteeStatuses.map((item) => ({
                value: item.value,
                label: item.label,
              })),
            ]}
          />
        </div>
        {error && (
          <div className="raised-box mb-4 rounded-[12px] border border-[var(--border)] bg-[var(--card)]">
            <ErrorState title="Could not load bank guarantees" message={error} onRetry={reload} />
          </div>
        )}
        {loading && guarantees.length === 0 ? (
          <TableRowsSkeleton rows={6} cols={6} />
        ) : visibleRows.length ? (
          <>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Guarantee</th>
                  <th>Tender</th>
                  <th>Type</th>
                  <th>Issuing Bank</th>
                  <th className="num">Amount</th>
                  <th>Expiry Date</th>
                  <th>Status</th>
                  <th>Confirmation</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <span className="primary-cell">{item.guaranteeNumber}</span>
                      <div className="small muted">{item.guaranteeId}</div>
                    </td>
                    <td>{item.tenderName}</td>
                    <td>{item.guaranteeType}</td>
                    <td>
                      {item.issuingBank}
                      <div className="small muted">{item.bankBranch}</div>
                    </td>
                    <td className="num font-medium">{currency(item.guaranteeAmount)}</td>
                    <td>
                      {date(item.expiryDate)}
                      {item.status === "Expiring Soon" && (
                        <div className="small font-medium" style={{ color: "var(--warning-fg)" }}>
                          Expiring soon — follow up with the bank
                        </div>
                      )}
                    </td>
                    <td>
                      <StatusBadge status={item.status} />
                    </td>
                    <td>
                      <StatusBadge status={item.confirmationStatus} />
                    </td>
                    <td>
                      <div className="table-actions">
                        <button
                          type="button"
                          className="compact-icon view"
                          title="View complete details"
                          aria-label={`View ${item.guaranteeNumber}`}
                          onClick={() => setSelected(item)}
                        >
                          <Eye size={18} />
                        </button>
                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              className="compact-icon edit"
                              title="Edit"
                              aria-label={`Edit ${item.guaranteeNumber}`}
                              onClick={() => setEditor(item)}
                            >
                              <Pencil size={17} />
                            </button>
                            <button
                              type="button"
                              className="compact-icon danger"
                              title="Delete"
                              aria-label={`Delete ${item.guaranteeNumber}`}
                              onClick={() => setTarget(item)}
                            >
                              <Trash2 size={17} />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pageCount > 1 && (
            <div className="table-footer">
              <span className="tabular-nums">
                Showing {(safePage - 1) * pageSize + 1}–{(safePage - 1) * pageSize + visibleRows.length} of {rows.length} records
              </span>
              <div className="pagination">
                <Button className="sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={safePage <= 1}>
                  Previous
                </Button>
                <span className="tabular-nums font-medium">Page {safePage} of {pageCount}</span>
                <Button className="sm" onClick={() => setPage((p) => Math.min(pageCount, p + 1))} disabled={safePage >= pageCount}>
                  Next
                </Button>
              </div>
            </div>
          )}
          </>
        ) : (
          <EmptyState
            title={
              debouncedQuery || status
                ? "No guarantees match these filters"
                : "No bank guarantees yet"
            }
            message={
              debouncedQuery || status
                ? "Try a different search term or clear the filters."
                : "Add a bank guarantee to track its tender, bank, dates, amount, and confirmation."
            }
            action={
              isAdmin ? (
                <Button variant="primary" onClick={() => setEditor("new")}>
                  <Plus /> Add Bank Guarantee
                </Button>
              ) : undefined
            }
          />
        )}
      </Panel>
      ) : (
        <AppDialog
          open={editor !== null}
          onOpenChange={() => setEditor(null)}
          title={editor && editor !== "new" ? "Edit Bank Guarantee" : "Add Bank Guarantee"}
          description="Enter all bank, tender, amount, date and confirmation details."
        >
        <FormProvider {...methods}>
          <form onSubmit={methods.handleSubmit(save)} noValidate>
            <section className="form-section">
              <h3 className="form-section-title">1. Guarantee & Tender</h3>
              <div className="form-grid">
                <RhfInput name="guaranteeId" label="Guarantee ID" required />
                <RhfInput name="guaranteeNumber" label="Bank Guarantee Number" required />
                <RhfSelect
                  name="tenderId"
                  label="Related Tender"
                  required
                  options={tenders.map((item) => ({
                    value: item.id,
                    label: `${item.tenderId} — ${item.name}`,
                  }))}
                />
                <RhfSelect
                  name="guaranteeType"
                  label="Guarantee Type"
                  required
                  options={guaranteeTypes}
                />
                <RhfInput name="beneficiary" label="Beneficiary" required />
                <RhfInput name="applicant" label="Applicant" required />
              </div>
            </section>

            <section className="form-section">
              <h3 className="form-section-title">2. Issuing Bank</h3>
              <div className="form-grid">
                <RhfInput name="issuingBank" label="Issuing Bank" required />
                <RhfInput name="bankBranch" label="Bank Branch" required />
              </div>
            </section>

            <section className="form-section">
              <h3 className="form-section-title">3. Amount & Dates</h3>
              <div className="form-grid">
                <RhfInput
                  name="guaranteeAmount"
                  label="Guarantee Amount (₹)"
                  required
                  type="number"
                />
                <RhfInput name="issueDate" label="Issue Date" required type="date" />
                <RhfInput name="expiryDate" label="Expiry Date" required type="date" />
                <RhfInput
                  name="claimExpiryDate"
                  label="Claim Expiry Date"
                  required
                  type="date"
                />
              </div>
            </section>

            <section className="form-section">
              <h3 className="form-section-title">4. Status & Documents</h3>
              <div className="form-grid">
                <RhfSelect
                  name="status"
                  label="Guarantee Status"
                  required
                  options={guaranteeStatuses}
                />
                <RhfSelect
                  name="confirmationStatus"
                  label="Bank Confirmation"
                  required
                  options={confirmationStatuses}
                />
                <RhfTextArea name="remarks" label="Remarks" />
              </div>
            </section>

            <div className="form-actions">
              <Button type="button" variant="danger" onClick={() => setEditor(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="success">
                <Landmark /> Save Bank Guarantee
              </Button>
            </div>
          </form>
        </FormProvider>
        </AppDialog>
      )}

      <AppDialog
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
        title={selected?.guaranteeNumber ?? "Bank Guarantee Details"}
        description="Complete bank guarantee information"
      >
        {selected && <DetailGrid item={selected} />}
      </AppDialog>

      <ConfirmDialog
        open={Boolean(target)}
        onOpenChange={(open) => {
          if (!open) setTarget(null);
        }}
        title="Delete bank guarantee?"
        description={`This removes ${target?.guaranteeNumber ?? "this guarantee"} from the list. Its history is kept.`}
        confirmLabel="Delete Guarantee"
        destructive
        loading={deleting}
        onConfirm={async () => {
          if (!target) return;
          setDeleting(true);
          try {
            await deleteRecord(
              "bankGuarantees",
              target.id,
              `${target.guaranteeNumber} was deleted.`,
            );
            toast.success("Bank guarantee deleted.");
            setTarget(null);
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "Delete failed.");
          } finally {
            setDeleting(false);
          }
        }}
      />
    </>
  );
}
