import dynamic from "next/dynamic";
import { TableSkeleton } from "@/components/loading/Skeletons";

const RecordModuleView = dynamic(
  () => import("@/features/modules/RecordModuleView").then((m) => m.RecordModuleView),
  { loading: () => <TableSkeleton rows={6} cols={6} /> },
);

export const metadata = { title: "Work Completion" };

export default function WorkCompletionPage() {
  return <RecordModuleView type="completions" />;
}
