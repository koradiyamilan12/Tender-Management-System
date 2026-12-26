import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { notifications } from "@/db/schema";
import { requirePermission } from "@/server/auth/guards";
import { createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { mapNotification } from "@/server/repositories/mappers";
import { loadCalendarAppData } from "@/server/services/calendar-data";
import { buildCalendarNotifications } from "@/utils/calendar";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "notifications:read");
    const url = new URL(request.url);
    const countOnly = url.searchParams.get("countOnly") === "1";
    const db = await getDb();

    if (countOnly) {
      const unreadRow = await db
        .select({ count: sql<number>`count(*)` })
        .from(notifications)
        .where(and(eq(notifications.orgId, session.user.orgId), eq(notifications.read, false)))
        .get();
      return jsonOk(
        { unreadCount: Number(unreadRow?.count ?? 0) },
        { requestId },
      );
    }

    const [rows, unreadRows] = await db.batch([
      db
        .select()
        .from(notifications)
        .where(eq(notifications.orgId, session.user.orgId))
        .orderBy(desc(notifications.createdAt), desc(notifications.id))
        .limit(200),
      db
        .select({ count: sql<number>`count(*)` })
        .from(notifications)
        .where(and(eq(notifications.orgId, session.user.orgId), eq(notifications.read, false))),
    ]);
    return jsonOk(
      { items: rows.map(mapNotification), unreadCount: Number(unreadRows[0]?.count ?? 0) },
      { requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "notifications_list_error");
  }
}

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("mark"), id: z.string().min(1), read: z.boolean() }),
  z.object({ action: z.literal("markAllRead") }),
  z.object({ action: z.literal("regenerate") }),
]);

export async function POST(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "notifications:write");
    const body = actionSchema.parse(await parseJsonBody(request));
    const db = await getDb();
    const orgId = session.user.orgId;
    const now = new Date().toISOString();

    if (body.action === "mark") {
      await db
        .update(notifications)
        .set({ read: body.read, updatedAt: now })
        .where(and(eq(notifications.id, body.id), eq(notifications.orgId, orgId)));
    } else if (body.action === "markAllRead") {
      await db.update(notifications).set({ read: true, updatedAt: now }).where(eq(notifications.orgId, orgId));
    } else if (body.action === "regenerate") {
      const data = await loadCalendarAppData(db, orgId);
      const generated = buildCalendarNotifications(data);
      // Batch upserts in chunks of 50 to avoid sequential N+1 D1 writes.
      const statements = generated.map((n) =>
        db
          .insert(notifications)
          .values({
            id: n.id,
            orgId,
            notificationId: n.notificationId,
            userId: null,
            title: n.title,
            message: n.message,
            kind: n.kind,
            read: false,
            tenderId: n.tenderId ?? null,
            dueDate: n.dueDate ?? null,
            createdAt: now,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: [notifications.orgId, notifications.notificationId],
            set: { title: n.title, message: n.message, dueDate: n.dueDate ?? null, updatedAt: now },
          }),
      );
      for (let i = 0; i < statements.length; i += 50) {
        const chunk = statements.slice(i, i + 50);
        if (chunk.length > 0) {
          await db.batch(chunk as [typeof chunk[0], ...typeof chunk]);
        }
      }
    }

    const unreadRow = await db
      .select({ count: sql<number>`count(*)` })
      .from(notifications)
      .where(and(eq(notifications.orgId, orgId), eq(notifications.read, false)))
      .get();
    return jsonOk({ unreadCount: Number(unreadRow?.count ?? 0) }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "notifications_action_error");
  }
}
