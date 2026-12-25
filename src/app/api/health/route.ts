import { NextResponse } from "next/server";
import { getEnv } from "@/server/cloudflare/env";

export const dynamic = "force-dynamic";

export async function GET() {
  let dbReady = false;
  let storageReady = false;

  try {
    const env = await getEnv();
    if (env.DB) {
      const result = await env.DB.prepare("SELECT 1 AS ok").first<{ ok: number }>();
      dbReady = result?.ok === 1;
    }
    storageReady = Boolean(env.DOCUMENTS);
  } catch {
    dbReady = false;
    storageReady = false;
  }

  const healthy = dbReady && storageReady;

  return NextResponse.json(
    {
      ok: true,
      status: healthy ? "healthy" : "degraded",
      checks: {
        database: dbReady ? "ok" : "unavailable",
        storage: storageReady ? "ok" : "unavailable",
      },
      timestamp: new Date().toISOString(),
    },
    {
      status: healthy ? 200 : 503,
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    },
  );
}

export async function HEAD() {
  return new NextResponse(null, {
    status: 200,
    headers: {
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}
