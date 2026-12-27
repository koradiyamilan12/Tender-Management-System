import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { supervisors, users } from "@/db/schema";
import { requirePermission } from "@/server/auth/guards";
import { hashPassword } from "@/server/auth/password";
import { revokeUserSessions } from "@/server/auth/session";
import {
  ApiError,
  createRequestId,
  jsonError,
  jsonOk,
  parseJsonBody,
} from "@/server/http";
import { appendAuditLog } from "@/server/services/audit";
import { updateUserSchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "users:manage");
    const { id } = await context.params;
    const body = updateUserSchema.parse(await parseJsonBody(request));
    const db = await getDb();

    const existing = await db
      .select()
      .from(users)
      .where(and(eq(users.id, id), eq(users.orgId, session.user.orgId)))
      .get();
    if (!existing) {
      throw new ApiError(404, "NOT_FOUND", "User account not found.");
    }

    // Prevent administrator from locking themselves out
    if (existing.id === session.user.id && body.isActive === false) {
      throw new ApiError(400, "SELF_DEACTIVATE", "You cannot deactivate your own account.");
    }
    if (existing.id === session.user.id && body.role && body.role !== "Administrator") {
      throw new ApiError(400, "SELF_DEMOTE", "You cannot remove your own Administrator role.");
    }

    if (body.supervisorId) {
      const supervisor = await db
        .select({ id: supervisors.id })
        .from(supervisors)
        .where(
          and(
            eq(supervisors.orgId, session.user.orgId),
            eq(supervisors.id, body.supervisorId),
            isNull(supervisors.deletedAt),
          ),
        )
        .get();
      if (!supervisor) {
        throw new ApiError(400, "INVALID_SUPERVISOR", "Linked supervisor does not exist in this organization.");
      }
    }

    const now = new Date().toISOString();
    const updates: Partial<typeof users.$inferInsert> = {
      updatedAt: now,
      updatedBy: session.user.id,
    };
    if (body.name !== undefined) updates.name = body.name;
    if (body.role !== undefined) updates.role = body.role;
    if (body.isActive !== undefined) updates.isActive = body.isActive;
    if (body.supervisorId !== undefined) updates.supervisorId = body.supervisorId || null;
    if (body.password) updates.passwordHash = await hashPassword(body.password);

    await db
      .update(users)
      .set(updates)
      .where(and(eq(users.id, id), eq(users.orgId, session.user.orgId)));

    // Revoke active sessions if deactivated, password changed, or role changed
    if (
      body.isActive === false ||
      body.password ||
      (body.role && body.role !== existing.role)
    ) {
      await revokeUserSessions(id);
    }

    await appendAuditLog({
      actor: session.user,
      action: "User updated",
      module: "Users & Roles",
      recordId: id,
      description: `Updated user account ${existing.email}${body.role ? ` (role: ${body.role})` : ""}${body.isActive === false ? " (deactivated)" : ""}.`,
      requestId,
    });

    return jsonOk({ id, updatedAt: now }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "users_update_error");
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "users:manage");
    const { id } = await context.params;
    if (id === session.user.id) {
      throw new ApiError(400, "SELF_DEACTIVATE", "You cannot deactivate your own account.");
    }
    const db = await getDb();
    const existing = await db
      .select()
      .from(users)
      .where(and(eq(users.id, id), eq(users.orgId, session.user.orgId)))
      .get();
    if (!existing) {
      throw new ApiError(404, "NOT_FOUND", "User account not found.");
    }

    await db
      .update(users)
      .set({ isActive: false, updatedAt: new Date().toISOString(), updatedBy: session.user.id })
      .where(and(eq(users.id, id), eq(users.orgId, session.user.orgId)));
    await revokeUserSessions(id);

    await appendAuditLog({
      actor: session.user,
      action: "User deactivated",
      module: "Users & Roles",
      recordId: id,
      description: `Deactivated account ${existing.email} and revoked active sessions.`,
      requestId,
    });

    return jsonOk({ id, deactivated: true }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "users_delete_error");
  }
}
