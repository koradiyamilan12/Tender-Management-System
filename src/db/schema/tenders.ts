import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { organizations } from "./auth";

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
    uniqueIndex("sites_org_site_id_uq").on(table.orgId, table.siteId),
    index("sites_org_status_idx").on(table.orgId, table.status),
    index("sites_org_district_idx").on(table.orgId, table.district),
    index("sites_org_updated_idx").on(table.orgId, table.updatedAt),
    index("sites_org_del_updated_idx").on(table.orgId, table.deletedAt, table.updatedAt),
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
    assignedSiteId: text("assigned_site_id").references(() => sites.id, {
      onDelete: "set null",
    }),
    assignedSiteName: text("assigned_site_name"),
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
    uniqueIndex("supervisors_org_sup_id_uq").on(table.orgId, table.supervisorId),
    index("supervisors_org_site_idx").on(table.orgId, table.assignedSiteId),
    index("supervisors_org_status_idx").on(table.orgId, table.status),
    index("supervisors_org_updated_idx").on(table.orgId, table.updatedAt),
    index("supervisors_org_del_updated_idx").on(table.orgId, table.deletedAt, table.updatedAt),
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
    siteId: text("site_id").references(() => sites.id, { onDelete: "set null" }),
    siteName: text("site_name").notNull(),
    siteAddress: text("site_address").notNull().default(""),
    district: text("district").notNull(),
    taluka: text("taluka").notNull().default(""),
    city: text("city").notNull().default(""),
    state: text("state").notNull().default("Gujarat"),
    pinCode: text("pin_code").notNull().default(""),
    supervisorId: text("supervisor_id").references(() => supervisors.id, {
      onDelete: "set null",
    }),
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
    uniqueIndex("tenders_org_tender_id_uq").on(table.orgId, table.tenderId),
    index("tenders_org_status_idx").on(table.orgId, table.status),
    index("tenders_org_stage_idx").on(table.orgId, table.workflowStage),
    index("tenders_org_dept_idx").on(table.orgId, table.department),
    index("tenders_org_deadline_idx").on(table.orgId, table.submissionDeadline),
    index("tenders_org_app_date_idx").on(table.orgId, table.applicationDate),
    index("tenders_org_amount_idx").on(table.orgId, table.amountPaise),
    index("tenders_org_sup_idx").on(table.orgId, table.supervisorId),
    index("tenders_org_site_idx").on(table.orgId, table.siteId),
    index("tenders_org_updated_idx").on(table.orgId, table.updatedAt),
    index("tenders_org_del_updated_idx").on(table.orgId, table.deletedAt, table.updatedAt),
    index("tenders_org_del_deadline_idx").on(table.orgId, table.deletedAt, table.submissionDeadline),
    index("tenders_org_del_sup_idx").on(table.orgId, table.deletedAt, table.supervisorId),
  ],
);

/**
 * Append-only approval history table.
 */
export const approvals = sqliteTable(
  "approvals",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    tenderId: text("tender_id")
      .notNull()
      .references(() => tenders.id, { onDelete: "cascade" }),
    stage: text("stage").notNull(),
    previousStatus: text("previous_status").notNull(),
    newStatus: text("new_status").notNull(),
    changedByUserId: text("changed_by_user_id"),
    changedBy: text("changed_by").notNull(),
    remarks: text("remarks").notNull(),
    supportingDocument: text("supporting_document"),
    rejectionReason: text("rejection_reason"),
    revision: integer("revision").notNull().default(1),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("approvals_org_tender_idx").on(table.orgId, table.tenderId),
    index("approvals_org_status_idx").on(table.orgId, table.newStatus),
    index("approvals_org_created_idx").on(table.orgId, table.createdAt),
  ],
);
