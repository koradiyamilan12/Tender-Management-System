import "server-only";
import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";
import * as schema from "./schema";
import { getEnv } from "@/server/cloudflare/env";

export type AppDb = DrizzleD1Database<typeof schema>;

export async function getDb(): Promise<AppDb> {
  const env = await getEnv();
  if (!env.DB) {
    throw new Error(
      "Cloudflare D1 binding 'DB' is not configured. Check wrangler.jsonc and run via Wrangler / OpenNext.",
    );
  }
  return drizzle(env.DB, { schema });
}

export async function getRawD1() {
  const env = await getEnv();
  if (!env.DB) {
    throw new Error("Cloudflare D1 binding 'DB' is not configured.");
  }
  return env.DB;
}
