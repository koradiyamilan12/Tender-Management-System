import { paiseToRupees } from "@/lib/money";
import type {
  Agreement,
  Approval,
  AuditFieldChange,
  AuditLog,
  BankGuarantee,
  DocumentCategory,
  ManagedDocument,
  Notification,
  Payment,
  RecordStatus,
  Site,
  Supervisor,
  SupervisorDailyUpdate,
  Tender,
  WorkCompletion,
  WorkOrder,
  WorkflowStage,
} from "@/types/domain";
import type * as schema from "@/db/schema";

type Row<T extends { $inferSelect: unknown }> = T["$inferSelect"];

export function mapSite(row: Row<typeof schema.sites>): Site {
  return {
    id: row.id,
    siteId: row.siteId,
    name: row.name,
    department: row.department,
    address: row.address,
    district: row.district,
    taluka: row.taluka,
    city: row.city,
    state: row.state,
    pinCode: row.pinCode,
    description: row.description,
    status: row.status as RecordStatus,
    revision: row.revision,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deleted: Boolean(row.deletedAt),
  };
}

export function mapSupervisor(
  row: Row<typeof schema.supervisors>,
  joined?: { assignedSiteName?: string | null },
): Supervisor {
  return {
    id: row.id,
    supervisorId: row.supervisorId,
    name: row.name,
    mobile: row.mobile,
    email: row.email,
    designation: row.designation,
    assignedSiteId: row.assignedSiteId ?? undefined,
    assignedSiteName: joined?.assignedSiteName ?? undefined,
    joiningDate: row.joiningDate,
    status: row.status as RecordStatus,
    remarks: row.remarks,
    revision: row.revision,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deleted: Boolean(row.deletedAt),
  };
}

export function mapTender(row: Row<typeof schema.tenders>): Tender {
  return {
    id: row.id,
    tenderId: row.tenderId,
    tenderNumber: row.tenderNumber,
    name: row.name,
    referenceNumber: row.referenceNumber,
    department: row.department,
    organization: row.organization,
    category: row.category,
    tenderType: row.tenderType,
    description: row.description,
    applicationDate: row.applicationDate,
    submissionDeadline: row.submissionDeadline,
    openingDate: row.openingDate,
    amount: paiseToRupees(row.amountPaise),
    emdAmount: paiseToRupees(row.emdAmountPaise),
    feeAmount: paiseToRupees(row.feeAmountPaise),
    securityDeposit: paiseToRupees(row.securityDepositPaise),
    validityDays: row.validityDays,
    paymentMode: row.paymentMode,
    financialRemarks: row.financialRemarks,
    siteId: row.siteId ?? undefined,
    siteName: row.siteName,
    siteAddress: row.siteAddress,
    district: row.district,
    taluka: row.taluka,
    city: row.city,
    state: row.state,
    pinCode: row.pinCode,
    supervisorId: row.supervisorId ?? undefined,
    supervisorName: row.supervisorName,
    siteContact: row.siteContact,
    assignedEmployee: row.assignedEmployee,
    notes: row.notes,
    internalRemarks: row.internalRemarks,
    status: row.status as RecordStatus,
    workflowStage: row.workflowStage as WorkflowStage,
    revision: row.revision,
    syncStatus: "synced",
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deleted: Boolean(row.deletedAt),
  };
}

export function mapApproval(row: Row<typeof schema.approvals>): Approval {
  return {
    id: row.id,
    tenderId: row.tenderId,
    stage: row.stage as WorkflowStage,
    previousStatus: row.previousStatus as RecordStatus,
    newStatus: row.newStatus as RecordStatus,
    changedBy: row.changedBy,
    remarks: row.remarks,
    supportingDocument: row.supportingDocument ?? undefined,
    rejectionReason: row.rejectionReason ?? undefined,
    syncStatus: "synced",
    createdAt: row.createdAt,
    updatedAt: row.createdAt,
  };
}

