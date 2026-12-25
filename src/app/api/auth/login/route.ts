import { and, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { users } from "@/db/schema";
import {
  clearAuthCookies,
  createSession,
  destroySessionFromRequest,
  getSessionFromRequest,
  setAuthCookies,
} from "@/server/auth/session";
import {
  assertLoginAllowed,
  clearLoginFailures,
  recordLoginFailure,
} from "@/server/auth/throttle";
import { assertSameOrigin } from "@/server/auth/csrf";
import { verifyPassword } from "@/server/auth/password";
import { isProductionRuntime } from "@/server/cloudflare/env";
import {
  ApiError,
  createRequestId,
  getClientIp,
  jsonError,
  jsonOk,
  logStructured,
  parseJsonBody,
} from "@/server/http";
import { appendAuditLog } from "@/server/services/audit";
import { loginSchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const requestId = createRequestId(request);
  try {
    assertSameOrigin(request);
    const body = await parseJsonBody<unknown>(request);
    const parsed = loginSchema.parse(body);
    const email = parsed.email.toLowerCase();
    const ip = getClientIp(request);

    await assertLoginAllowed(email, ip);

    const db = await getDb();
    const user = await db
      .select()
      .from(users)
      .where(and(eq(users.email, email)))
      .get();

    if (!user || !user.isActive) {
      await recordLoginFailure(email, ip);
      throw new ApiError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
    }

    // Disallow demo accounts strictly in production runtime (APP_ENV="production").
    if (user.isDemo && (await isProductionRuntime())) {
      await recordLoginFailure(email, ip);
      throw new ApiError(
        403,
        "DEMO_DISABLED",
        "Demo accounts are disabled in production environments.",
      );
    }

    const valid = await verifyPassword(parsed.password, user.passwordHash);
    if (!valid) {
      await recordLoginFailure(email, ip);
      logStructured("warn", "login_failed", { requestId, emailHash: email.slice(0, 3) + "***" });
      throw new ApiError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
    }

    await clearLoginFailures(email);
    const session = await createSession({
      userId: user.id,
      orgId: user.orgId,
      remember: Boolean(parsed.remember),
      userAgent: request.headers.get("user-agent"),
      ip,
    });

    await appendAuditLog({
      actor: {
        id: user.id,
        orgId: user.orgId,
        name: user.name,
        email: user.email,
        role: user.role,
        supervisorId: user.supervisorId ?? null,
        isDemo: Boolean(user.isDemo),
      },
      action: "User signed in",
      module: "Authentication",
      recordId: user.id,
      description: `${user.name} (${user.role}) signed in.`,
      requestId,
    });

    const response = jsonOk(
      {
        user: {
          id: user.id,
          orgId: user.orgId,
          name: user.name,
          email: user.email,
          role: user.role,
          supervisorId: user.supervisorId ?? null,
          isDemo: Boolean(user.isDemo),
        },
        csrfToken: session.csrfToken,
        expiresAt: session.expiresAt,
      },
      { requestId },
    );
    await setAuthCookies(response, session.rawToken, session.csrfToken, Boolean(parsed.remember));
    return response;
  } catch (error) {
    return jsonError(error, requestId, "auth_login_error");
  }
}

export async function DELETE(request: Request) {
  const requestId = createRequestId(request);
  try {
    const existing = await getSessionFromRequest(request);
    if (existing) {
      await destroySessionFromRequest(request);
      await appendAuditLog({
        actor: existing.user,
        action: "User signed out",
        module: "Authentication",
        recordId: existing.user.id,
        description: `${existing.user.name} signed out.`,
        requestId,
      }).catch(() => {});
    }
    const response = jsonOk({ signedOut: true }, { requestId });
    clearAuthCookies(response);
    return response;
  } catch (error) {
    return jsonError(error, requestId, "auth_logout_error");
  }
}
