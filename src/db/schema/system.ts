import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { organizations, users } from "./auth";
import { tenders } from "./tenders";

export const documents = sqliteTable(
  "documents",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    documentId: text("document_id").notNull(),
    tenderId: text("tender_id"),
    title: text("title").notNull(),
    originalFileName: text("original_file_name").notNull(),
    fileName: text("file_name").notNull(),
    objectKey: text("object_key"),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull().default(0),
    sha256: text("sha256"),
    category: text("category").notNull(),
    source: text("source", { enum: ["Upload", "Generated"] })
      .notNull()
      .default("Upload"),
    description: text("description").notNull().default(""),
    uploadStatus: text("upload_status", {
      enum: ["pending", "uploading", "ready", "failed", "missing"],
    })
      .notNull()
      .default("pending"),
    deleteStatus: text("delete_status", {
      enum: ["active", "pending_delete", "deleted"],
    })
      .notNull()
      .default("active"),
    uploadError: text("upload_error"),
    uploadedAt: text("uploaded_at"),
    revision: integer("revision").notNull().default(1),
    deletedAt: text("deleted_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (table) => [
    uniqueIndex("docs_org_id_uq").on(table.orgId, table.id),
    uniqueIndex("docs_org_doc_id_uq").on(table.orgId, table.documentId),
    uniqueIndex("docs_object_key_uq")
      .on(table.objectKey)
      .where(sql`${table.objectKey} IS NOT NULL`),
    foreignKey({
      name: "docs_org_tender_fk",
      columns: [table.orgId, table.tenderId],
      foreignColumns: [tenders.orgId, tenders.id],
    }).onDelete("restrict"),
    index("docs_active_org_created_idx")
      .on(table.orgId, table.createdAt, table.id)
      .where(sql`${table.deletedAt} IS NULL`),
    index("docs_active_org_tender_idx")
      .on(table.orgId, table.tenderId)
      .where(sql`${table.deletedAt} IS NULL AND ${table.tenderId} IS NOT NULL`),
    index("docs_active_org_category_idx")
      .on(table.orgId, table.category)
      .where(sql`${table.deletedAt} IS NULL`),
    index("docs_active_org_sha256_idx")
      .on(table.orgId, table.sha256)
      .where(sql`${table.deletedAt} IS NULL AND ${table.sha256} IS NOT NULL`),
    index("docs_active_org_upload_status_idx")
      .on(table.orgId, table.uploadStatus)
      .where(sql`${table.deletedAt} IS NULL`),
    index("docs_pending_delete_idx")
      .on(table.orgId, table.deleteStatus)
      .where(sql`${table.deleteStatus} = 'pending_delete'`),
    check("docs_size_chk", sql`${table.sizeBytes} >= 0`),
    check("docs_source_chk", sql`${table.source} IN ('Upload','Generated')`),
    check(
      "docs_upload_status_chk",
      sql`${table.uploadStatus} IN ('pending','uploading','ready','failed','missing')`,
    ),
    check(
      "docs_delete_status_chk",
      sql`${table.deleteStatus} IN ('active','pending_delete','deleted')`,
    ),
    check("docs_revision_chk", sql`${table.revision} >= 1`),
  ],
);

export const notifications = sqliteTable(
  "notifications",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    notificationId: text("notification_id").notNull(),
    userId: text("user_id"),
    title: text("title").notNull(),
    message: text("message").notNull(),
    kind: text("kind", {
      enum: ["deadline", "approval", "payment", "agreement", "work"],
    }).notNull(),
    read: integer("read", { mode: "boolean" }).notNull().default(false),
    tenderId: text("tender_id"),
    dueDate: text("due_date"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("notif_org_notif_id_uq").on(table.orgId, table.notificationId),
    uniqueIndex("notif_org_id_uq").on(table.orgId, table.id),
    foreignKey({
      name: "notif_org_tender_fk",
      columns: [table.orgId, table.tenderId],
      foreignColumns: [tenders.orgId, tenders.id],
    }).onDelete("restrict"),
    index("notif_org_created_idx").on(table.orgId, table.createdAt, table.id),
    index("notif_org_unread_idx")
      .on(table.orgId, table.createdAt)
      .where(sql`${table.read} = 0`),
    index("notif_org_kind_idx").on(table.orgId, table.kind),
    index("notif_org_due_idx")
      .on(table.orgId, table.dueDate)
      .where(sql`${table.dueDate} IS NOT NULL`),
    check(
      "notif_kind_chk",
      sql`${table.kind} IN ('deadline','approval','payment','agreement','work')`,
    ),
    check("notif_read_chk", sql`${table.read} IN (0, 1)`),
  ],
);

