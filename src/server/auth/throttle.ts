import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { loginAttempts } from "@/db/schema";
import { ApiError } from "@/server/http";
import { sha256Hex } from "./password";

const WINDOW_MS = 15 * 60 * 1000;
const LOCKOUT_MS = 15 * 60 * 1000;
const MAX_EMAIL_FAILURES = 5;
const MAX_IP_FAILURES = 20;

async function checkKey(key: string): Promise<void> {
  const db = await getDb();
  const row = await db.select().from(loginAttempts).where(eq(loginAttempts.key, key)).get();
  if (!row) return;
  const now = Date.now();
  if (row.lockedUntil && Date.parse(row.lockedUntil) > now) {
    const minutesLeft = Math.max(1, Math.ceil((Date.parse(row.lockedUntil) - now) / 60_000));
    throw new ApiError(
      429,
      "LOGIN_THROTTLED",
      `Too many failed sign-in attempts. Please wait ${minutesLeft} minute(s) before trying again.`,
    );
  }
}

async function recordFailureForKey(key: string, maxFailures: number): Promise<void> {
  const db = await getDb();
  const now = new Date();
  const nowIso = now.toISOString();
  const existing = await db.select().from(loginAttempts).where(eq(loginAttempts.key, key)).get();

  if (!existing || now.getTime() - Date.parse(existing.windowStart) > WINDOW_MS) {
    await db
      .insert(loginAttempts)
      .values({
        id: crypto.randomUUID(),
        key,
        count: 1,
        windowStart: nowIso,
        lockedUntil: null,
        updatedAt: nowIso,
      })
      .onConflictDoUpdate({
        target: loginAttempts.key,
        set: { count: 1, windowStart: nowIso, lockedUntil: null, updatedAt: nowIso },
      });
    return;
  }

  const nextCount = existing.count + 1;
  const lockedUntil =
    nextCount >= maxFailures ? new Date(now.getTime() + LOCKOUT_MS).toISOString() : null;
  await db
    .update(loginAttempts)
    .set({ count: nextCount, lockedUntil, updatedAt: nowIso })
    .where(eq(loginAttempts.key, key));
}

export async function assertLoginAllowed(email: string, ip: string): Promise<void> {
  const emailKey = `email:${await sha256Hex(email.trim().toLowerCase())}`;
  const ipKey = `ip:${await sha256Hex(ip)}`;
  await Promise.all([checkKey(emailKey), checkKey(ipKey)]);
}

export async function recordLoginFailure(email: string, ip: string): Promise<void> {
  const emailKey = `email:${await sha256Hex(email.trim().toLowerCase())}`;
  const ipKey = `ip:${await sha256Hex(ip)}`;
  await Promise.all([
    recordFailureForKey(emailKey, MAX_EMAIL_FAILURES),
    recordFailureForKey(ipKey, MAX_IP_FAILURES),
  ]);
}

export async function clearLoginFailures(email: string): Promise<void> {
  const db = await getDb();
  const emailKey = `email:${await sha256Hex(email.trim().toLowerCase())}`;
  await db.delete(loginAttempts).where(eq(loginAttempts.key, emailKey));
}
