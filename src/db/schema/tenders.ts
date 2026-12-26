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

const RECORD_STATUS_SQL =
  "('Not Started','Draft','Pending','Under Review','Approved','Rejected','Completed','On Hold','Submitted','In Progress','Assigned','Cancelled')";
const WORKFLOW_STAGE_SQL =
  "('Draft','Submitted','Fee / EMD Verification','Tender Approval','SD Agreement','Work Order','Work Execution','Work Completion','Closed')";

export const sites = sqliteTable(
  "sites",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    siteId: text("site_id").notNull(),
    name: text("name").notNull(),
    department: text("department").notNull(),
    address: text("address").notNull().default(""),
    district: text("district").notNull(),
    taluka: text("taluka").notNull().default(""),
    city: text("city").notNull(),
    state: text("state").notNull().default("Gujarat"),
    pinCode: text("pin_code").notNull().default(""),
    description: text("description").notNull().default(""),
    status: text("status").notNull().default("Approved"),
    revision: integer("revision").notNull().default(1),
    deletedAt: text("deleted_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (table) => [
    uniqueIndex("sites_org_id_uq").on(table.orgId, table.id),
    uniqueIndex("sites_org_site_id_uq").on(table.orgId, table.siteId),
    index("sites_active_org_updated_idx")
      .on(table.orgId, table.updatedAt, table.id)
      .where(sql`${table.deletedAt} IS NULL`),
    index("sites_active_org_status_idx")
      .on(table.orgId, table.status)
      .where(sql`${table.deletedAt} IS NULL`),
    index("sites_active_org_district_idx")
      .on(table.orgId, table.district)
      .where(sql`${table.deletedAt} IS NULL`),
    check("sites_status_chk", sql`${table.status} IN ${sql.raw(RECORD_STATUS_SQL)}`),
    check("sites_revision_chk", sql`${table.revision} >= 1`),
  ],
);

export const supervisors = sqliteTable(
  "supervisors",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    supervisorId: text("supervisor_id").notNull(),
    name: text("name").notNull(),
    mobile: text("mobile").notNull(),
    email: text("email").notNull(),
    designation: text("designation").notNull().default("Site Supervisor"),
    assignedSiteId: text("assigned_site_id"),
    joiningDate: text("joining_date").notNull(),
    status: text("status").notNull().default("Approved"),
    remarks: text("remarks").notNull().default(""),
    revision: integer("revision").notNull().default(1),
    deletedAt: text("deleted_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (table) => [
    uniqueIndex("supervisors_org_id_uq").on(table.orgId, table.id),
    uniqueIndex("supervisors_org_sup_id_uq").on(table.orgId, table.supervisorId),
    foreignKey({
      name: "supervisors_org_site_fk",
      columns: [table.orgId, table.assignedSiteId],
      foreignColumns: [sites.orgId, sites.id],
    }).onDelete("restrict"),
    index("supervisors_active_org_updated_idx")
      .on(table.orgId, table.updatedAt, table.id)
      .where(sql`${table.deletedAt} IS NULL`),
    index("supervisors_active_org_site_idx")
      .on(table.orgId, table.assignedSiteId)
      .where(sql`${table.deletedAt} IS NULL AND ${table.assignedSiteId} IS NOT NULL`),
    index("supervisors_active_org_status_idx")
      .on(table.orgId, table.status)
      .where(sql`${table.deletedAt} IS NULL`),
    check("supervisors_status_chk", sql`${table.status} IN ${sql.raw(RECORD_STATUS_SQL)}`),
    check("supervisors_revision_chk", sql`${table.revision} >= 1`),
  ],
);

