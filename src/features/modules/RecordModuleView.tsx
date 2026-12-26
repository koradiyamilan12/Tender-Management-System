"use client";

import { Check, FileSpreadsheet, Pencil, Plus, Trash2, XCircle } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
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
import { useDebouncedValue, useModuleRecords } from "@/hooks/useDbQueries";
import { useAppStore } from "@/store/useAppStore";
import type {
  Agreement,
  AnyEntity,
  Payment,
  RecordStatus,
  Site,
  Supervisor,
  Tender,
  WorkCompletion,
  WorkOrder,
} from "@/types/domain";
import { downloadXlsx } from "@/utils/export";
import { currency, date, generateId, recordStamp } from "@/utils/format";
import type { Configuration, ContextData, FormValues } from "./RecordEditor";

const RecordEditor = dynamic(
  () => import("./RecordEditor").then((m) => m.RecordEditor),
);

export type RecordModuleType =
  | "payments"
  | "agreements"
  | "workOrders"
  | "completions"
  | "sites"
  | "supervisors";

const select = (items: string[]) => () =>
  items.map((value) => ({ value, label: value }));
const tenderOptions = (ctx: ContextData) =>
  ctx.tenders.map((item) => ({
    value: item.id,
    label: `${item.tenderId} — ${item.name}`,
  }));
const tenderFrom = (ctx: ContextData, id: string) =>
  ctx.tenders.find((item) => item.id === id);
const base = (id: string, existing?: AnyEntity) => {
  const stamp = recordStamp();
  return {
    id: existing?.id ?? id,
    createdAt: existing?.createdAt ?? stamp,
    updatedAt: stamp,
    ...(existing?.revision ? { expectedRevision: existing.revision } : {}),
  };
};
const asText = (value: string | number | undefined) => String(value ?? "");

