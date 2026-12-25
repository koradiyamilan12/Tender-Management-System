import dynamic from "next/dynamic";
import { Suspense } from "react";
import { TableSkeleton } from "@/components/loading/Skeletons";

const TenderListView = dynamic(
  () => import("@/features/tenders/TenderListView").then((m) => m.TenderListView),
  { loading: () => <TableSkeleton rows={8} cols={6} /> },
);

export const metadata = { title: "Tender Register" };

export default function TendersPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={8} cols={6} />}>
      <TenderListView />
    </Suspense>
  );
}
