import dynamic from "next/dynamic";
import { TableSkeleton } from "@/components/loading/Skeletons";

const RecordModuleView = dynamic(
  () => import("@/features/modules/RecordModuleView").then((m) => m.RecordModuleView),
  { loading: () => <TableSkeleton rows={6} cols={6} /> },
);

export const metadata = { title: "Work Orders" };

export default function WorkOrdersPage() {
  return <RecordModuleView type="workOrders" />;
}
