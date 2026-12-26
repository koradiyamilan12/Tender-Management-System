"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, Check, FileText, Pencil, Send, XCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import {
  Breadcrumb,
  Button,
  EmptyState,
  Panel,
  StatusBadge,
  SyncStatusBadge,
} from "@/components/common";
import { DetailSkeleton } from "@/components/loading/Skeletons";
import { WorkflowStepper } from "@/components/common/WorkflowStepper";
import { RhfTextArea } from "@/components/forms/RhfFields";
import { useTenderDetail } from "@/hooks/useDbQueries";
import { apiPost } from "@/lib/api/client";
import { useAppStore } from "@/store/useAppStore";
import {
  type ManagedDocument,
} from "@/types/domain";
import { currency, date, dateTime } from "@/utils/format";

const tabs = [
  "Overview",
  "Financial Details",
  "Approval History",
  "Fee / EMD",
  "Security Deposit",
  "Work Order",
  "Work Completion",
  "Documents",
  "Site Information",
  "Activity History",
];

const linkedColumnLabels: Record<string, string> = {
  paymentId: "Payment ID",
  paymentMode: "Payment Mode",
  paymentDate: "Payment Date",
  paymentStatus: "Payment Status",
  verificationStatus: "Verification",
  agreementId: "Agreement ID",
  agreementNumber: "Agreement Number",
  agreementDate: "Agreement Date",
  approvalStatus: "Approval Status",
  workOrderId: "Work Order ID",
  workOrderNumber: "Work Order Number",
  orderDate: "Order Date",
  status: "Status",
  completionId: "Completion ID",
  certificateNumber: "Certificate Number",
  actualCompletionDate: "Completion Date",
  inspectionStatus: "Inspection Status",
};

function DataPairs({
  entries,
}: {
  entries: Array<[string, string | number | undefined]>;
}) {
  return (
    <div className="key-values">
      {entries.map(([label, value]) => (
        <div className="key-value" key={label}>
          <span>{label}</span>
          <strong>{value === "" || value === undefined ? "—" : value}</strong>
        </div>
      ))}
    </div>
  );
}

