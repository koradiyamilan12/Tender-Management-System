import dynamic from "next/dynamic";
import { TableSkeleton } from "@/components/loading/Skeletons";

const SupervisorUpdatesView = dynamic(
  () => import("@/features/supervisors/SupervisorUpdatesView").then((m) => m.SupervisorUpdatesView),
  { loading: () => <TableSkeleton rows={6} cols={5} /> },
);

export const metadata = { title: "Daily Site Reports" };

export default function SupervisorUpdatesPage() {
  return <SupervisorUpdatesView />;
}
