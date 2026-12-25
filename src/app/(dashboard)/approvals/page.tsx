import dynamic from "next/dynamic";
import { TableSkeleton } from "@/components/loading/Skeletons";

const ApprovalsView = dynamic(
  () => import("@/features/operations/ApprovalsView").then((m) => m.ApprovalsView),
  { loading: () => <TableSkeleton rows={6} cols={6} /> },
);

export const metadata = { title: "Approvals" };

export default function ApprovalsPage() {
  return <ApprovalsView />;
}
