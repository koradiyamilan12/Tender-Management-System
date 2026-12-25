import { and, eq, isNull } from "drizzle-orm";
import { getDb, getRawD1 } from "@/db/client";
import {
  approvals,
  payments,
  sdAgreements,
  tenders,
  workCompletions,
  workOrders,
} from "@/db/schema";
import { requirePermission } from "@/server/auth/guards";
import {
  ApiError,
  createRequestId,
  jsonError,
  jsonOk,
  parseJsonBody,
} from "@/server/http";
import { mapApproval, mapTender } from "@/server/repositories/mappers";
import { buildAuditEntry } from "@/server/services/audit";
import { workflowDecisionSchema } from "@/server/validation/schemas";
import { workflowOrder, type RecordStatus, type WorkflowStage } from "@/types/domain";

export const dynamic = "force-dynamic";

function computeTransition(
  currentStage: WorkflowStage,
  outcome: "Approved" | "Rejected" | "Under Review",
): { status: RecordStatus; stage: WorkflowStage } {
  if (outcome !== "Approved") {
    return { status: outcome, stage: currentStage };
  }
  const index = workflowOrder.indexOf(currentStage);
  const next = workflowOrder[Math.min(index + 1, workflowOrder.length - 1)];
  return {
    status:
      next === "Closed"
        ? "Completed"
        : next === "Work Execution"
          ? "In Progress"
          : "Pending",
    stage: next,
  };
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "approvals:decide");
    const { id } = await context.params;
    const body = workflowDecisionSchema.parse(await parseJsonBody(request));
    const db = await getDb();

    const tender = await db
      .select()
      .from(tenders)
      .where(
        and(
          eq(tenders.id, id),
          eq(tenders.orgId, session.user.orgId),
          isNull(tenders.deletedAt),
        ),
      )
      .get();

    if (!tender) {
      throw new ApiError(404, "NOT_FOUND", "Tender not found.");
    }

    // Prevent stale/duplicate concurrent workflow transitions
    if (body.expectedRevision !== undefined && body.expectedRevision !== tender.revision) {
      throw new ApiError(
        409,
        "WORKFLOW_CONFLICT",
        "This tender's workflow was already updated. Refresh before taking another action.",
      );
    }

    const currentStage = tender.workflowStage as WorkflowStage;

    if (currentStage === "Closed" && body.outcome === "Approved") {
      throw new ApiError(400, "ALREADY_CLOSED", "This tender is already closed.");
    }

    // Preserve exact existing 4 workflow gate checks server-side
    if (body.outcome === "Approved") {
      if (currentStage === "Fee / EMD Verification") {
        const verifiedPayment = await db
          .select({ id: payments.id })
          .from(payments)
          .where(
            and(
              eq(payments.orgId, session.user.orgId),
              eq(payments.tenderId, id),
              eq(payments.paymentStatus, "Verified"),
              isNull(payments.deletedAt),
            ),
          )
          .get();
        if (!verifiedPayment) {
          throw new ApiError(
            409,
            "WORKFLOW_GATE_BLOCKED",
            "A Fee / EMD payment must be explicitly verified before this stage can be approved.",
          );
        }
      } else if (currentStage === "SD Agreement") {
        const approvedAgreement = await db
          .select({ id: sdAgreements.id })
          .from(sdAgreements)
          .where(
            and(
              eq(sdAgreements.orgId, session.user.orgId),
              eq(sdAgreements.tenderId, id),
              eq(sdAgreements.approvalStatus, "Approved"),
              isNull(sdAgreements.deletedAt),
            ),
          )
          .get();
        if (!approvedAgreement) {
          throw new ApiError(
            409,
            "WORKFLOW_GATE_BLOCKED",
            "An approved SD Agreement is required before advancing.",
          );
        }
      } else if (currentStage === "Work Order") {
        const order = await db
          .select({ id: workOrders.id })
          .from(workOrders)
          .where(
            and(
              eq(workOrders.orgId, session.user.orgId),
              eq(workOrders.tenderId, id),
              isNull(workOrders.deletedAt),
            ),
          )
          .get();
        if (!order) {
          throw new ApiError(
            409,
            "WORKFLOW_GATE_BLOCKED",
            "Create a work order before advancing this stage.",
          );
        }
      } else if (currentStage === "Work Completion") {
        const approvedCompletion = await db
          .select({ id: workCompletions.id })
          .from(workCompletions)
          .where(
            and(
              eq(workCompletions.orgId, session.user.orgId),
              eq(workCompletions.tenderId, id),
              eq(workCompletions.inspectionStatus, "Approved"),
              isNull(workCompletions.deletedAt),
            ),
          )
          .get();
        if (!approvedCompletion) {
          throw new ApiError(
            409,
            "WORKFLOW_GATE_BLOCKED",
            "An approved work completion inspection is required before closing.",
          );
        }
      }
    }

    const next = computeTransition(currentStage, body.outcome);
    const now = new Date().toISOString();
    const approvalId = crypto.randomUUID();

    const auditEntry = buildAuditEntry({
      actor: session.user,
      action:
        body.outcome === "Approved"
          ? "Workflow stage approved"
          : body.outcome === "Rejected"
            ? "Workflow stage rejected"
            : "Workflow changes requested",
      module: "Approvals",
      recordId: id,
      description: `${tender.tenderId} moved from ${tender.status} (${currentStage}) to ${next.status} (${next.stage}).`,
      requestId,
      previousValue: JSON.stringify({ status: tender.status, workflowStage: currentStage }),
      newValue: JSON.stringify({ status: next.status, workflowStage: next.stage }),
    });

    // Atomic D1 batch so tender update, append-only approval, and audit log commit together
    const d1 = await getRawD1();
    const results = await d1.batch([
      d1
        .prepare(
          `UPDATE tenders SET status = ?, workflow_stage = ?, revision = revision + 1, updated_at = ?, updated_by = ?
           WHERE id = ? AND org_id = ? AND revision = ? AND deleted_at IS NULL`,
        )
        .bind(
          next.status,
          next.stage,
          now,
          session.user.id,
          id,
          session.user.orgId,
          tender.revision,
        ),
      d1
        .prepare(
          `INSERT INTO approvals (id, org_id, tender_id, stage, previous_status, new_status, changed_by_user_id, changed_by, remarks, supporting_document, rejection_reason, revision, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        )
        .bind(
          approvalId,
          session.user.orgId,
          id,
          currentStage,
          tender.status,
          next.status,
          session.user.id,
          session.user.name,
          body.remarks,
          body.supportingDocument ?? null,
          body.outcome === "Rejected" ? body.remarks : null,
          now,
          now,
        ),
      d1
        .prepare(
          `INSERT INTO audit_logs (id, org_id, log_id, action, module, record_id, description, actor_user_id, user, request_id, previous_value, new_value, changed_fields_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          auditEntry.id,
          auditEntry.orgId,
          auditEntry.logId,
          auditEntry.action,
          auditEntry.module,
          auditEntry.recordId,
          auditEntry.description,
          auditEntry.actorUserId,
          auditEntry.user,
          auditEntry.requestId,
          auditEntry.previousValue,
          auditEntry.newValue,
          auditEntry.changedFieldsJson,
          auditEntry.createdAt,
          auditEntry.updatedAt,
        ),
    ]);

    const updateChanges = (results[0]?.meta as { changes?: number } | undefined)?.changes ?? 0;
    if (updateChanges === 0) {
      throw new ApiError(
        409,
        "WORKFLOW_CONFLICT",
        "Concurrent workflow update detected. Please refresh and try again.",
      );
    }

    const [updatedTender, createdApproval] = await Promise.all([
      db.select().from(tenders).where(eq(tenders.id, id)).get(),
      db.select().from(approvals).where(eq(approvals.id, approvalId)).get(),
    ]);

    return jsonOk(
      {
        tender: mapTender(updatedTender!),
        approval: mapApproval(createdApproval!),
      },
      { requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "tender_workflow_error");
  }
}