/**
 * Per-user read state for notifications. Broadcast rows (notifications.user_id IS NULL)
 * are visible to every org user; a row here overrides the legacy notifications.read flag
 * for that specific user. Targeted rows (user_id set) are visible only to that user.
 */
export const notificationUserState = sqliteTable(
  "notification_user_state",
  {
    orgId: text("org_id").notNull(),
    notificationId: text("notification_id").notNull(),
    userId: text("user_id").notNull(),
    read: integer("read", { mode: "boolean" }).notNull().default(false),
    readAt: text("read_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.orgId, table.notificationId, table.userId] }),
    foreignKey({
      name: "notif_state_org_notif_fk",
      columns: [table.orgId, table.notificationId],
      foreignColumns: [notifications.orgId, notifications.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "notif_state_org_user_fk",
      columns: [table.orgId, table.userId],
      foreignColumns: [users.orgId, users.id],
    }).onDelete("cascade"),
    check("notif_state_read_chk", sql`${table.read} IN (0, 1)`),
  ],
);

/**
 * Append-only audit log table.
 */
export const auditLogs = sqliteTable(
  "audit_logs",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    logId: text("log_id").notNull(),
    action: text("action").notNull(),
    module: text("module").notNull(),
    recordId: text("record_id").notNull(),
    description: text("description").notNull(),
    actorUserId: text("actor_user_id"),
    // Explicit historical actor snapshot preserved if user is later renamed/deactivated
    user: text("user").notNull(),
    requestId: text("request_id"),
    previousValue: text("previous_value"),
    newValue: text("new_value"),
    changedFieldsJson: text("changed_fields_json"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("audit_org_created_idx").on(table.orgId, table.createdAt, table.id),
    index("audit_org_record_idx").on(table.orgId, table.recordId, table.createdAt),
    index("audit_org_module_idx").on(table.orgId, table.module, table.createdAt),
  ],
);

export const settings = sqliteTable(
  "settings",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    valueJson: text("value_json").notNull(),
    updatedAt: text("updated_at").notNull(),
    updatedBy: text("updated_by"),
  },
  (table) => [uniqueIndex("settings_org_key_uq").on(table.orgId, table.key)],
);

export const backupHistory = sqliteTable(
  "backup_history",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    backupId: text("backup_id").notNull(),
    kind: text("kind").notNull(),
    fileName: text("file_name").notNull(),
    objectKey: text("object_key"),
    sizeBytes: integer("size_bytes").notNull().default(0),
    sha256: text("sha256").notNull().default(""),
    recordCount: integer("record_count").notNull().default(0),
    attachmentCount: integer("attachment_count").notNull().default(0),
    schemaVersion: integer("schema_version").notNull().default(5),
    appVersion: text("app_version").notNull().default("3.0.0"),
    status: text("status", { enum: ["completed", "failed", "in_progress"] })
      .notNull()
      .default("completed"),
    notes: text("notes"),
    createdBy: text("created_by"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("backup_org_backup_id_uq").on(table.orgId, table.backupId),
    index("backup_org_created_idx").on(table.orgId, table.createdAt, table.id),
    check("backup_size_chk", sql`${table.sizeBytes} >= 0`),
    check("backup_record_count_chk", sql`${table.recordCount} >= 0`),
    check("backup_attachment_count_chk", sql`${table.attachmentCount} >= 0`),
    check("backup_status_chk", sql`${table.status} IN ('completed','failed','in_progress')`),
  ],
);

/**
 * Tracks idempotent, resumable imports from legacy Dexie IndexedDB / JSON / ZIP backups.
 */
export const migrationImports = sqliteTable(
  "migration_imports",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    batchId: text("batch_id").notNull(),
    entityType: text("entity_type").notNull(),
    legacyId: text("legacy_id").notNull(),
    cloudId: text("cloud_id").notNull(),
    checksum: text("checksum"),
    status: text("status", { enum: ["imported", "skipped", "failed"] })
      .notNull()
      .default("imported"),
    errorMessage: text("error_message"),
    importedBy: text("imported_by"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("mig_org_entity_legacy_uq").on(
      table.orgId,
      table.entityType,
      table.legacyId,
    ),
    index("mig_org_batch_idx").on(table.orgId, table.batchId),
    check("mig_status_chk", sql`${table.status} IN ('imported','skipped','failed')`),
  ],
);

export const pushSubscriptions = sqliteTable(
  "push_subscriptions",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: text("user_id"),
    endpoint: text("endpoint").notNull().unique(),
    expirationTime: integer("expiration_time"),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    categoriesJson: text("categories_json"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("push_org_user_idx").on(table.orgId, table.userId)],
);