export function mapBankGuarantee(
  row: Row<typeof schema.bankGuarantees>,
  joined?: { tenderName?: string | null },
): BankGuarantee {
  return {
    id: row.id,
    guaranteeId: row.guaranteeId,
    guaranteeNumber: row.guaranteeNumber,
    tenderId: row.tenderId,
    tenderName: joined?.tenderName ?? "",
    guaranteeType: row.guaranteeType as BankGuarantee["guaranteeType"],
    beneficiary: row.beneficiary,
    applicant: row.applicant,
    issuingBank: row.issuingBank,
    bankBranch: row.bankBranch,
    guaranteeAmount: paiseToRupees(row.guaranteeAmountPaise),
    currency: "INR",
    issueDate: row.issueDate,
    expiryDate: row.expiryDate,
    claimExpiryDate: row.claimExpiryDate,
    status: row.status as BankGuarantee["status"],
    confirmationStatus: row.confirmationStatus as BankGuarantee["confirmationStatus"],
    remarks: row.remarks,
    revision: row.revision,
    syncStatus: "synced",
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deleted: Boolean(row.deletedAt),
  };
}

export function mapPayment(
  row: Row<typeof schema.payments>,
  joined?: { tenderName?: string | null },
): Payment {
  return {
    id: row.id,
    paymentId: row.paymentId,
    tenderId: row.tenderId,
    tenderName: joined?.tenderName ?? "",
    feeAmount: paiseToRupees(row.feeAmountPaise),
    emdAmount: paiseToRupees(row.emdAmountPaise),
    paymentType: row.paymentType as Payment["paymentType"],
    paymentMode: row.paymentMode,
    transactionNumber: row.transactionNumber,
    receiptNumber: row.receiptNumber,
    paymentDate: row.paymentDate,
    bankName: row.bankName,
    paymentStatus: row.paymentStatus as Payment["paymentStatus"],
    verificationStatus: row.verificationStatus as RecordStatus,
    verifiedBy: row.verifiedBy ?? undefined,
    verificationDate: row.verificationDate ?? undefined,
    remarks: row.remarks,
    revision: row.revision,
    syncStatus: "synced",
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deleted: Boolean(row.deletedAt),
  };
}

export function mapAgreement(
  row: Row<typeof schema.sdAgreements>,
  joined?: { tenderName?: string | null; department?: string | null },
): Agreement {
  return {
    id: row.id,
    agreementId: row.agreementId,
    tenderId: row.tenderId,
    tenderName: joined?.tenderName ?? "",
    agreementNumber: row.agreementNumber,
    agreementDate: row.agreementDate,
    securityDeposit: paiseToRupees(row.securityDepositPaise),
    startDate: row.startDate,
    endDate: row.endDate,
    contractorName: row.contractorName,
    department: joined?.department ?? "",
    approvalStatus: row.approvalStatus as RecordStatus,
    remarks: row.remarks,
    documentId: row.documentId ?? undefined,
    revision: row.revision,
    syncStatus: "synced",
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deleted: Boolean(row.deletedAt),
  };
}

export function mapWorkOrder(
  row: Row<typeof schema.workOrders>,
  joined?: {
    tenderName?: string | null;
    department?: string | null;
    siteName?: string | null;
  },
): WorkOrder {
  return {
    id: row.id,
    workOrderId: row.workOrderId,
    workOrderNumber: row.workOrderNumber,
    tenderId: row.tenderId,
    tenderName: joined?.tenderName ?? "",
    department: joined?.department ?? "",
    siteName: joined?.siteName ?? "",
    contractorName: row.contractorName,
    orderDate: row.orderDate,
    startDate: row.startDate,
    expectedCompletionDate: row.expectedCompletionDate,
    amount: paiseToRupees(row.amountPaise),
    description: row.description,
    supervisorName: row.supervisorName,
    status: row.status as RecordStatus,
    remarks: row.remarks,
    documentId: row.documentId ?? undefined,
    revision: row.revision,
    syncStatus: "synced",
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deleted: Boolean(row.deletedAt),
  };
}

