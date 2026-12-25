import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { organizations } from "./auth";
import { sites, supervisors, tenders } from "./tenders";

export const bankGuarantees = sqliteTable(
  "bank_guarantees",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    guaranteeId: text("guarantee_id").notNull(),
    guaranteeNumber: text("guarantee_number").notNull(),
    tenderId: text("tender_id")
      .notNull()
      .references(() => tenders.id, { onDelete: "restrict" }),
    tenderName: text("tender_name").notNull(),
    guaranteeType: text("guarantee_type").notNull(),
    beneficiary: text("beneficiary").notNull(),
    applicant: text("applicant").notNull(),
    issuingBank: text("issuing_bank").notNull(),
    bankBranch: text("bank_branch").notNull(),
    guaranteeAmountPaise: integer("guarantee_amount_paise").notNull().default(0),
    currency: text("currency").notNull().default("INR"),
    issueDate: text("issue_date").notNull(),
    expiryDate: text("expiry_date").notNull(),
    claimExpiryDate: text("claim_expiry_date").notNull(),
    status: text("status").notNull().default("Active"),
    confirmationStatus: text("confirmation_status").notNull().default("Pending"),
    remarks: text("remarks").notNull().default(""),
    revision: integer("revision").notNull().default(1),
    deletedAt: text("deleted_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (table) => [
    uniqueIndex("bg_org_guarantee_id_uq").on(table.orgId, table.guaranteeId),
    uniqueIndex("bg_org_guarantee_num_uq").on(table.orgId, table.guaranteeNumber),
    index("bg_org_tender_idx").on(table.orgId, table.tenderId),
    index("bg_org_status_idx").on(table.orgId, table.status),
    index("bg_org_expiry_idx").on(table.orgId, table.expiryDate),
    index("bg_org_updated_idx").on(table.orgId, table.updatedAt),
    index("bg_org_del_updated_idx").on(table.orgId, table.deletedAt, table.updatedAt),
  ],
);

export const payments = sqliteTable(
  "payments",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    paymentId: text("payment_id").notNull(),
    tenderId: text("tender_id")
      .notNull()
      .references(() => tenders.id, { onDelete: "restrict" }),
    tenderName: text("tender_name").notNull(),
    feeAmountPaise: integer("fee_amount_paise").notNull().default(0),
    emdAmountPaise: integer("emd_amount_paise").notNull().default(0),
    paymentType: text("payment_type").notNull(),
    paymentMode: text("payment_mode").notNull(),
    transactionNumber: text("transaction_number").notNull(),
    receiptNumber: text("receipt_number").notNull(),
    paymentDate: text("payment_date").notNull(),
    bankName: text("bank_name").notNull(),
    paymentStatus: text("payment_status").notNull().default("Pending Verification"),
    verificationStatus: text("verification_status").notNull().default("Pending"),
    verifiedBy: text("verified_by"),
    verifiedByUserId: text("verified_by_user_id"),
    verificationDate: text("verification_date"),
    remarks: text("remarks").notNull().default(""),
    receiptAttachment: text("receipt_attachment"),
    revision: integer("revision").notNull().default(1),
    deletedAt: text("deleted_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (table) => [
    uniqueIndex("payments_org_payment_id_uq").on(table.orgId, table.paymentId),
    index("payments_org_tender_idx").on(table.orgId, table.tenderId),
    index("payments_org_status_idx").on(table.orgId, table.paymentStatus),
    index("payments_org_del_status_idx").on(table.orgId, table.deletedAt, table.paymentStatus),
    index("payments_org_ver_idx").on(table.orgId, table.verificationStatus),
    index("payments_org_date_idx").on(table.orgId, table.paymentDate),
    index("payments_org_updated_idx").on(table.orgId, table.updatedAt),
  ],
);

export const sdAgreements = sqliteTable(
  "sd_agreements",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    agreementId: text("agreement_id").notNull(),
    tenderId: text("tender_id")
      .notNull()
      .references(() => tenders.id, { onDelete: "restrict" }),
    tenderName: text("tender_name").notNull(),
    agreementNumber: text("agreement_number").notNull(),
    agreementDate: text("agreement_date").notNull(),
    securityDepositPaise: integer("security_deposit_paise").notNull().default(0),
    startDate: text("start_date").notNull(),
    endDate: text("end_date").notNull(),
    contractorName: text("contractor_name").notNull(),
    department: text("department").notNull().default(""),
    approvalStatus: text("approval_status").notNull().default("Pending"),
    remarks: text("remarks").notNull().default(""),
    documentId: text("document_id"),
    revision: integer("revision").notNull().default(1),
    deletedAt: text("deleted_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (table) => [
    uniqueIndex("agreements_org_agreement_id_uq").on(table.orgId, table.agreementId),
    index("agreements_org_tender_idx").on(table.orgId, table.tenderId),
    index("agreements_org_status_idx").on(table.orgId, table.approvalStatus),
    index("agreements_org_end_idx").on(table.orgId, table.endDate),
    index("agreements_org_updated_idx").on(table.orgId, table.updatedAt),
  ],
);

