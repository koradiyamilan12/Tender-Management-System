import dynamic from "next/dynamic";
import { TableSkeleton } from "@/components/loading/Skeletons";

const RecordModuleView = dynamic(
  () => import("@/features/modules/RecordModuleView").then((m) => m.RecordModuleView),
  { loading: () => <TableSkeleton rows={6} cols={5} /> },
);

export const metadata = { title: "Supervisors" };

export default function SupervisorsPage() {
  return <RecordModuleView type="supervisors" />;
}
