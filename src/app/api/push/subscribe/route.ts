import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { pushSubscriptions } from "@/db/schema";
import { requirePermission } from "@/server/auth/guards";
import { getRuntimeVar } from "@/server/cloudflare/env";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";

export const dynamic = "force-dynamic";

const subscriptionSchema = z.object({
  endpoint: z.string().url().startsWith("https://"),
  expirationTime: z.number().nullable().optional(),
  keys: z.object({
    p256dh: z.string().min(10),
    auth: z.string().min(6),
  }),
  categories: z.record(z.string(), z.boolean()).optional(),
});

export async function POST(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "notifications:write");
    const [publicKey, privateKey] = await Promise.all([
      getRuntimeVar("NEXT_PUBLIC_VAPID_PUBLIC_KEY"),
      getRuntimeVar("VAPID_PRIVATE_KEY"),
    ]);

    if (!publicKey || !privateKey) {
      throw new ApiError(
        503,
        "PUSH_NOT_CONFIGURED",
        "Remote Web Push is not configured on this server. Add VAPID keys to enable background push delivery.",
      );
    }

    const parsed = subscriptionSchema.parse(await parseJsonBody(request));
    const db = await getDb();
    const now = new Date().toISOString();

    await db
      .insert(pushSubscriptions)
      .values({
        id: crypto.randomUUID(),
        orgId: session.user.orgId,
        userId: session.user.id,
        endpoint: parsed.endpoint,
        expirationTime: parsed.expirationTime ?? null,
        p256dh: parsed.keys.p256dh,
        auth: parsed.keys.auth,
        categoriesJson: parsed.categories ? JSON.stringify(parsed.categories) : null,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: pushSubscriptions.endpoint,
        set: {
          orgId: session.user.orgId,
          userId: session.user.id,
          expirationTime: parsed.expirationTime ?? null,
          p256dh: parsed.keys.p256dh,
          auth: parsed.keys.auth,
          categoriesJson: parsed.categories ? JSON.stringify(parsed.categories) : null,
          updatedAt: now,
        },
      });

    return jsonOk({ subscribed: true }, { status: 201, requestId });
  } catch (error) {
    return jsonError(error, requestId, "push_subscribe_error");
  }
}

export async function DELETE(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "notifications:write");
    const body = await parseJsonBody<{ endpoint?: string }>(request);
    if (body.endpoint) {
      const db = await getDb();
      await db
        .delete(pushSubscriptions)
        .where(
          and(
            eq(pushSubscriptions.endpoint, body.endpoint),
            eq(pushSubscriptions.orgId, session.user.orgId),
            eq(pushSubscriptions.userId, session.user.id),
          ),
        );
    }
    return jsonOk({ unsubscribed: true }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "push_unsubscribe_error");
  }
}
