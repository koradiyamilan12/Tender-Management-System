import { z } from "zod";
import { getRawD1 } from "@/db/client";
import { requirePermission } from "@/server/auth/guards";
import { createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { buildAuditEntry } from "@/server/services/audit";

export const dynamic = "force-dynamic";

const bulkDeleteSchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(100),
});

export async function POST(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "tenders:delete");
    const { ids } = bulkDeleteSchema.parse(await parseJsonBody(request));
    const d1 = await getRawD1();
    const now = new Date().toISOString();

    const stmts = ids.flatMap((id) => {
      const audit = buildAuditEntry({
        actor: session.user,
        action: "Record deleted",
        module: "Tender Management",
        recordId: id,
        description: `Tender ${id} was bulk-deleted.`,
        requestId,
      });
      return [
        d1
          .prepare(
            `UPDATE tenders SET deleted_at = ?, updated_at = ?, updated_by = ?, revision = revision + 1
             WHERE id = ? AND org_id = ? AND deleted_at IS NULL`,
          )
          .bind(now, now, session.user.id, id, session.user.orgId),
        d1
          .prepare(
            `INSERT INTO audit_logs (id, org_id, log_id, action, module, record_id, description, actor_user_id, user, request_id, previous_value, new_value, changed_fields_json, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
            audit.updatedAt,
          ),
      ];
    });

    const results = await d1.batch(stmts);
    let deletedCount = 0;
    for (let i = 0; i < results.length; i += 2) {
      deletedCount += (results[i]?.meta as { changes?: number } | undefined)?.changes ?? 0;
    }

    return jsonOk({ deletedCount }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "tenders_bulk_delete_error");
  }
}
