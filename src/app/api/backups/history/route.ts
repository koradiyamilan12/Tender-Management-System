import { z } from "zod";
import { getDb } from "@/db/client";
import { backupHistory } from "@/db/schema";
import { APP_VERSION, CURRENT_SCHEMA_VERSION } from "@/lib/app-info";
import { requirePermission } from "@/server/auth/guards";
import { createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";

export const dynamic = "force-dynamic";

const historySchema = z.object({
  backupId: z.string().min(1).max(80),
  kind: z.string().min(1).max(40),
  fileName: z.string().min(1).max(200),
  sizeBytes: z.number().int().min(0).default(0),
  sha256: z.string().max(128).default(""),
  recordCount: z.number().int().min(0).default(0),
  attachmentCount: z.number().int().min(0).default(0),
  schemaVersion: z.number().int().default(CURRENT_SCHEMA_VERSION),
  notes: z.string().max(500).optional(),
  status: z.enum(["completed", "failed", "in_progress"]).default("completed"),
});

export async function POST(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "backups:manage");
    const body = historySchema.parse(await parseJsonBody(request));
    const db = await getDb();
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    await db
      .insert(backupHistory)
      .values({
        id,
        orgId: session.user.orgId,
        backupId: body.backupId,
        kind: body.kind,
        fileName: body.fileName,
        objectKey: null,
        sizeBytes: body.sizeBytes,
        sha256: body.sha256,
        recordCount: body.recordCount,
        attachmentCount: body.attachmentCount,
        schemaVersion: body.schemaVersion,
        appVersion: APP_VERSION,
        status: body.status,
        notes: body.notes ?? null,
        createdBy: session.user.id,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing();
    return jsonOk({ id }, { status: 201, requestId });
  } catch (error) {
    return jsonError(error, requestId, "backups_history_create_error");
  }
}
