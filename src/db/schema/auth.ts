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

export const DEFAULT_ORG_ID = "org-default";

export const organizations = sqliteTable(
  "organizations",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    state: text("state").notNull().default("Gujarat"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    check("organizations_id_nonempty", sql`length(trim(${table.id})) > 0`),
    check("organizations_name_nonempty", sql`length(trim(${table.name})) > 0`),
    check("organizations_slug_nonempty", sql`length(trim(${table.slug})) > 0`),
  ],
);

export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    role: text("role", { enum: ["Administrator", "Supervisor", "Viewer"] })
      .notNull()
      .default("Viewer"),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    supervisorId: text("supervisor_id"),
    lastLoginAt: text("last_login_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (table) => [
    uniqueIndex("users_org_id_uq").on(table.orgId, table.id),
    uniqueIndex("users_org_email_uq").on(table.orgId, table.email),
    index("users_email_idx").on(table.email),
    index("users_org_role_idx").on(table.orgId, table.role),
    index("users_org_sup_idx")
      .on(table.orgId, table.supervisorId)
      .where(sql`${table.supervisorId} IS NOT NULL`),
    check("users_role_chk", sql`${table.role} IN ('Administrator', 'Supervisor', 'Viewer')`),
    check("users_is_active_chk", sql`${table.isActive} IN (0, 1)`),
    check("users_email_nonempty", sql`length(trim(${table.email})) > 0`),
  ],
);

export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    orgId: text("org_id").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    csrfToken: text("csrf_token").notNull(),
    expiresAt: text("expires_at").notNull(),
    remember: integer("remember", { mode: "boolean" }).notNull().default(false),
    userAgent: text("user_agent"),
    ipHash: text("ip_hash"),
    createdAt: text("created_at").notNull(),
    lastSeenAt: text("last_seen_at").notNull(),
  },
  (table) => [
    foreignKey({
      name: "sessions_org_user_fk",
      columns: [table.orgId, table.userId],
      foreignColumns: [users.orgId, users.id],
    }).onDelete("cascade"),
    index("sessions_user_idx").on(table.userId),
    index("sessions_expires_idx").on(table.expiresAt),
    check("sessions_remember_chk", sql`${table.remember} IN (0, 1)`),
  ],
);

export const loginAttempts = sqliteTable(
  "login_attempts",
  {
    id: text("id").primaryKey(),
    key: text("key").notNull().unique(),
    count: integer("count").notNull().default(0),
    windowStart: text("window_start").notNull(),
    lockedUntil: text("locked_until"),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("login_attempts_locked_idx")
      .on(table.lockedUntil)
      .where(sql`${table.lockedUntil} IS NOT NULL`),
    check("login_attempts_count_chk", sql`${table.count} >= 0`),
  ],
);