export function mapWorkCompletion(
  row: Row<typeof schema.workCompletions>,
  joined?: { siteName?: string | null; supervisorName?: string | null },
): WorkCompletion {
  return {
    id: row.id,
    completionId: row.completionId,
    tenderId: row.tenderId,
    workOrderId: row.workOrderId,
    siteName: joined?.siteName ?? "",
    supervisorName: joined?.supervisorName ?? "",
    workStartDate: row.workStartDate,
    actualCompletionDate: row.actualCompletionDate,
    approvedAmount: paiseToRupees(row.approvedAmountPaise),
    description: row.description,
    inspectionDate: row.inspectionDate,
    inspectionStatus: row.inspectionStatus as RecordStatus,
    certificateNumber: row.certificateNumber,
    certificateDate: row.certificateDate,
    status: row.status as RecordStatus,
    remarks: row.remarks,
    revision: row.revision,
    syncStatus: "synced",
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deleted: Boolean(row.deletedAt),
  };
}

export function mapDailyUpdate(
  row: Row<typeof schema.dailyUpdates>,
  joined?: {
    supervisorName?: string | null;
    siteName?: string | null;
    workOrderNumber?: string | null;
  },
): SupervisorDailyUpdate {
  return {
    id: row.id,
    reportId: row.reportId,
    reportDate: row.reportDate,
    supervisorId: row.supervisorId,
    supervisorName: joined?.supervisorName ?? "",
    siteId: row.siteId,
    siteName: joined?.siteName ?? "",
    workOrderId: row.workOrderId ?? undefined,
    workOrderNumber: joined?.workOrderNumber ?? undefined,
    workCompleted: row.workCompleted,
    progressPercent: row.progressPercent,
    workersPresent: row.workersPresent,
    materialsUsed: row.materialsUsed,
    issues: row.issues,
    nextDayPlan: row.nextDayPlan,
    safetyIncidents: row.safetyIncidents,
    status: row.status,
    revision: row.revision,
    syncStatus: "synced",
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deleted: Boolean(row.deletedAt),
  };
}

export function mapDocument(row: Row<typeof schema.documents>): ManagedDocument {
  return {
    id: row.id,
    documentId: row.documentId,
    tenderId: row.tenderId ?? undefined,
    title: row.title,
    category: row.category as DocumentCategory,
    fileName: row.fileName,
    mimeType: row.mimeType,
    size: row.sizeBytes,
    source: row.source,
    description: row.description,
    attachmentKey: row.objectKey ?? undefined,
    uploadedAt: row.uploadedAt ?? undefined,
    sha256: row.sha256 ?? undefined,
    storageState:
      row.uploadStatus === "ready"
        ? "synced"
        : row.uploadStatus === "missing"
          ? "missing-binary"
          : "local-only",
    syncStatus:
      row.uploadStatus === "ready"
        ? "synced"
        : row.uploadStatus === "uploading"
          ? "uploading"
          : row.uploadStatus === "failed"
            ? "failed"
            : "pending",
    uploadError: row.uploadError ?? undefined,
    revision: row.revision,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deleted: Boolean(row.deletedAt),
  };
}

export function mapNotification(row: Row<typeof schema.notifications>): Notification {
  return {
    id: row.id,
    notificationId: row.notificationId,
    title: row.title,
    message: row.message,
    kind: row.kind,
    read: Boolean(row.read),
    tenderId: row.tenderId ?? undefined,
    dueDate: row.dueDate ?? undefined,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function mapAuditLog(row: Row<typeof schema.auditLogs>): AuditLog {
  let changedFields: AuditFieldChange[] | undefined;
  if (row.changedFieldsJson) {
    try {
      changedFields = JSON.parse(row.changedFieldsJson) as AuditFieldChange[];
    } catch {
      changedFields = undefined;
    }
  }
  return {
    id: row.id,
    logId: row.logId,
    action: row.action,
    module: row.module,
    recordId: row.recordId,
    description: row.description,
    user: row.user,
    previousValue: row.previousValue ?? undefined,
    newValue: row.newValue ?? undefined,
    changedFields,
    createdAt: row.createdAt,
    updatedAt: row.createdAt,
  };
}
