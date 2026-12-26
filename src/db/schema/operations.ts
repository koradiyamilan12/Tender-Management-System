import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { organizations } from "./auth";
import { documents } from "./system";
import { sites, supervisors, tenders } from "./tenders";

const RECORD_STATUS_SQL =
  "('Not Started','Draft','Pending','Under Review','Approved','Rejected','Completed','On Hold','Submitted','In Progress','Assigned','Cancelled')";

export const bankGuarantees = sqliteTable(
  "bank_guarantees",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    guaranteeId: text("guarantee_id").notNull(),
    guaranteeNumber: text("guarantee_number").notNull(),
    tenderId: text("tender_id").notNull(),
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
    foreignKey({
      name: "bg_org_tender_fk",
      columns: [table.orgId, table.tenderId],
      foreignColumns: [tenders.orgId, tenders.id],
    }).onDelete("restrict"),
    index("bg_active_org_updated_idx")
      .on(table.orgId, table.updatedAt, table.id)
      .where(sql`${table.deletedAt} IS NULL`),
    index("bg_active_org_tender_idx")
      .on(table.orgId, table.tenderId)
      .where(sql`${table.deletedAt} IS NULL`),
    index("bg_active_org_status_idx")
      .on(table.orgId, table.status)
      .where(sql`${table.deletedAt} IS NULL`),
    index("bg_active_org_expiry_idx")
      .on(table.orgId, table.expiryDate, table.id)
      .where(sql`${table.deletedAt} IS NULL`),
    check("bg_amount_chk", sql`${table.guaranteeAmountPaise} >= 0`),
    check("bg_currency_chk", sql`${table.currency} = 'INR'`),
    check(
      "bg_type_chk",
      sql`${table.guaranteeType} IN ('Bid Security','Performance','Advance Payment','Retention','Mobilization')`,
    ),
    check(
      "bg_status_chk",
      sql`${table.status} IN ('Active','Expiring Soon','Expired','Released','Cancelled','Claimed')`,
    ),
    check(
      "bg_confirm_chk",
      sql`${table.confirmationStatus} IN ('Pending','Confirmed','Rejected')`,
    ),
    check("bg_dates_chk", sql`${table.expiryDate} >= ${table.issueDate} AND ${table.claimExpiryDate} >= ${table.expiryDate}`),
    check("bg_revision_chk", sql`${table.revision} >= 1`),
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
    tenderId: text("tender_id").notNull(),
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
    // Explicit historical actor snapshot preserved if verifier is later deactivated
    verifiedBy: text("verified_by"),
    verifiedByUserId: text("verified_by_user_id"),
    verificationDate: text("verification_date"),
    remarks: text("remarks").notNull().default(""),
    revision: integer("revision").notNull().default(1),
    deletedAt: text("deleted_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (table) => [
    uniqueIndex("payments_org_payment_id_uq").on(table.orgId, table.paymentId),
    foreignKey({
      name: "payments_org_tender_fk",
      columns: [table.orgId, table.tenderId],
      foreignColumns: [tenders.orgId, tenders.id],
    }).onDelete("restrict"),
    index("payments_active_org_updated_idx")
      .on(table.orgId, table.updatedAt, table.id)
      .where(sql`${table.deletedAt} IS NULL`),
    index("payments_active_org_tender_idx")
      .on(table.orgId, table.tenderId)
      .where(sql`${table.deletedAt} IS NULL`),
    index("payments_active_org_status_idx")
      .on(table.orgId, table.paymentStatus)
      .where(sql`${table.deletedAt} IS NULL`),
    index("payments_active_org_ver_idx")
      .on(table.orgId, table.verificationStatus)
      .where(sql`${table.deletedAt} IS NULL`),
    index("payments_active_org_date_idx")
      .on(table.orgId, table.paymentDate, table.id)
      .where(sql`${table.deletedAt} IS NULL`),
    check("payments_fee_chk", sql`${table.feeAmountPaise} >= 0`),
    check("payments_emd_chk", sql`${table.emdAmountPaise} >= 0`),
    check("payments_type_chk", sql`${table.paymentType} IN ('Tender Fee','EMD','Combined')`),
    check(
      "payments_status_chk",
      sql`${table.paymentStatus} IN ('Not Paid','Paid','Pending Verification','Verified','Rejected','Refunded')`,
    ),
    check("payments_ver_status_chk", sql`${table.verificationStatus} IN ${sql.raw(RECORD_STATUS_SQL)}`),
    check("payments_revision_chk", sql`${table.revision} >= 1`),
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
    tenderId: text("tender_id").notNull(),
    agreementNumber: text("agreement_number").notNull(),
    agreementDate: text("agreement_date").notNull(),
    securityDepositPaise: integer("security_deposit_paise").notNull().default(0),
    startDate: text("start_date").notNull(),
    endDate: text("end_date").notNull(),
    contractorName: text("contractor_name").notNull(),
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
    foreignKey({
      name: "agreements_org_tender_fk",
      columns: [table.orgId, table.tenderId],
      foreignColumns: [tenders.orgId, tenders.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "agreements_org_doc_fk",
      columns: [table.orgId, table.documentId],
      foreignColumns: [documents.orgId, documents.id],
    }).onDelete("restrict"),
    index("agreements_active_org_updated_idx")
      .on(table.orgId, table.updatedAt, table.id)
      .where(sql`${table.deletedAt} IS NULL`),
    index("agreements_active_org_tender_idx")
      .on(table.orgId, table.tenderId)
      .where(sql`${table.deletedAt} IS NULL`),
    index("agreements_active_org_status_idx")
      .on(table.orgId, table.approvalStatus)
      .where(sql`${table.deletedAt} IS NULL`),
    index("agreements_active_org_end_idx")
      .on(table.orgId, table.endDate, table.id)
      .where(sql`${table.deletedAt} IS NULL`),
    index("agreements_active_org_doc_idx")
      .on(table.orgId, table.documentId)
      .where(sql`${table.deletedAt} IS NULL AND ${table.documentId} IS NOT NULL`),
    check("agreements_sd_chk", sql`${table.securityDepositPaise} >= 0`),
    check("agreements_status_chk", sql`${table.approvalStatus} IN ${sql.raw(RECORD_STATUS_SQL)}`),
    check("agreements_revision_chk", sql`${table.revision} >= 1`),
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
    tenderId: text("tender_id").notNull(),
    contractorName: text("contractor_name").notNull(),
    orderDate: text("order_date").notNull(),
    startDate: text("start_date").notNull(),
    expectedCompletionDate: text("expected_completion_date").notNull(),
    amountPaise: integer("amount_paise").notNull().default(0),
    description: text("description").notNull().default(""),
    // Retained as free-text input because Work Order form accepts supervisor name directly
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
    uniqueIndex("wo_org_id_uq").on(table.orgId, table.id),
    uniqueIndex("wo_org_wo_id_uq").on(table.orgId, table.workOrderId),
    foreignKey({
      name: "wo_org_tender_fk",
      columns: [table.orgId, table.tenderId],
      foreignColumns: [tenders.orgId, tenders.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "wo_org_doc_fk",
      columns: [table.orgId, table.documentId],
      foreignColumns: [documents.orgId, documents.id],
    }).onDelete("restrict"),
    index("wo_active_org_updated_idx")
      .on(table.orgId, table.updatedAt, table.id)
      .where(sql`${table.deletedAt} IS NULL`),
    index("wo_active_org_tender_idx")
      .on(table.orgId, table.tenderId)
      .where(sql`${table.deletedAt} IS NULL`),
    index("wo_active_org_status_idx")
      .on(table.orgId, table.status)
      .where(sql`${table.deletedAt} IS NULL`),
    index("wo_active_org_due_idx")
      .on(table.orgId, table.expectedCompletionDate, table.id)
      .where(sql`${table.deletedAt} IS NULL`),
    index("wo_active_org_doc_idx")
      .on(table.orgId, table.documentId)
      .where(sql`${table.deletedAt} IS NULL AND ${table.documentId} IS NOT NULL`),
    check("wo_amount_chk", sql`${table.amountPaise} >= 0`),
    check("wo_status_chk", sql`${table.status} IN ${sql.raw(RECORD_STATUS_SQL)}`),
    check("wo_revision_chk", sql`${table.revision} >= 1`),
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
    tenderId: text("tender_id").notNull(),
    workOrderId: text("work_order_id").notNull(),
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
    foreignKey({
      name: "wc_org_tender_fk",
      columns: [table.orgId, table.tenderId],
      foreignColumns: [tenders.orgId, tenders.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "wc_org_wo_fk",
      columns: [table.orgId, table.workOrderId],
      foreignColumns: [workOrders.orgId, workOrders.id],
    }).onDelete("restrict"),
    index("wc_active_org_updated_idx")
      .on(table.orgId, table.updatedAt, table.id)
      .where(sql`${table.deletedAt} IS NULL`),
    index("wc_active_org_tender_idx")
      .on(table.orgId, table.tenderId)
      .where(sql`${table.deletedAt} IS NULL`),
    index("wc_active_org_wo_idx")
      .on(table.orgId, table.workOrderId)
      .where(sql`${table.deletedAt} IS NULL`),
    index("wc_active_org_insp_idx")
      .on(table.orgId, table.inspectionStatus)
      .where(sql`${table.deletedAt} IS NULL`),
    check("wc_amount_chk", sql`${table.approvedAmountPaise} >= 0`),
    check("wc_insp_status_chk", sql`${table.inspectionStatus} IN ${sql.raw(RECORD_STATUS_SQL)}`),
    check("wc_status_chk", sql`${table.status} IN ${sql.raw(RECORD_STATUS_SQL)}`),
    check("wc_revision_chk", sql`${table.revision} >= 1`),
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
    supervisorId: text("supervisor_id").notNull(),
    siteId: text("site_id").notNull(),
    workOrderId: text("work_order_id"),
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
    foreignKey({
      name: "daily_org_sup_fk",
      columns: [table.orgId, table.supervisorId],
      foreignColumns: [supervisors.orgId, supervisors.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "daily_org_site_fk",
      columns: [table.orgId, table.siteId],
      foreignColumns: [sites.orgId, sites.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "daily_org_wo_fk",
      columns: [table.orgId, table.workOrderId],
      foreignColumns: [workOrders.orgId, workOrders.id],
    }).onDelete("restrict"),
    index("daily_active_org_date_idx")
      .on(table.orgId, table.reportDate, table.createdAt, table.id)
      .where(sql`${table.deletedAt} IS NULL`),
    index("daily_active_org_sup_idx")
      .on(table.orgId, table.supervisorId)
      .where(sql`${table.deletedAt} IS NULL`),
    index("daily_active_org_site_idx")
      .on(table.orgId, table.siteId)
      .where(sql`${table.deletedAt} IS NULL`),
    index("daily_active_org_wo_idx")
      .on(table.orgId, table.workOrderId)
      .where(sql`${table.deletedAt} IS NULL AND ${table.workOrderId} IS NOT NULL`),
    index("daily_active_org_status_idx")
      .on(table.orgId, table.status)
      .where(sql`${table.deletedAt} IS NULL`),
    check("daily_progress_chk", sql`${table.progressPercent} >= 0 AND ${table.progressPercent} <= 100`),
    check("daily_workers_chk", sql`${table.workersPresent} >= 0`),
    check("daily_safety_chk", sql`${table.safetyIncidents} >= 0`),
    check("daily_status_chk", sql`${table.status} IN ('On Track','Delayed','Blocked')`),
    check("daily_revision_chk", sql`${table.revision} >= 1`),
  ],
);