export const workOrders = sqliteTable(
  "work_orders",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    workOrderId: text("work_order_id").notNull(),
    workOrderNumber: text("work_order_number").notNull(),
    tenderId: text("tender_id")
      .notNull()
      .references(() => tenders.id, { onDelete: "restrict" }),
    tenderName: text("tender_name").notNull(),
    department: text("department").notNull().default(""),
    siteName: text("site_name").notNull().default(""),
    contractorName: text("contractor_name").notNull(),
    orderDate: text("order_date").notNull(),
    startDate: text("start_date").notNull(),
    expectedCompletionDate: text("expected_completion_date").notNull(),
    amountPaise: integer("amount_paise").notNull().default(0),
    description: text("description").notNull().default(""),
    supervisorName: text("supervisor_name").notNull().default(""),
    status: text("status").notNull().default("Not Started"),
    remarks: text("remarks").notNull().default(""),
    documentId: text("document_id"),
    revision: integer("revision").notNull().default(1),
    deletedAt: text("deleted_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (table) => [
    uniqueIndex("wo_org_wo_id_uq").on(table.orgId, table.workOrderId),
    index("wo_org_tender_idx").on(table.orgId, table.tenderId),
    index("wo_org_status_idx").on(table.orgId, table.status),
    index("wo_org_del_status_idx").on(table.orgId, table.deletedAt, table.status),
    index("wo_org_due_idx").on(table.orgId, table.expectedCompletionDate),
    index("wo_org_updated_idx").on(table.orgId, table.updatedAt),
  ],
);

export const workCompletions = sqliteTable(
  "work_completions",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    completionId: text("completion_id").notNull(),
    tenderId: text("tender_id")
      .notNull()
      .references(() => tenders.id, { onDelete: "restrict" }),
    workOrderId: text("work_order_id").notNull(),
    siteName: text("site_name").notNull().default(""),
    supervisorName: text("supervisor_name").notNull().default(""),
    workStartDate: text("work_start_date").notNull(),
    actualCompletionDate: text("actual_completion_date").notNull(),
    approvedAmountPaise: integer("approved_amount_paise").notNull().default(0),
    description: text("description").notNull().default(""),
    inspectionDate: text("inspection_date").notNull(),
    inspectionStatus: text("inspection_status").notNull().default("Pending"),
    certificateNumber: text("certificate_number").notNull(),
    certificateDate: text("certificate_date").notNull(),
    status: text("status").notNull().default("Under Review"),
    remarks: text("remarks").notNull().default(""),
    revision: integer("revision").notNull().default(1),
    deletedAt: text("deleted_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (table) => [
    uniqueIndex("wc_org_completion_id_uq").on(table.orgId, table.completionId),
    index("wc_org_tender_idx").on(table.orgId, table.tenderId),
    index("wc_org_wo_idx").on(table.orgId, table.workOrderId),
    index("wc_org_insp_idx").on(table.orgId, table.inspectionStatus),
    index("wc_org_updated_idx").on(table.orgId, table.updatedAt),
  ],
);

export const dailyUpdates = sqliteTable(
  "daily_updates",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    reportId: text("report_id").notNull(),
    reportDate: text("report_date").notNull(),
    supervisorId: text("supervisor_id")
      .notNull()
      .references(() => supervisors.id, { onDelete: "restrict" }),
    supervisorName: text("supervisor_name").notNull(),
    siteId: text("site_id")
      .notNull()
      .references(() => sites.id, { onDelete: "restrict" }),
    siteName: text("site_name").notNull(),
    workOrderId: text("work_order_id"),
    workOrderNumber: text("work_order_number"),
    workCompleted: text("work_completed").notNull(),
    progressPercent: integer("progress_percent").notNull().default(0),
    workersPresent: integer("workers_present").notNull().default(0),
    materialsUsed: text("materials_used").notNull().default(""),
    issues: text("issues").notNull().default(""),
    nextDayPlan: text("next_day_plan").notNull().default(""),
    safetyIncidents: integer("safety_incidents").notNull().default(0),
    status: text("status", { enum: ["On Track", "Delayed", "Blocked"] })
      .notNull()
      .default("On Track"),
    revision: integer("revision").notNull().default(1),
    deletedAt: text("deleted_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (table) => [
    uniqueIndex("daily_org_report_id_uq").on(table.orgId, table.reportId),
    index("daily_org_date_idx").on(table.orgId, table.reportDate),
    index("daily_org_sup_idx").on(table.orgId, table.supervisorId),
    index("daily_org_site_idx").on(table.orgId, table.siteId),
    index("daily_org_status_idx").on(table.orgId, table.status),
    index("daily_org_del_date_idx").on(table.orgId, table.deletedAt, table.reportDate),
  ],
);