const configurations: Record<RecordModuleType, Configuration> = {
  payments: {
    title: "Payments",
    description:
      "Record fee and EMD payments. A payment is marked verified only after an authorized user verifies it.",
    singular: "Payment",
    columns: [
      "paymentId",
      "tenderName",
      "feeAmount",
      "emdAmount",
      "paymentMode",
      "paymentDate",
      "paymentStatus",
      "verificationStatus",
    ],
    blank: () => ({
      paymentId: `PAY-${Date.now().toString().slice(-6)}`,
      tenderId: "",
      feeAmount: 0,
      emdAmount: 0,
      paymentType: "Combined",
      paymentMode: "NEFT",
      transactionNumber: "",
      receiptNumber: "",
      paymentDate: "",
      bankName: "",
      paymentStatus: "Pending Verification",
      remarks: "",
    }),
    fields: [
      { name: "paymentId", label: "Payment ID", required: true },
      { name: "tenderId", label: "Tender", type: "select", required: true, options: tenderOptions },
      { name: "paymentType", label: "Payment Type", type: "select", required: true, options: select(["Tender Fee", "EMD", "Combined"]) },
      { name: "feeAmount", label: "Fee Amount (₹)", type: "number", required: true },
      { name: "emdAmount", label: "EMD Amount (₹)", type: "number", required: true },
      { name: "paymentMode", label: "Payment Mode", type: "select", required: true, options: select(["NEFT", "RTGS", "UPI", "Cheque", "Demand Draft", "Online Payment", "Other"]) },
      { name: "transactionNumber", label: "Transaction Number", required: true },
      { name: "receiptNumber", label: "Receipt Number", required: true },
      { name: "paymentDate", label: "Payment Date", type: "date", required: true },
      { name: "bankName", label: "Bank Name", required: true },
      {
        name: "paymentStatus",
        label: "Payment Status",
        type: "select",
        required: true,
        options: (_ctx, _vals, existing) => {
          const baseOpts = [
            "Not Paid",
            "Paid",
            "Pending Verification",
            "Rejected",
            "Refunded",
          ];
          if ((existing as Payment | undefined)?.paymentStatus === "Verified") {
            return [{ value: "Verified", label: "Verified (locked)" }];
          }
          return baseOpts.map((value) => ({ value, label: value }));
        },
      },
      { name: "remarks", label: "Remarks", type: "textarea" },
    ],
    build: (v, ctx, id, existing) => {
      const tender = tenderFrom(ctx, asText(v.tenderId));
      return {
        ...base(id, existing),
        paymentId: asText(v.paymentId),
        tenderId: asText(v.tenderId),
        tenderName: tender?.name ?? "Tender no longer available",
        feeAmount: Number(v.feeAmount),
        emdAmount: Number(v.emdAmount),
        paymentType: asText(v.paymentType) as Payment["paymentType"],
        paymentMode: asText(v.paymentMode),
        transactionNumber: asText(v.transactionNumber),
        receiptNumber: asText(v.receiptNumber),
        paymentDate: asText(v.paymentDate),
        bankName: asText(v.bankName),
        paymentStatus: asText(v.paymentStatus) as Payment["paymentStatus"],
        verificationStatus:
          (existing as Payment | undefined)?.verificationStatus ?? "Pending",
        verifiedBy: (existing as Payment | undefined)?.verifiedBy,
        verificationDate: (existing as Payment | undefined)?.verificationDate,
        remarks: asText(v.remarks),
      } as Payment;
    },
  },
  agreements: {
    title: "Security Deposit Agreements",
    description: "Track security deposit agreements, approval status, and end dates.",
    singular: "Security Deposit Agreement",
    columns: [
      "agreementId",
      "tenderName",
      "agreementNumber",
      "agreementDate",
      "securityDeposit",
      "endDate",
      "approvalStatus",
    ],
    blank: () => ({
      agreementId: `SDA-${Date.now().toString().slice(-6)}`,
      tenderId: "",
      agreementNumber: "",
      agreementDate: "",
      securityDeposit: 0,
      startDate: "",
      endDate: "",
      contractorName: "",
      approvalStatus: "Pending",
      remarks: "",
    }),
    fields: [
      { name: "agreementId", label: "Agreement ID", required: true },
      { name: "tenderId", label: "Tender", type: "select", required: true, options: tenderOptions },
      { name: "agreementNumber", label: "Agreement Number", required: true },
      { name: "agreementDate", label: "Agreement Date", type: "date", required: true },
      { name: "securityDeposit", label: "Security Deposit (₹)", type: "number", required: true },
      { name: "startDate", label: "Start Date", type: "date", required: true },
      { name: "endDate", label: "End Date", type: "date", required: true },
      { name: "contractorName", label: "Contractor Name", required: true },
      { name: "approvalStatus", label: "Approval Status", type: "select", required: true, options: select(["Pending", "Under Review", "Approved", "Rejected", "Completed"]) },
      { name: "remarks", label: "Remarks", type: "textarea" },
    ],
    build: (v, ctx, id, existing) => {
      const tender = tenderFrom(ctx, asText(v.tenderId));
      return {
        ...base(id, existing),
        agreementId: asText(v.agreementId),
        tenderId: asText(v.tenderId),
        tenderName: tender?.name ?? "Tender no longer available",
        agreementNumber: asText(v.agreementNumber),
        agreementDate: asText(v.agreementDate),
        securityDeposit: Number(v.securityDeposit),
        startDate: asText(v.startDate),
        endDate: asText(v.endDate),
        contractorName: asText(v.contractorName),
        department: tender?.department ?? "",
        approvalStatus: asText(v.approvalStatus) as RecordStatus,
        remarks: asText(v.remarks),
        documentId: (existing as Agreement | undefined)?.documentId,
      } as Agreement;
    },
  },
  workOrders: {
    title: "Work Order Management",
    description: "Create, track, and update work orders linked to approved tenders.",
    singular: "Work Order",
    columns: [
      "workOrderId",
      "workOrderNumber",
      "tenderName",
      "siteName",
      "orderDate",
      "expectedCompletionDate",
      "amount",
      "status",
    ],
    blank: () => ({
      workOrderId: `WO-${Date.now().toString().slice(-6)}`,
      workOrderNumber: "",
      tenderId: "",
      contractorName: "",
      orderDate: "",
      startDate: "",
      expectedCompletionDate: "",
      amount: 0,
      description: "",
      supervisorName: "",
      status: "Not Started",
      remarks: "",
    }),
    fields: [
      {
        name: "workOrderId",
        label: "Work Order",
        type: "select",
        required: true,
        options: (ctx, values) => {
          const selectedTenderId = asText(values.tenderId);
          const list = selectedTenderId
            ? ctx.workOrders.filter((w) => w.tenderId === selectedTenderId)
            : ctx.workOrders;
          return list.map((w) => ({
            value: w.id,
            label: `${w.workOrderId} — ${w.workOrderNumber}`,
          }));
        },
      },
      { name: "workOrderNumber", label: "Work Order Number", required: true },
      { name: "tenderId", label: "Tender", type: "select", required: true, options: tenderOptions },
      { name: "contractorName", label: "Contractor Name", required: true },
      { name: "orderDate", label: "Work Order Date", type: "date", required: true },
      { name: "startDate", label: "Work Start Date", type: "date", required: true },
      { name: "expectedCompletionDate", label: "Expected Completion Date", type: "date", required: true },
      { name: "amount", label: "Work Amount (₹)", type: "number", required: true },
      { name: "supervisorName", label: "Assigned Supervisor", required: true },
      { name: "status", label: "Work Status", type: "select", required: true, options: select(["Not Started", "Assigned", "In Progress", "On Hold", "Completed", "Cancelled"]) },
      { name: "description", label: "Work Description", type: "textarea", required: true },
      { name: "remarks", label: "Remarks", type: "textarea" },
    ],
    build: (v, ctx, id, existing) => {
      const tender = tenderFrom(ctx, asText(v.tenderId));
      return {
        ...base(id, existing),
        workOrderId: asText(v.workOrderId),
        workOrderNumber: asText(v.workOrderNumber),
        tenderId: asText(v.tenderId),
        tenderName: tender?.name ?? "Tender no longer available",
        department: tender?.department ?? "",
        siteName: tender?.siteName ?? "",
        contractorName: asText(v.contractorName),
        orderDate: asText(v.orderDate),
        startDate: asText(v.startDate),
        expectedCompletionDate: asText(v.expectedCompletionDate),
        amount: Number(v.amount),
        description: asText(v.description),
        supervisorName: asText(v.supervisorName),
        status: asText(v.status) as RecordStatus,
        remarks: asText(v.remarks),
        documentId: (existing as WorkOrder | undefined)?.documentId,
      } as WorkOrder;
    },
  },
  completions: {
    title: "Work Completion Management",
    description: "Record work completion, inspection results, and completion certificates.",
    singular: "Work Completion",
    columns: [
      "completionId",
      "tenderId",
      "siteName",
      "actualCompletionDate",
      "approvedAmount",
      "inspectionStatus",
      "status",
    ],
    blank: () => ({
      completionId: `WC-${Date.now().toString().slice(-6)}`,
      tenderId: "",
      workOrderId: "",
      workStartDate: "",
      actualCompletionDate: "",
      approvedAmount: 0,
      description: "",
      inspectionDate: "",
      inspectionStatus: "Pending",
      certificateNumber: "",
      certificateDate: "",
      status: "Under Review",
      remarks: "",
    }),
    fields: [
      { name: "completionId", label: "Completion ID", required: true },
      { name: "tenderId", label: "Tender", type: "select", required: true, options: tenderOptions },
      {
        name: "workOrderId",
        label: "Work Order",
        type: "select",
        required: true,
        options: (ctx, values) => {
          const selectedTenderId = asText(values.tenderId);
          const list = selectedTenderId
            ? ctx.workOrders.filter((w) => w.tenderId === selectedTenderId)
            : ctx.workOrders;
          return list.map((w) => ({
            value: w.id,
            label: `${w.workOrderId} — ${w.workOrderNumber}`,
          }));
        },
      },
      { name: "workStartDate", label: "Work Start Date", type: "date", required: true },
      { name: "actualCompletionDate", label: "Actual Completion Date", type: "date", required: true },
      { name: "approvedAmount", label: "Approved Completion Amount (₹)", type: "number", required: true },
      { name: "inspectionDate", label: "Inspection Date", type: "date", required: true },
      { name: "inspectionStatus", label: "Inspection Status", type: "select", required: true, options: select(["Pending", "Under Review", "Approved", "Rejected"]) },
      { name: "certificateNumber", label: "Certificate Number", required: true },
      { name: "certificateDate", label: "Certificate Date", type: "date", required: true },
      { name: "status", label: "Completion Status", type: "select", required: true, options: select(["Not Started", "Under Review", "Approved", "Completed"]) },
      { name: "description", label: "Work Description", type: "textarea", required: true },
      { name: "remarks", label: "Remarks", type: "textarea" },
    ],
    build: (v, ctx, id, existing) => {
      const tender = tenderFrom(ctx, asText(v.tenderId));
      return {
        ...base(id, existing),
        completionId: asText(v.completionId),
        tenderId: asText(v.tenderId),
        workOrderId: asText(v.workOrderId),
        siteName: tender?.siteName ?? "",
        supervisorName: tender?.supervisorName ?? "",
        workStartDate: asText(v.workStartDate),
        actualCompletionDate: asText(v.actualCompletionDate),
        approvedAmount: Number(v.approvedAmount),
        description: asText(v.description),
        inspectionDate: asText(v.inspectionDate),
        inspectionStatus: asText(v.inspectionStatus) as RecordStatus,
        certificateNumber: asText(v.certificateNumber),
        certificateDate: asText(v.certificateDate),
        status: asText(v.status) as RecordStatus,
        remarks: asText(v.remarks),
      } as WorkCompletion;
    },
  },
  sites: {
    title: "Site Management",
    description: "Maintain the project sites available for tenders and supervisor assignments.",
    singular: "Site",
    columns: ["siteId", "name", "department", "district", "city", "state", "status"],
    blank: () => ({
      siteId: `SIT-${Date.now().toString().slice(-4)}`,
      name: "",
      department: "",
      address: "",
      district: "",
      taluka: "",
      city: "",
      state: "Gujarat",
      pinCode: "",
      description: "",
      status: "Approved",
    }),
    fields: [
      { name: "siteId", label: "Site ID", required: true },
      { name: "name", label: "Site Name", required: true },
      { name: "department", label: "Department", required: true },
      { name: "address", label: "Full Address", type: "textarea", required: true },
      { name: "district", label: "District", required: true },
      { name: "taluka", label: "Taluka" },
      { name: "city", label: "City", required: true },
      { name: "state", label: "State", required: true },
      { name: "pinCode", label: "PIN Code", required: true },
      { name: "description", label: "Site Description", type: "textarea" },
      { name: "status", label: "Site Status", type: "select", required: true, options: select(["Approved", "On Hold", "Completed", "Not Started"]) },
    ],
    build: (v, _ctx, id, existing) =>
      ({
        ...base(id, existing),
        siteId: asText(v.siteId),
        name: asText(v.name),
        department: asText(v.department),
        address: asText(v.address),
        district: asText(v.district),
        taluka: asText(v.taluka),
        city: asText(v.city),
        state: asText(v.state),
        pinCode: asText(v.pinCode),
        description: asText(v.description),
        status: asText(v.status) as RecordStatus,
      }) as Site,
  },
  supervisors: {
    title: "Supervisor Management",
    description: "Maintain supervisor contacts and current site assignment.",
    singular: "Supervisor",
    columns: ["supervisorId", "name", "mobile", "email", "designation", "assignedSiteName", "status"],
    blank: () => ({
      supervisorId: `SUP-${Date.now().toString().slice(-4)}`,
      name: "",
      mobile: "",
      email: "",
      designation: "Site Supervisor",
      assignedSiteId: "",
      joiningDate: "",
      status: "Approved",
      remarks: "",
    }),
    fields: [
      { name: "supervisorId", label: "Supervisor ID", required: true },
      { name: "name", label: "Full Name", required: true },
      { name: "mobile", label: "Mobile Number", type: "tel", required: true },
      { name: "email", label: "Email", type: "email", required: true },
      { name: "designation", label: "Designation", required: true },
      {
        name: "assignedSiteId",
        label: "Assigned Site",
        type: "select",
        options: (ctx) =>
          ctx.sites.map((item) => ({
            value: item.id,
            label: `${item.siteId} — ${item.name}`,
          })),
      },
      { name: "joiningDate", label: "Joining Date", type: "date", required: true },
      { name: "status", label: "Status", type: "select", required: true, options: select(["Approved", "On Hold", "Not Started"]) },
      { name: "remarks", label: "Remarks", type: "textarea" },
    ],
    build: (v, ctx, id, existing) => {
      const site = ctx.sites.find((item) => item.id === asText(v.assignedSiteId));
      return {
        ...base(id, existing),
        supervisorId: asText(v.supervisorId),
        name: asText(v.name),
        mobile: asText(v.mobile),
        email: asText(v.email),
        designation: asText(v.designation),
        assignedSiteId: asText(v.assignedSiteId) || undefined,
        assignedSiteName: site?.name,
        joiningDate: asText(v.joiningDate),
        status: asText(v.status) as RecordStatus,
        remarks: asText(v.remarks),
      } as Supervisor;
    },
  },
};