export const tenders = sqliteTable(
  "tenders",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    tenderId: text("tender_id").notNull(),
    tenderNumber: text("tender_number").notNull(),
    name: text("name").notNull(),
    referenceNumber: text("reference_number").notNull().default(""),
    department: text("department").notNull(),
    organization: text("organization").notNull().default(""),
    category: text("category").notNull(),
    tenderType: text("tender_type").notNull().default("Open Tender"),
    description: text("description").notNull().default(""),
    applicationDate: text("application_date").notNull(),
    submissionDeadline: text("submission_deadline").notNull(),
    openingDate: text("opening_date").notNull().default(""),
    // Currency stored in integer minor units (INR paise: 1 INR = 100 paise)
    amountPaise: integer("amount_paise").notNull().default(0),
    emdAmountPaise: integer("emd_amount_paise").notNull().default(0),
    feeAmountPaise: integer("fee_amount_paise").notNull().default(0),
    securityDepositPaise: integer("security_deposit_paise").notNull().default(0),
    validityDays: integer("validity_days").notNull().default(120),
    paymentMode: text("payment_mode").notNull().default("NEFT"),
    financialRemarks: text("financial_remarks").notNull().default(""),
    // Snapshot/free-text site & supervisor fields retained when ad-hoc or historical
    siteId: text("site_id"),
    siteName: text("site_name").notNull(),
    siteAddress: text("site_address").notNull().default(""),
    district: text("district").notNull(),
    taluka: text("taluka").notNull().default(""),
    city: text("city").notNull().default(""),
    state: text("state").notNull().default("Gujarat"),
    pinCode: text("pin_code").notNull().default(""),
    supervisorId: text("supervisor_id"),
    supervisorName: text("supervisor_name").notNull().default(""),
    siteContact: text("site_contact").notNull().default(""),
    assignedEmployee: text("assigned_employee").notNull(),
    notes: text("notes").notNull().default(""),
    internalRemarks: text("internal_remarks").notNull().default(""),
    status: text("status").notNull().default("Draft"),
    workflowStage: text("workflow_stage").notNull().default("Draft"),
    revision: integer("revision").notNull().default(1),
    deletedAt: text("deleted_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (table) => [
    uniqueIndex("tenders_org_id_uq").on(table.orgId, table.id),
    uniqueIndex("tenders_org_tender_id_uq").on(table.orgId, table.tenderId),
    foreignKey({
      name: "tenders_org_site_fk",
      columns: [table.orgId, table.siteId],
      foreignColumns: [sites.orgId, sites.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "tenders_org_supervisor_fk",
      columns: [table.orgId, table.supervisorId],
      foreignColumns: [supervisors.orgId, supervisors.id],
    }).onDelete("restrict"),
    index("tenders_active_org_updated_idx")
      .on(table.orgId, table.updatedAt, table.id)
      .where(sql`${table.deletedAt} IS NULL`),
    index("tenders_active_org_status_deadline_idx")
      .on(table.orgId, table.status, table.submissionDeadline, table.id)
      .where(sql`${table.deletedAt} IS NULL`),
    index("tenders_active_org_deadline_idx")
      .on(table.orgId, table.submissionDeadline, table.id)
      .where(sql`${table.deletedAt} IS NULL`),
    index("tenders_active_org_stage_idx")
      .on(table.orgId, table.workflowStage)
      .where(sql`${table.deletedAt} IS NULL`),
    index("tenders_active_org_dept_idx")
      .on(table.orgId, table.department)
      .where(sql`${table.deletedAt} IS NULL`),
    index("tenders_active_org_app_date_idx")
      .on(table.orgId, table.applicationDate, table.id)
      .where(sql`${table.deletedAt} IS NULL`),
    index("tenders_active_org_amount_idx")
      .on(table.orgId, table.amountPaise, table.id)
      .where(sql`${table.deletedAt} IS NULL`),
    index("tenders_active_org_sup_idx")
      .on(table.orgId, table.supervisorId, table.updatedAt, table.id)
      .where(sql`${table.deletedAt} IS NULL`),
    index("tenders_active_org_site_idx")
      .on(table.orgId, table.siteId)
      .where(sql`${table.deletedAt} IS NULL AND ${table.siteId} IS NOT NULL`),
    check("tenders_amount_chk", sql`${table.amountPaise} >= 0`),
    check("tenders_emd_chk", sql`${table.emdAmountPaise} >= 0`),
    check("tenders_fee_chk", sql`${table.feeAmountPaise} >= 0`),
    check("tenders_sd_chk", sql`${table.securityDepositPaise} >= 0`),
    check("tenders_validity_chk", sql`${table.validityDays} >= 1 AND ${table.validityDays} <= 3650`),
    check("tenders_status_chk", sql`${table.status} IN ${sql.raw(RECORD_STATUS_SQL)}`),
    check("tenders_stage_chk", sql`${table.workflowStage} IN ${sql.raw(WORKFLOW_STAGE_SQL)}`),
    check("tenders_revision_chk", sql`${table.revision} >= 1`),
  ],
);

/**
 * Append-only approval history table.
 * Composite FK uses ON DELETE RESTRICT so workflow history is never silently wiped.
 */
export const approvals = sqliteTable(
  "approvals",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    tenderId: text("tender_id").notNull(),
    stage: text("stage").notNull(),
    previousStatus: text("previous_status").notNull(),
    newStatus: text("new_status").notNull(),
    changedByUserId: text("changed_by_user_id"),
    // Explicit historical actor snapshot preserved if the user is later renamed/deactivated
    changedBy: text("changed_by").notNull(),
    remarks: text("remarks").notNull(),
    supportingDocument: text("supporting_document"),
    rejectionReason: text("rejection_reason"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    foreignKey({
      name: "approvals_org_tender_fk",
      columns: [table.orgId, table.tenderId],
      foreignColumns: [tenders.orgId, tenders.id],
    }).onDelete("restrict"),
    index("approvals_org_tender_created_idx").on(table.orgId, table.tenderId, table.createdAt, table.id),
    index("approvals_org_status_idx").on(table.orgId, table.newStatus),
    index("approvals_org_created_idx").on(table.orgId, table.createdAt, table.id),
    check("approvals_stage_chk", sql`${table.stage} IN ${sql.raw(WORKFLOW_STAGE_SQL)}`),
    check("approvals_prev_status_chk", sql`${table.previousStatus} IN ${sql.raw(RECORD_STATUS_SQL)}`),
    check("approvals_new_status_chk", sql`${table.newStatus} IN ${sql.raw(RECORD_STATUS_SQL)}`),
  ],
);