export function TenderDetailView({ id }: { id: string }) {
  const router = useRouter();
  const user = useAppStore((s) => s.user);
  const bumpDataVersion = useAppStore((s) => s.bumpDataVersion);

  const [tab, setTab] = useState("Overview");
  const [action, setAction] = useState<
    "Approved" | "Rejected" | "Under Review" | null
  >(null);
  const [submittingWorkflow, setSubmittingWorkflow] = useState(false);

  const { data: detail, loading: loadingTender, error: tenderError, reload } =
    useTenderDetail(id, tab === "Activity History");

  const tender = detail?.item ?? null;
  const tenderApprovals = useMemo(() => detail?.approvals ?? [], [detail?.approvals]);
  const linkedPayments = useMemo(() => detail?.payments ?? [], [detail?.payments]);
  const linkedAgreements = useMemo(() => detail?.agreements ?? [], [detail?.agreements]);
  const linkedOrders = useMemo(() => detail?.workOrders ?? [], [detail?.workOrders]);
  const linkedCompletion = useMemo(() => detail?.completions ?? [], [detail?.completions]);
  const linkedDocs = useMemo(() => detail?.documents ?? [], [detail?.documents]);
  const linkedLogs = useMemo(() => detail?.activityLogs ?? [], [detail?.activityLogs]);
  const loadingLogs = loadingTender && tab === "Activity History";

  const canApprove = useMemo(() => {
    if (!tender) return { allowed: false, reason: "" };
    if (
      tender.workflowStage === "Fee / EMD Verification" &&
      !linkedPayments.some((payment) => payment.paymentStatus === "Verified")
    ) {
      return {
        allowed: false,
        reason:
          "Verify the fee or EMD payment before approving this stage.",
      };
    }
    if (
      tender.workflowStage === "SD Agreement" &&
      !linkedAgreements.some(
        (agreement) => agreement.approvalStatus === "Approved",
      )
    ) {
      return {
        allowed: false,
        reason:
          "An approved security deposit agreement is required before this stage can be approved.",
      };
    }
    if (
      tender.workflowStage === "Work Order" &&
      linkedOrders.length === 0
    ) {
      return {
        allowed: false,
        reason: "Add a work order before continuing.",
      };
    }
    if (
      tender.workflowStage === "Work Completion" &&
      !linkedCompletion.some(
        (completion) => completion.inspectionStatus === "Approved",
      )
    ) {
      return {
        allowed: false,
        reason:
          "An approved completion inspection is required before closing this tender.",
      };
    }
    return {
      allowed: tender.workflowStage !== "Closed",
      reason:
        tender.workflowStage === "Closed"
          ? "This tender is already closed."
          : "",
    };
  }, [tender, linkedPayments, linkedAgreements, linkedOrders, linkedCompletion]);

  if (loadingTender && !detail) {
    return <DetailSkeleton />;
  }

  if (tenderError || !tender) {
    return (
      <>
        <div className="header-actions" style={{ marginBottom: 14 }}>
          <Link className="btn secondary" href="/tenders">
            <ArrowLeft size={18} /> All Tenders
          </Link>
        </div>
        <EmptyState
          title={tenderError ? "Could not load tender" : "Tender not found"}
          message={
            tenderError ??
            "This tender may have been deleted from the register."
          }
          action={
            <Button variant="primary" onClick={() => router.push("/tenders")}>
              Return to tenders
            </Button>
          }
        />
      </>
    );
  }

  const updateWorkflow = (
    outcome: "Approved" | "Rejected" | "Under Review",
    remarks: string,
    supportingDocument?: string,
  ) => {
    if (submittingWorkflow) return;
    if (outcome === "Approved" && !canApprove.allowed) {
      toast.error(canApprove.reason);
      return;
    }
    setSubmittingWorkflow(true);
    void apiPost(`/api/tenders/${tender.id}/workflow`, {
      outcome,
      remarks,
      supportingDocument: supportingDocument || undefined,
      expectedRevision: tender.revision,
    })
      .then(() => {
        bumpDataVersion(["tenders", "approvals"]);
        reload();
        toast.success(
          outcome === "Approved"
            ? "Stage approved. The tender has moved to the next step."
            : outcome === "Rejected"
              ? "Rejection recorded in the approval history."
              : "Change request recorded.",
        );
      })
      .catch((err) => {
        toast.error(err instanceof Error ? err.message : "Workflow update failed.");
      })
      .finally(() => {
        setSubmittingWorkflow(false);
      });
  };

  const tabContent: Record<string, React.ReactNode> = {
    Overview: (
      <DataPairs
        entries={[
          ["Tender ID", tender.tenderId],
          ["Tender Number", tender.tenderNumber],
          ["Reference Number", tender.referenceNumber],
          ["Tender Name", tender.name],
          ["Department", tender.department],
          ["Organisation", tender.organization],
          ["Category", tender.category],
          ["Tender Type", tender.tenderType],
          ["Application Date", date(tender.applicationDate)],
          ["Submission Deadline", date(tender.submissionDeadline)],
          ["Opening Date", date(tender.openingDate)],
          ["Assigned Employee", tender.assignedEmployee],
          ["Description", tender.description],
          ["Tender Notes", tender.notes],
        ]}
      />
    ),
    "Financial Details": (
      <DataPairs
        entries={[
          ["Estimated Tender Amount", currency(tender.amount)],
          ["EMD Amount", currency(tender.emdAmount)],
          ["Tender Fee", currency(tender.feeAmount)],
          ["Security Deposit", currency(tender.securityDeposit)],
          ["Tender Validity", `${tender.validityDays} days`],
          ["Payment Mode", tender.paymentMode],
          ["Financial Remarks", tender.financialRemarks],
        ]}
      />
    ),
    "Approval History": tenderApprovals.length ? (
      <ul className="timeline">
        {[...tenderApprovals]
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .map((item) => (
            <li key={item.id}>
              <span className="timeline-dot" />
              <h4>
                {item.stage} · <StatusBadge status={item.newStatus} />
              </h4>
              <p>
                {item.previousStatus} → {item.newStatus} · {item.changedBy} ·{" "}
                {dateTime(item.createdAt)}
              </p>
              <p>{item.remarks}</p>
              {item.rejectionReason && (
                <p className="text-danger">Rejection reason: {item.rejectionReason}</p>
              )}
            </li>
          ))}
      </ul>
    ) : (
      <EmptyState
        title="No approval history yet"
        message="Approvals, rejections, and change requests will appear here."
      />
    ),
    "Fee / EMD": (
      <LinkedTable
        rows={linkedPayments}
        columns={[
          "paymentId",
          "paymentMode",
          "paymentDate",
          "paymentStatus",
          "verificationStatus",
        ]}
        to="/payments"
      />
    ),
    "Security Deposit": (
      <LinkedTable
        rows={linkedAgreements}
        columns={[
          "agreementId",
          "agreementNumber",
          "agreementDate",
          "approvalStatus",
        ]}
        to="/sd-agreements"
      />
    ),
    "Work Order": (
      <LinkedTable
        rows={linkedOrders}
        columns={["workOrderId", "workOrderNumber", "orderDate", "status"]}
        to="/work-orders"
      />
    ),
    "Work Completion": (
      <LinkedTable
        rows={linkedCompletion}
        columns={[
          "completionId",
          "certificateNumber",
          "actualCompletionDate",
          "inspectionStatus",
          "status",
        ]}
        to="/work-completion"
      />
    ),
    Documents: linkedDocs.length ? (
      <div className="data-table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Document ID</th>
              <th>Title</th>
              <th>Category</th>
              <th>File Name</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {linkedDocs.map((doc: ManagedDocument) => (
              <tr key={doc.id}>
                <td>{doc.documentId}</td>
                <td>{doc.title}</td>
                <td>{doc.category}</td>
                <td>{doc.fileName}</td>
                <td>
                  <SyncStatusBadge
                    status={doc.syncStatus}
                    missingBinary={doc.storageState === "missing-binary"}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    ) : (
      <EmptyState
        title="No linked documents"
        message="Upload or generate documents for this tender from the Document Center."
        action={
          <Link className="btn primary" href="/documents">
            <FileText size={18} /> Open Document Center
          </Link>
        }
      />
    ),
    "Site Information": (
      <DataPairs
        entries={[
          ["Site Name", tender.siteName],
          ["Site Address", tender.siteAddress],
          ["District", tender.district],
          ["Taluka", tender.taluka],
          ["City", tender.city],
          ["State", tender.state],
          ["PIN Code", tender.pinCode],
          ["Supervisor", tender.supervisorName],
          ["Site Contact", tender.siteContact],
        ]}
      />
    ),
    "Activity History": loadingLogs ? (
      <p className="muted py-4 text-[16px]">Loading activity history…</p>
    ) : linkedLogs.length ? (
      <ul className="timeline">
        {linkedLogs.map((item) => (
          <li key={item.id}>
            <span className="timeline-dot" />
            <h4>{item.action}</h4>
            <p>{item.description}</p>
            {item.changedFields && item.changedFields.length > 0 && (
              <p className="small muted">
                Changed: {item.changedFields.map((c) => c.field).join(", ")}
              </p>
            )}
            <p>
              {dateTime(item.createdAt)} · {item.user}
            </p>
          </li>
        ))}
      </ul>
    ) : (
      <EmptyState
        title="No activity recorded"
        message="Changes to this tender will appear here."
      />
    ),
  };

  return (
    <>
      <Breadcrumb
        items={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Tenders", href: "/tenders" },
          { label: tender.tenderId },
        ]}
      />
      <div className="header-actions" style={{ marginBottom: 14 }}>
        <Button onClick={() => router.push("/tenders")}>
          <ArrowLeft /> All Tenders
        </Button>
        {user?.role === "Administrator" && (
          <Button
            variant="excel"
            onClick={() => router.push(`/tenders/${tender.id}/edit`)}
          >
            <Pencil /> Edit
          </Button>
        )}
      </div>
      <section className="detail-hero">
        <div>
          <span className="font-mono text-[15px] font-semibold text-[var(--primary-text)]">
            {tender.tenderId}
          </span>
          <h1 style={{ marginTop: 4 }}>{tender.name}</h1>
          <p>
            {tender.department} · {tender.siteName}
          </p>
        </div>
        <div className="action-row">
          <StatusBadge status={tender.status} />
          <StatusBadge status={tender.workflowStage} />
        </div>
      </section>
      <div className="mb-4">
        <WorkflowStepper
          currentStage={tender.workflowStage}
          status={tender.status}
          approvals={tenderApprovals}
          missingReason={!canApprove.allowed ? canApprove.reason : undefined}
        />
      </div>
      <div
        className="tab-list"
        role="tablist"
        aria-label="Tender details sections"
        onKeyDown={(event) => {
          if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
          const buttons = Array.from(
            event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
          );
          const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
          if (index === -1) return;
          const next =
            event.key === "ArrowRight"
              ? (index + 1) % buttons.length
              : (index - 1 + buttons.length) % buttons.length;
          buttons[next]?.focus();
          buttons[next]?.click();
        }}
      >
        {tabs.map((item) => (
          <button
            type="button"
            key={item}
            role="tab"
            aria-selected={tab === item}
            tabIndex={tab === item ? 0 : -1}
            className={`tab ${tab === item ? "active" : ""}`}
            onClick={() => setTab(item)}
          >
            {item}
          </button>
        ))}
      </div>
      {action ? (
        <ApprovalDialog
          action={action}
          onClose={() => setAction(null)}
          onSubmit={updateWorkflow}
        />
      ) : (
      <Panel
        title={tab}
        subtitle={
          tab === "Approval History"
            ? "Every decision is recorded permanently and cannot be changed."
            : undefined
        }
        actions={
          tab === "Approval History" && user?.role === "Administrator" ? (
            <div className="action-row">
              <Button
                variant="secondary"
                onClick={() => setAction("Under Review")}
              >
                <Send /> Request changes
              </Button>
              <Button variant="danger" onClick={() => setAction("Rejected")}>
                <XCircle /> Reject
              </Button>
              <Button
                variant="primary"
                disabled={!canApprove.allowed}
                title={canApprove.reason}
                onClick={() => setAction("Approved")}
              >
                <Check /> Approve stage
              </Button>
            </div>
          ) : undefined
        }
      >
        {tab === "Approval History" &&
          !canApprove.allowed &&
          tender.workflowStage !== "Closed" && (
            <div className="notice warning" style={{ marginBottom: 15 }}>
              {canApprove.reason}
            </div>
          )}
        {tabContent[tab]}
      </Panel>
      )}
    </>
  );
}

function LinkedTable({
  rows,
  columns,
  to,
}: {
  rows: object[];
  columns: string[];
  to: string;
}) {
  if (!rows.length) {
    return (
      <EmptyState
        title="No linked records"
        message="Create the required record from its module to continue this tender."
        action={
          <Link className="btn primary" href={to}>
            <FileText size={18} /> Open module
          </Link>
        }
      />
    );
  }
  return (
    <div className="data-table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column}>{linkedColumnLabels[column] ?? column}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const record = row as unknown as Record<string, unknown>;
            return (
              <tr key={String(record.id)}>
                {columns.map((column) => (
                  <td key={column}>
                    {typeof record[column] === "string" &&
                    [
                      "status",
                      "paymentStatus",
                      "verificationStatus",
                      "approvalStatus",
                      "inspectionStatus",
                    ].includes(column) ? (
                      <StatusBadge status={String(record[column])} />
                    ) : (
                      String(record[column] ?? "—")
                    )}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ApprovalDialog({
  action,
  onClose,
  onSubmit,
}: {
  action: "Approved" | "Rejected" | "Under Review" | null;
  onClose: () => void;
  onSubmit: (
    outcome: "Approved" | "Rejected" | "Under Review",
    remarks: string,
    document?: string,
  ) => void;
}) {
  const labels = {
    Approved: "Approve workflow stage",
    Rejected: "Reject workflow stage",
    "Under Review": "Request changes",
  };
  const schema = useMemo(
    () =>
      z.object({
        remarks: z
          .string()
          .trim()
          .min(
            1,
            action === "Rejected"
              ? "A rejection reason is required."
              : "Remarks are required.",
          ),
        supportingDocument: z.string().optional(),
      }),
    [action],
  );
  const methods = useForm<{ remarks: string; supportingDocument?: string }>({
    resolver: zodResolver(schema),
    defaultValues: { remarks: "", supportingDocument: "" },
  });

  if (!action) return null;

  return (
    <Panel
      title={labels[action]}
      subtitle="Your decision will be added to the approval history. Earlier decisions are never changed."
    >
      <FormProvider {...methods}>
        <form
          onSubmit={methods.handleSubmit((values) => {
            if (action) {
              onSubmit(action, values.remarks, values.supportingDocument);
              methods.reset();
              onClose();
            }
          })}
        >
          <div className="form-grid one">
            <RhfTextArea
              name="remarks"
              label={action === "Rejected" ? "Rejection Reason" : "Remarks"}
              required
              placeholder="Enter a clear review note…"
            />
            <RhfTextArea
              name="supportingDocument"
              label="Supporting Document Reference"
              placeholder="Optional document name or reference number"
            />
          </div>
          <div className="form-actions">
            <Button
              type="button"
              variant="danger"
              onClick={() => {
                methods.reset();
                onClose();
              }}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant={action === "Rejected" ? "danger" : "primary"}
            >
              {action === "Rejected"
                ? "Record rejection"
                : action === "Approved"
                  ? "Approve"
                  : "Request changes"}
            </Button>
          </div>
        </form>
      </FormProvider>
    </Panel>
  );
}
