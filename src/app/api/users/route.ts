import { and, desc, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { auditLogs, supervisors, users } from "@/db/schema";
import { requirePermission } from "@/server/auth/guards";
import { hashPassword } from "@/server/auth/password";
import {
  ApiError,
  createRequestId,
  jsonError,
  jsonOk,
  parseJsonBody,
} from "@/server/http";
import { buildAuditEntry } from "@/server/services/audit";
import { createUserSchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "users:manage");
    const db = await getDb();
    const rows = await db
      .select({
        id: users.id,
        orgId: users.orgId,
        name: users.name,
        email: users.email,
        role: users.role,
        isActive: users.isActive,
        supervisorId: users.supervisorId,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
        updatedAt: users.updatedAt,
      })
      .from(users)
      .where(eq(users.orgId, session.user.orgId))
      .orderBy(desc(users.createdAt))
      .all();

    return jsonOk({ items: rows }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "users_list_error");
  }
}

export async function POST(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "users:manage");
    const body = createUserSchema.parse(await parseJsonBody(request));
    const db = await getDb();
    const email = body.email.toLowerCase();

    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.orgId, session.user.orgId), eq(users.email, email)))
      .get();
    if (existing) {
      throw new ApiError(409, "DUPLICATE_EMAIL", "A user with this email already exists.");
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
    const id = crypto.randomUUID();
    const passwordHash = await hashPassword(body.password);
    const auditEntry = buildAuditEntry({
      actor: session.user,
      action: "User created",
      module: "Users & Roles",
      recordId: id,
      description: `Created ${body.role} account for ${body.name} (${email}).`,
      requestId,
    });

    await db.batch([
      db.insert(users).values({
        id,
        orgId: session.user.orgId,
        name: body.name,
        email,
        passwordHash,
        role: body.role,
        isActive: body.isActive ?? true,
        supervisorId: body.supervisorId || null,
        createdAt: now,
        updatedAt: now,
        createdBy: session.user.id,
        updatedBy: session.user.id,
      }),
      db.insert(auditLogs).values(auditEntry),
    ]);

    return jsonOk(
      {
        user: {
          id,
          orgId: session.user.orgId,
          name: body.name,
          email,
          role: body.role,
          isActive: body.isActive ?? true,
          supervisorId: body.supervisorId || null,
          createdAt: now,
          updatedAt: now,
        },
      },
      { status: 201, requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "users_create_error");
  }
}
