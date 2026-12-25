import dynamic from "next/dynamic";
import { PageSkeleton } from "@/components/loading/Skeletons";

const ReportsView = dynamic(
  () => import("@/features/operations/ReportsView").then((m) => m.ReportsView),
  { loading: () => <PageSkeleton /> },
);

export const metadata = { title: "Reports" };

export default function ReportsPage() {
  return <ReportsView />;
}
