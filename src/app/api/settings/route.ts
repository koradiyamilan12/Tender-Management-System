import { and, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { organizations, settings } from "@/db/schema";
import { requirePermission } from "@/server/auth/guards";
import { createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { appendAuditLog } from "@/server/services/audit";
import { settingsUpdateSchema } from "@/server/validation/schemas";
import { DEFAULT_ALLOWED_EXTENSIONS, DEFAULT_MAX_UPLOAD_BYTES } from "@/types/domain";

export const dynamic = "force-dynamic";

const SETTINGS_KEY = "org_app_settings";

export async function GET(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "settings:read");
    const db = await getDb();
    const [row, org] = await Promise.all([
      db.select().from(settings).where(and(eq(settings.orgId, session.user.orgId), eq(settings.key, SETTINGS_KEY))).get(),
      db.select().from(organizations).where(eq(organizations.id, session.user.orgId)).get(),
    ]);
    let stored: Record<string, unknown> = {};
    if (row?.valueJson) {
      try {
        stored = JSON.parse(row.valueJson) as Record<string, unknown>;
      } catch {
        stored = {};
      }
    }
    return jsonOk(
      {
        organizationName: org?.name ?? "Gujarat Public Works Authority",
        autoBackupEnabled: false,
        autoBackupIntervalMinutes: 60,
        autoSyncEnabled: false,
        maxUploadBytes: DEFAULT_MAX_UPLOAD_BYTES,
        allowedExtensions: DEFAULT_ALLOWED_EXTENSIONS,
        schemaVersion: 4,
        ...stored,
      },
      { requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "settings_get_error");
  }
}

export async function PATCH(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "settings:write");
    const body = settingsUpdateSchema.parse(await parseJsonBody(request));
    const db = await getDb();
    const now = new Date().toISOString();

    if (body.organizationName) {
      await db.update(organizations).set({ name: body.organizationName, updatedAt: now }).where(eq(organizations.id, session.user.orgId));
    }

    const existing = await db.select().from(settings).where(and(eq(settings.orgId, session.user.orgId), eq(settings.key, SETTINGS_KEY))).get();
    let current: Record<string, unknown> = {};
    if (existing?.valueJson) {
      try {
        current = JSON.parse(existing.valueJson) as Record<string, unknown>;
      } catch {
        current = {};
      }
    }
    const { organizationName: _orgName, ...rest } = body;
    void _orgName;
    const next = { ...current, ...rest };

    await db
      .insert(settings)
      .values({
        id: existing?.id ?? crypto.randomUUID(),
        orgId: session.user.orgId,
        key: SETTINGS_KEY,
        valueJson: JSON.stringify(next),
        updatedAt: now,
        updatedBy: session.user.id,
      })
      .onConflictDoUpdate({
        target: settings.id,
        set: { valueJson: JSON.stringify(next), updatedAt: now, updatedBy: session.user.id },
      });

    await appendAuditLog({ actor: session.user, action: "Settings updated", module: "Settings", recordId: session.user.orgId, description: "Organization settings updated.", requestId });
    return jsonOk({ settings: next }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "settings_update_error");
  }
}
