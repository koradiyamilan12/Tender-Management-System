import "server-only";
import { getDb } from "@/db/client";
import { auditLogs } from "@/db/schema";
import type { AuthUser } from "@/server/auth/session";
import type { AuditFieldChange } from "@/types/domain";
import { buildAuditUpdateDiff } from "@/utils/audit-diff";

export function buildAuditEntry(params: {
  actor: AuthUser;
  action: string;
  module: string;
  recordId: string;
  description: string;
  requestId?: string;
  previousValue?: string;
  newValue?: string;
  changedFields?: AuditFieldChange[];
}) {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    orgId: params.actor.orgId,
    logId: `AUD-${Date.now().toString().slice(-8)}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
    action: params.action,
    module: params.module,
    recordId: params.recordId,
    description: params.description,
    actorUserId: params.actor.id,
    user: params.actor.name,
    requestId: params.requestId ?? null,
    previousValue: params.previousValue ?? null,
    newValue: params.newValue ?? null,
    changedFieldsJson: params.changedFields ? JSON.stringify(params.changedFields) : null,
    createdAt: now,
    updatedAt: now,
  };
}

export async function appendAuditLog(params: {
  actor: AuthUser;
  action: string;
  module: string;
  recordId: string;
  description: string;
  requestId?: string;
  previous?: Record<string, unknown>;
  next?: Record<string, unknown>;
}) {
  const db = await getDb();
  let previousValue: string | undefined;
  let newValue: string | undefined;
  let changedFields: AuditFieldChange[] | undefined;

  if (params.previous && params.next) {
    const diff = buildAuditUpdateDiff(params.previous, params.next);
    previousValue = diff.previousValue;
    newValue = diff.newValue;
    changedFields = diff.changedFields;
  } else if (params.previous) {
    previousValue = JSON.stringify(params.previous);
  } else if (params.next) {
    newValue = JSON.stringify(params.next);
  }

  await db.insert(auditLogs).values(
    buildAuditEntry({
      actor: params.actor,
      action: params.action,
      module: params.module,
      recordId: params.recordId,
      description: params.description,
      requestId: params.requestId,
      previousValue,
      newValue,
      changedFields,
    }),
  );
}
