import type { Metadata } from "next";
import { DashboardView } from "@/features/dashboard/DashboardView";
import { getServerSession } from "@/server/auth/session";
import { getDashboardSummary } from "@/server/services/dashboard";

export const metadata: Metadata = {
  title: "Dashboard",
  description:
    "Live overview of tenders, approvals, payments, and site work across your organization.",
};

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  // Server-render the dashboard summary so the first paint contains real
  // data instead of a client-side fetch waterfall. Falls back to the
  // client fetch when there is no session (login redirect handles the rest).
  let initialData: Awaited<ReturnType<typeof getDashboardSummary>> | undefined;
  let initialUserName: string | undefined;
  try {
    const session = await getServerSession();
    if (session) {
      initialUserName = session.user.name;
      initialData = await getDashboardSummary(session);
    }
  } catch {
    initialData = undefined;
  }

  return (
    <DashboardView initialData={initialData} initialUserName={initialUserName} />
  );
}
