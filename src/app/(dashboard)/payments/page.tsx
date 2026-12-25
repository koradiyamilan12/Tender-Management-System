import dynamic from "next/dynamic";
import { TableSkeleton } from "@/components/loading/Skeletons";

const RecordModuleView = dynamic(
  () => import("@/features/modules/RecordModuleView").then((m) => m.RecordModuleView),
  { loading: () => <TableSkeleton rows={6} cols={6} /> },
);

export const metadata = { title: "Payments" };

export default function PaymentsPage() {
  return <RecordModuleView type="payments" />;
}
