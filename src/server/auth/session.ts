import "server-only";
import { cache } from "react";
import { and, eq, gt, lt } from "drizzle-orm";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { sessions, users } from "@/db/schema";
import { isProductionRuntime } from "@/server/cloudflare/env";
import type { Role } from "@/types/domain";
import { CSRF_COOKIE_NAME } from "./csrf";
import { generateOpaqueToken, sha256Hex } from "./password";

export const SESSION_COOKIE_NAME = "tf_session";
const SHORT_TTL_MS = 24 * 60 * 60 * 1000; // 24h
const LONG_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30d

export interface AuthUser {
  id: string;
  orgId: string;
  name: string;
  email: string;
  role: Role;
  supervisorId: string | null;
}

export interface AuthenticatedSession {
  sessionId: string;
  csrfToken: string;
  expiresAt: string;
  user: AuthUser;
}

export async function createSession(params: {
  userId: string;
  orgId: string;
  remember: boolean;
  userAgent?: string | null;
  ip?: string | null;
}): Promise<{ rawToken: string; csrfToken: string; expiresAt: string; sessionId: string }> {
  const db = await getDb();
  const rawToken = generateOpaqueToken(32);
  const csrfToken = generateOpaqueToken(24);
  const tokenHash = await sha256Hex(rawToken);
  const ipHash = params.ip ? await sha256Hex(params.ip) : null;
  const now = new Date();
  const ttl = params.remember ? LONG_TTL_MS : SHORT_TTL_MS;
  const expiresAt = new Date(now.getTime() + ttl).toISOString();
  const sessionId = crypto.randomUUID();

  // Combine expired session cleanup, new session insert, and last_login_at update into 1 D1 batch round-trip.
  await db.batch([
    db.delete(sessions).where(lt(sessions.expiresAt, now.toISOString())),
    db.insert(sessions).values({
      id: sessionId,
      userId: params.userId,
      orgId: params.orgId,
      tokenHash,
      csrfToken,
      expiresAt,
      remember: params.remember,
      userAgent: params.userAgent?.slice(0, 250) ?? null,
      ipHash,
      createdAt: now.toISOString(),
      lastSeenAt: now.toISOString(),
    }),
    db
      .update(users)
      .set({ lastLoginAt: now.toISOString() })
      .where(and(eq(users.id, params.userId), eq(users.orgId, params.orgId))),
  ]);

  return { rawToken, csrfToken, expiresAt, sessionId };
}

export async function setAuthCookies(
  response: NextResponse,
  rawToken: string,
  csrfToken: string,
  remember: boolean,
): Promise<void> {
  const secure = await isProductionRuntime();
  const maxAge = Math.floor((remember ? LONG_TTL_MS : SHORT_TTL_MS) / 1000);

  response.cookies.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge,
  });

  response.cookies.set(CSRF_COOKIE_NAME, csrfToken, {
    httpOnly: false,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge,
  });
}

export function clearAuthCookies(response: NextResponse): void {
  response.cookies.delete(SESSION_COOKIE_NAME);
  response.cookies.delete(CSRF_COOKIE_NAME);
}

function parseCookieHeader(header: string | null, name: string): string | null {
  if (!header) return null;
  const parts = header.split(";");
  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

export const getSessionFromToken = cache(async function getSessionFromToken(
  rawToken: string | null,
): Promise<AuthenticatedSession | null> {
  if (!rawToken || rawToken.length < 16) return null;
  const db = await getDb();
  const tokenHash = await sha256Hex(rawToken);
  const nowIso = new Date().toISOString();

  const row = await db
    .select({
      sessionId: sessions.id,
      csrfToken: sessions.csrfToken,
      expiresAt: sessions.expiresAt,
      userId: users.id,
      orgId: users.orgId,
      name: users.name,
      email: users.email,
      role: users.role,
      supervisorId: users.supervisorId,
      isActive: users.isActive,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, nowIso)))
    .get();

  if (!row || !row.isActive) return null;

  return {
    sessionId: row.sessionId,
    csrfToken: row.csrfToken,
    expiresAt: row.expiresAt,
    user: {
      id: row.userId,
      orgId: row.orgId,
      name: row.name,
      email: row.email,
      role: row.role as Role,
      supervisorId: row.supervisorId ?? null,
    },
  };
});

export async function getSessionFromRequest(request: Request): Promise<AuthenticatedSession | null> {
  const token = parseCookieHeader(request.headers.get("cookie"), SESSION_COOKIE_NAME);
  return getSessionFromToken(token);
}

export async function getServerSession(): Promise<AuthenticatedSession | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value ?? null;
  return getSessionFromToken(token);
}

export async function destroySessionByToken(rawToken: string | null): Promise<void> {
  if (!rawToken) return;
  const db = await getDb();
  const tokenHash = await sha256Hex(rawToken);
  await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
}

export async function destroySessionFromRequest(request: Request): Promise<void> {
  const token = parseCookieHeader(request.headers.get("cookie"), SESSION_COOKIE_NAME);
  await destroySessionByToken(token);
}

export async function revokeUserSessions(userId: string): Promise<void> {
  const db = await getDb();
  await db.delete(sessions).where(eq(sessions.userId, userId));
}
