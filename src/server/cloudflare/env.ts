import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { D1Database, R2Bucket } from "@cloudflare/workers-types";

export interface CloudflareEnvBindings {
  DB: D1Database;
  DOCUMENTS: R2Bucket;
  APP_ENV?: string;
  DEMO_MODE?: string;
  SESSION_SECRET?: string;
  MAX_UPLOAD_BYTES?: string;
  NEXT_PUBLIC_APP_URL?: string;
  NEXT_PUBLIC_VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
}

export async function getEnv(): Promise<CloudflareEnvBindings> {
  const ctx = await getCloudflareContext({ async: true });
  return ctx.env as unknown as CloudflareEnvBindings;
}

export function getEnvSync(): CloudflareEnvBindings {
  const ctx = getCloudflareContext();
  return ctx.env as unknown as CloudflareEnvBindings;
}

export async function getRuntimeVar(key: keyof CloudflareEnvBindings): Promise<string | undefined> {
  try {
    const env = await getEnv();
    const val = env[key];
    if (typeof val === "string" && val.length > 0) return val;
  } catch {
    /* Fallback to process.env during build / Vitest unit runs */
  }
  const procVal = process.env[key as string];
  return procVal && procVal.length > 0 ? procVal : undefined;
}

export async function isProductionRuntime(): Promise<boolean> {
  const appEnv = await getRuntimeVar("APP_ENV");
  if (appEnv) return appEnv === "production";
  return process.env.NODE_ENV === "production";
}

export async function isDemoModeEnabled(): Promise<boolean> {
  const appEnv = await getRuntimeVar("APP_ENV");
  if (appEnv === "production") return false;
  const demo = await getRuntimeVar("DEMO_MODE");
  return demo === "true";
}
