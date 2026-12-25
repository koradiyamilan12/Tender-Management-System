import dynamic from "next/dynamic";
import { TableSkeleton } from "@/components/loading/Skeletons";

const AuditLogsView = dynamic(
  () => import("@/features/operations/AuditLogsView").then((m) => m.AuditLogsView),
  { loading: () => <TableSkeleton rows={8} cols={5} /> },
);

export const metadata = { title: "Activity History" };

export default function AuditLogsPage() {
  return <AuditLogsView />;
}
