import { NextResponse } from "next/server";
import { getRuntimeVar } from "@/server/cloudflare/env";

export const dynamic = "force-dynamic";

/**
 * Returns Web Push configuration status without exposing any private key.
 * Uses Cloudflare runtime bindings (`getRuntimeVar`) with fallback to process.env.
 */
export async function GET() {
  const [publicKeyRaw, privateKeyRaw] = await Promise.all([
    getRuntimeVar("NEXT_PUBLIC_VAPID_PUBLIC_KEY"),
    getRuntimeVar("VAPID_PRIVATE_KEY"),
  ]);
  const publicKey = publicKeyRaw?.trim() || "";
  const privateKey = privateKeyRaw?.trim() || "";
  const configured = Boolean(publicKey && privateKey);

  return NextResponse.json(
    {
      configured,
      publicKey: configured ? publicKey : undefined,
      message: configured
        ? "Web Push VAPID credentials are configured."
        : "Remote Web Push is not configured (set NEXT_PUBLIC_VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY plus a server-side sender). Local browser and in-app notifications still work.",
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    },
  );
}
