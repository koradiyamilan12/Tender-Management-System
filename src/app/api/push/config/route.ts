import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Returns Web Push configuration status without exposing any private key.
 * Remote Web Push delivery requires VAPID keys and a server-side sender.
 */
export async function GET() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || "";
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() || "";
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
