import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { organizations } from "./auth";
import { tenders } from "./tenders";

export const documents = sqliteTable(
  "documents",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    documentId: text("document_id").notNull(),
    tenderId: text("tender_id").references(() => tenders.id, { onDelete: "set null" }),
    title: text("title").notNull(), // display name
    originalFileName: text("original_file_name").notNull(),
    fileName: text("file_name").notNull(), // current download file name (renamable without copying R2 object)
    objectKey: text("object_key"), // R2 object key (null for metadata-only records)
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
    // Optional legacy Google Drive cross-reference
    driveFileId: text("drive_file_id"),
    driveFolderId: text("drive_folder_id"),
    driveWebViewLink: text("drive_web_view_link"),
    uploadedAt: text("uploaded_at"),
    revision: integer("revision").notNull().default(1),
    deletedAt: text("deleted_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (table) => [
    uniqueIndex("docs_org_doc_id_uq").on(table.orgId, table.documentId),
    index("docs_org_tender_idx").on(table.orgId, table.tenderId),
    index("docs_org_category_idx").on(table.orgId, table.category),
    index("docs_org_sha256_idx").on(table.orgId, table.sha256),
    index("docs_org_upload_status_idx").on(table.orgId, table.uploadStatus),
    index("docs_org_created_idx").on(table.orgId, table.createdAt),
    index("docs_org_del_created_idx").on(table.orgId, table.deletedAt, table.createdAt),
    index("docs_object_key_idx").on(table.objectKey),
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
    userId: text("user_id"), // null = org-wide
    title: text("title").notNull(),
    message: text("message").notNull(),
    kind: text("kind", {
      enum: ["deadline", "approval", "payment", "agreement", "work"],
    }).notNull(),
    read: integer("read", { mode: "boolean" }).notNull().default(false),
    tenderId: text("tender_id").references(() => tenders.id, { onDelete: "set null" }),
    dueDate: text("due_date"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("notif_org_notif_id_uq").on(table.orgId, table.notificationId),
    index("notif_org_read_idx").on(table.orgId, table.read),
    index("notif_org_kind_idx").on(table.orgId, table.kind),
    index("notif_org_due_idx").on(table.orgId, table.dueDate),
    index("notif_org_created_idx").on(table.orgId, table.createdAt),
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
    user: text("user").notNull(),
    requestId: text("request_id"),
    previousValue: text("previous_value"),
    newValue: text("new_value"),
    changedFieldsJson: text("changed_fields_json"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("audit_org_created_idx").on(table.orgId, table.createdAt),
    index("audit_org_record_idx").on(table.orgId, table.recordId),
    index("audit_org_module_idx").on(table.orgId, table.module),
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
    kind: text("kind").notNull(), // "local-zip" | "r2-zip" | "restore-zip" | "legacy-json" | "drive-zip"
    fileName: text("file_name").notNull(),
    objectKey: text("object_key"),
    sizeBytes: integer("size_bytes").notNull().default(0),
    sha256: text("sha256").notNull().default(""),
    recordCount: integer("record_count").notNull().default(0),
    attachmentCount: integer("attachment_count").notNull().default(0),
    schemaVersion: integer("schema_version").notNull().default(4),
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
    index("backup_org_created_idx").on(table.orgId, table.createdAt),
    uniqueIndex("backup_org_backup_id_uq").on(table.orgId, table.backupId),
  ],
);

/**
 * Tracks idempotent, resumable imports from legacy Dexie IndexedDB / JSON backups.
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
