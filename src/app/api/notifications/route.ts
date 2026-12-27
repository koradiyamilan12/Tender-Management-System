import { and, desc, eq, getTableColumns, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { notificationUserState, notifications } from "@/db/schema";
import { requirePermission } from "@/server/auth/guards";
import { hasPermission } from "@/server/auth/permissions";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { mapNotification } from "@/server/repositories/mappers";
import { loadCalendarAppData } from "@/server/services/calendar-data";
import { buildCalendarNotifications } from "@/utils/calendar";

export const dynamic = "force-dynamic";

/**
 * Notifications with user_id NULL are broadcast to the whole org; rows with a
 * user_id are targeted at that user only. Read state is per-user via
 * notification_user_state, falling back to the legacy notifications.read flag
 * when the user has no state row.
 */
function visibleToUser(userId: string) {
  return or(isNull(notifications.userId), eq(notifications.userId, userId));
}

function stateJoin(userId: string) {
  return and(
    eq(notificationUserState.orgId, notifications.orgId),
    eq(notificationUserState.notificationId, notifications.id),
    eq(notificationUserState.userId, userId),
  );
}

function unreadWhere(orgId: string, userId: string) {
  return and(
    eq(notifications.orgId, orgId),
    visibleToUser(userId),
    sql`coalesce(${notificationUserState.read}, ${notifications.read}) = 0`,
  );
}

export async function GET(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "notifications:read");
    const url = new URL(request.url);
    const countOnly = url.searchParams.get("countOnly") === "1";
    const orgId = session.user.orgId;
    const userId = session.user.id;
    const db = await getDb();

    if (countOnly) {
      const unreadRow = await db
        .select({ count: sql<number>`count(*)` })
        .from(notifications)
        .leftJoin(notificationUserState, stateJoin(userId))
        .where(unreadWhere(orgId, userId))
        .get();
      return jsonOk(
        { unreadCount: Number(unreadRow?.count ?? 0) },
        { requestId },
      );
    }

    const [rows, unreadRows] = await db.batch([
      db
        .select({
          row: getTableColumns(notifications),
          stateRead: notificationUserState.read,
        })
        .from(notifications)
        .leftJoin(notificationUserState, stateJoin(userId))
        .where(and(eq(notifications.orgId, orgId), visibleToUser(userId)))
        .orderBy(desc(notifications.createdAt), desc(notifications.id))
        .limit(200),
      db
        .select({ count: sql<number>`count(*)` })
        .from(notifications)
        .leftJoin(notificationUserState, stateJoin(userId))
        .where(unreadWhere(orgId, userId)),
    ]);
    return jsonOk(
      {
        items: rows.map((r) => ({
          ...mapNotification(r.row),
          read: r.stateRead ?? r.row.read,
        })),
        unreadCount: Number(unreadRows[0]?.count ?? 0),
      },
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
    const session = await requirePermission(request, "notifications:read");
    const body = actionSchema.parse(await parseJsonBody(request));
    const db = await getDb();
    const orgId = session.user.orgId;
    const userId = session.user.id;
    const now = new Date().toISOString();

    if (body.action === "regenerate" && !hasPermission(session.user.role, "notifications:write")) {
      throw new ApiError(403, "FORBIDDEN", "You do not have permission to regenerate notifications.");
    }

    if (body.action === "mark") {
      const target = await db
        .select({ id: notifications.id })
        .from(notifications)
        .where(
          and(
            eq(notifications.id, body.id),
            eq(notifications.orgId, orgId),
            visibleToUser(userId),
          ),
        )
        .get();
      if (!target) {
        throw new ApiError(404, "NOT_FOUND", "Notification not found.");
      }
      await db
        .insert(notificationUserState)
        .values({
          orgId,
          notificationId: target.id,
          userId,
          read: body.read,
          readAt: body.read ? now : null,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [
            notificationUserState.orgId,
            notificationUserState.notificationId,
            notificationUserState.userId,
          ],
          set: {
            read: body.read,
            readAt: body.read ? now : null,
            updatedAt: now,
          },
        });
    } else if (body.action === "markAllRead") {
      await db.run(sql`
        INSERT INTO notification_user_state (org_id, notification_id, user_id, read, read_at, created_at, updated_at)
        SELECT n.org_id, n.id, ${userId}, 1, ${now}, ${now}, ${now}
        FROM notifications n
        WHERE n.org_id = ${orgId}
          AND (n.user_id IS NULL OR n.user_id = ${userId})
          AND coalesce((
            SELECT s.read FROM notification_user_state s
            WHERE s.org_id = n.org_id AND s.notification_id = n.id AND s.user_id = ${userId}
          ), n.read) = 0
        ON CONFLICT(org_id, notification_id, user_id)
        DO UPDATE SET read = 1, read_at = excluded.read_at, updated_at = excluded.updated_at
      `);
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
      .leftJoin(notificationUserState, stateJoin(userId))
      .where(unreadWhere(orgId, userId))
      .get();
    return jsonOk({ unreadCount: Number(unreadRow?.count ?? 0) }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "notifications_action_error");
  }
}
