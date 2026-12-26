import { z } from "zod";
import { getRawD1 } from "@/db/client";
import { requirePermission } from "@/server/auth/guards";
import { createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { prepareConditionalAuditInsert } from "@/server/repositories/audit-sql";
import { getD1Changes } from "@/server/repositories/pagination";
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
    const uniqueIds = [...new Set(ids)];
    const d1 = await getRawD1();
    const now = new Date().toISOString();

    // Guard each audit insert with WHERE changes() = 1 so non-matching/other-org/already-deleted IDs write NO audit row.
    const stmts = uniqueIds.flatMap((id) => {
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
            `UPDATE tenders
             SET deleted_at = ?, updated_at = ?, updated_by = ?, revision = revision + 1
             WHERE id = ? AND org_id = ? AND deleted_at IS NULL`,
          )
          .bind(now, now, session.user.id, id, session.user.orgId),
        prepareConditionalAuditInsert(d1, audit),
      ];
    });

    const results = await d1.batch(stmts);
    let deletedCount = 0;
    for (let i = 0; i < results.length; i += 2) {
      deletedCount += getD1Changes(results[i]);
    }

    return jsonOk({ deletedCount }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "tenders_bulk_delete_error");
  }
}