function label(column: string): string {
  return column
    .replace(/([A-Z])/g, " $1")
    .replace(/^./, (character) => character.toUpperCase())
    .replace(/\bId\b/g, "ID")
    .replace(/\bPin\b/g, "PIN");
}

function display(value: unknown, key: string) {
  if (value === undefined || value === "") return "—";
  if (
    typeof value === "number" &&
    ["amount", "feeAmount", "emdAmount", "securityDeposit", "approvedAmount"].includes(key)
  ) {
    return currency(value);
  }
  if (typeof value === "string" && key.toLowerCase().includes("date")) return date(value);
  if (typeof value === "string" && key.toLowerCase().includes("status")) {
    return <StatusBadge status={value} />;
  }
  return String(value);
}

export function RecordModuleView({ type }: { type: RecordModuleType }) {
  const user = useAppStore((s) => s.user);
  const isAdmin = user?.role === "Administrator";
  const canWrite =
    isAdmin ||
    (user?.role === "Supervisor" && (type === "workOrders" || type === "completions"));
  const canVerify = isAdmin && type === "payments";
  const config = configurations[type];
  const needsTenders = type !== "sites" && type !== "supervisors";
  const { data: records, loading, error, reload } = useModuleRecords<AnyEntity>(type);
  const { data: tenders } = useModuleRecords<Tender>("tenders", { enabled: needsTenders });
  const { data: sites } = useModuleRecords<Site>("sites", { enabled: type === "supervisors" });
  const { data: workOrders } = useModuleRecords<WorkOrder>("workOrders", {
    enabled: type === "completions",
  });
  const addRecord = useAppStore((s) => s.addRecord);
  const updateRecord = useAppStore((s) => s.updateRecord);
  const deleteRecord = useAppStore((s) => s.deleteRecord);

  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query, 200);
  const [editor, setEditor] = useState<AnyEntity | null | "new">(null);
  const [target, setTarget] = useState<AnyEntity | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filtered = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    const list = q
      ? records.filter((record) => {
          const rec = record as unknown as Record<string, unknown>;
          for (const key of config.columns) {
            const val = rec[key];
            if (val !== null && val !== undefined && String(val).toLowerCase().includes(q)) {
              return true;
            }
          }
          if (typeof rec.remarks === "string" && rec.remarks.toLowerCase().includes(q)) return true;
          if (typeof rec.description === "string" && rec.description.toLowerCase().includes(q)) return true;
          if (typeof rec.contractorName === "string" && rec.contractorName.toLowerCase().includes(q)) return true;
          return false;
        })
      : records.slice();
    // Stable ordering: newest updated first, tie-broken by id
    return list.sort(
      (a, b) =>
        b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id),
    );
  }, [records, debouncedQuery, config.columns]);

  const ctx = useMemo<ContextData>(
    () => ({ tenders, sites, workOrders }),
    [tenders, sites, workOrders],
  );

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const pageRecords = useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage, pageSize],
  );

  useEffect(() => {
    setPage(1);
  }, [debouncedQuery]);

  const save = async (values: FormValues) => {
    const existing = editor && editor !== "new" ? editor : undefined;
    const id = existing?.id ?? generateId();
    const entity = config.build(values, ctx, id, existing);
    const duplicateField =
      type === "sites"
        ? "siteId"
        : type === "supervisors"
          ? "supervisorId"
          : type === "payments"
            ? "paymentId"
            : type === "agreements"
              ? "agreementId"
              : type === "workOrders"
                ? "workOrderId"
                : "completionId";
    const duplicate = records.find(
      (item) =>
        String((item as unknown as Record<string, unknown>)[duplicateField]).toLowerCase() ===
          String((entity as unknown as Record<string, unknown>)[duplicateField]).toLowerCase() &&
        item.id !== id,
    );
    if (duplicate) {
      toast.error(`${label(duplicateField)} already exists.`);
      return;
    }
    try {
      if (existing) {
        await updateRecord(
          type,
          id,
          entity,
          `${config.singular} updated`,
          `${config.singular} record was updated.`,
        );
      } else {
        await addRecord(
          type,
          entity,
          `${config.singular} created`,
          `${config.singular} record was created.`,
        );
      }
      toast.success(`${config.singular} ${existing ? "updated" : "created"} successfully.`);
      setEditor(null);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : `Could not save ${config.singular.toLowerCase()}.`,
      );
    }
  };

  const verifyPayment = (record: Payment, approved: boolean) => {
    void import("@/lib/api/client")
      .then(({ apiPost }) =>
        apiPost(`/api/payments/${record.id}/verify`, {
          approved,
          expectedRevision: record.revision,
        }),
      )
      .then(() => {
        useAppStore.getState().bumpDataVersion(["payments", "tenders"]);
        toast.success(approved ? "Payment verified successfully." : "Payment rejected.");
      })
      .catch((err) => {
        toast.error(err instanceof Error ? err.message : "Payment verification failed.");
      });
  };

  return (
    <>
      <PageHeader
        title={config.title}
        description={config.description}
        actions={
          <>
            <Button
              variant="excel"
              onClick={() =>
                downloadXlsx(
                  filtered.map((item) => item as unknown as Record<string, unknown>),
                  type,
                  { title: config.title, sheetName: config.title },
                )
              }
            >
              <FileSpreadsheet /> Excel
            </Button>
            {canWrite && (
              <Button variant="primary" onClick={() => setEditor("new")}>
                <Plus /> Add {config.singular}
              </Button>
            )}
          </>
        }
      />
      {editor === null ? (
      <Panel
        title={`${config.title} Register`}
        subtitle={`${filtered.length} record${filtered.length === 1 ? "" : "s"}`}
        actions={loading && records.length > 0 ? <InlineLoader label="Refreshing…" /> : undefined}
      >
        <div className="toolbar" style={{ marginBottom: 15 }}>
          <SearchInput
            className="w-full max-w-[380px]"
            placeholder={`Search ${config.singular.toLowerCase()} records…`}
            value={query}
            onChange={setQuery}
          />
        </div>
        {error && (
          <div className="raised-box mb-4 rounded-[12px] border border-[var(--border)] bg-[var(--card)]">
            <ErrorState title={`Could not load ${config.title.toLowerCase()}`} message={error} onRetry={reload} />
          </div>
        )}
        {loading && records.length === 0 ? (
          <TableRowsSkeleton rows={6} cols={Math.min(config.columns.length, 6)} />
        ) : filtered.length ? (
          <>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  {config.columns.map((column) => {
                    const isNum = ["amount", "feeAmount", "emdAmount", "securityDeposit", "approvedAmount"].includes(column);
                    return (
                      <th key={column} className={isNum ? "num" : undefined}>
                        {label(column)}
                      </th>
                    );
                  })}
                  {(canWrite || isAdmin || canVerify) && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {pageRecords.map((record) => (
                  <tr key={record.id}>
                    {config.columns.map((column) => {
                      const isNum = ["amount", "feeAmount", "emdAmount", "securityDeposit", "approvedAmount"].includes(column);
                      return (
                        <td key={column} className={isNum ? "num font-medium" : undefined}>
                          {display((record as unknown as Record<string, unknown>)[column], column)}
                        </td>
                      );
                    })}
                    {(canWrite || isAdmin || canVerify) && (
                      <td>
                        <div className="table-actions">
                          {canVerify && (
                            <>
                              <button
                                type="button"
                                className="compact-icon view"
                                title="Verify payment"
                                aria-label={`Verify payment ${String((record as unknown as Record<string, unknown>).paymentId ?? record.id)}`}
                                onClick={() => verifyPayment(record as Payment, true)}
                              >
                                <Check size={17} />
                              </button>
                              <button
                                type="button"
                                className="compact-icon warning"
                                title="Reject payment"
                                aria-label={`Reject payment ${String((record as unknown as Record<string, unknown>).paymentId ?? record.id)}`}
                                onClick={() => verifyPayment(record as Payment, false)}
                              >
                                <XCircle size={17} />
                              </button>
                            </>
                          )}
                          {canWrite && (
                            <button
                              type="button"
                              className="compact-icon edit"
                              title="Edit"
                              aria-label="Edit record"
                              onClick={() => setEditor(record)}
                            >
                              <Pencil size={17} />
                            </button>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              className="compact-icon danger"
                              title="Delete"
                              aria-label="Delete record"
                              onClick={() => setTarget(record)}
                            >
                              <Trash2 size={17} />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="table-footer">
            <span className="tabular-nums">
              Showing{" "}
              {pageRecords.length === 0
                ? 0
                : (safePage - 1) * pageSize + 1}
              –{(safePage - 1) * pageSize + pageRecords.length} of {filtered.length}{" "}
              records
            </span>
            <div className="pagination">
              <Select
                size="sm"
                style={{ width: 120 }}
                aria-label="Rows per page"
                value={String(pageSize)}
                onChange={(value) => {
                  setPageSize(Number(value));
                  setPage(1);
                }}
                options={[10, 25, 50, 100].map((size) => ({
                  value: String(size),
                  label: `${size} / page`,
                }))}
              />
              <Button className="sm" onClick={() => setPage(safePage - 1)} disabled={safePage <= 1}>
                Previous
              </Button>
              <span className="tabular-nums font-medium">
                Page {safePage} of {pageCount}
              </span>
              <Button
                className="sm"
                onClick={() => setPage(safePage + 1)}
                disabled={safePage >= pageCount}
              >
                Next
              </Button>
            </div>
          </div>
          </>
        ) : (
          <EmptyState
            title={
              debouncedQuery.trim()
                ? `No ${config.singular.toLowerCase()} match your search`
                : `No ${config.title.toLowerCase()} yet`
            }
            message={
              debouncedQuery.trim()
                ? "Try a different search term."
                : `Add the first ${config.singular.toLowerCase()} to get started.`
            }
            action={
              canWrite ? (
                <Button variant="primary" onClick={() => setEditor("new")}>
                  <Plus /> Add {config.singular}
                </Button>
              ) : undefined
            }
          />
        )}
      </Panel>
      ) : (
        <RecordEditor
          open
          onClose={() => setEditor(null)}
          config={config}
          ctx={ctx}
          entity={editor !== "new" ? editor : undefined}
          onSave={save}
        />
      )}
      <ConfirmDialog
        open={Boolean(target)}
        onOpenChange={(open) => {
          if (!open) setTarget(null);
        }}
        title={`Delete ${config.singular.toLowerCase()}?`}
        description="This removes the record from the list. Its history is kept for audit purposes."
        destructive
        loading={deleting}
        confirmLabel={`Delete ${config.singular}`}
        onConfirm={async () => {
          if (!target) return;
          setDeleting(true);
          try {
            await deleteRecord(type, target.id, `${config.singular} record deleted.`);
            toast.success(`${config.singular} deleted successfully.`);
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

