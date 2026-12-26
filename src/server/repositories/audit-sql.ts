import "server-only";
import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import type { buildAuditEntry } from "@/server/services/audit";

export type AuditEntryRow = ReturnType<typeof buildAuditEntry>;

/**
 * Prepares a conditional audit_logs INSERT statement that only writes a row when
 * the immediately preceding statement in the same D1 batch affected exactly 1 row.
 */
export function prepareConditionalAuditInsert(
  d1: D1Database,
  audit: AuditEntryRow,
): D1PreparedStatement {
  return d1
    .prepare(
      `INSERT INTO audit_logs (
        id, org_id, log_id, action, module, record_id, description,
        actor_user_id, user, request_id, previous_value, new_value, changed_fields_json, created_at
      )
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE changes() = 1`,
    )
    .bind(
      audit.id,
      audit.orgId,
      audit.logId,
      audit.action,
      audit.module,
      audit.recordId,
      audit.description,
      audit.actorUserId,
      audit.user,
      audit.requestId,
      audit.previousValue,
      audit.newValue,
      audit.changedFieldsJson,
      audit.createdAt,
    );
}

/**
 * Prepares a conditional audit_logs INSERT statement guarded by existence of a
 * newly created row (e.g. a fresh approval UUID inserted conditionally in the batch).
 */
export function prepareAuditInsertIfApprovalExists(
  d1: D1Database,
  audit: AuditEntryRow,
  approvalId: string,
): D1PreparedStatement {
  return d1
    .prepare(
      `INSERT INTO audit_logs (
        id, org_id, log_id, action, module, record_id, description,
        actor_user_id, user, request_id, previous_value, new_value, changed_fields_json, created_at
      )
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE EXISTS (SELECT 1 FROM approvals WHERE id = ? AND org_id = ?)`,
    )
    .bind(
      audit.id,
      audit.orgId,
      audit.logId,
      audit.action,
      audit.module,
      audit.recordId,
      audit.description,
      audit.actorUserId,
      audit.user,
      audit.requestId,
      audit.previousValue,
      audit.newValue,
      audit.changedFieldsJson,
      audit.createdAt,
      approvalId,
      audit.orgId,
    );
}
