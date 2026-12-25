"use client";

import dynamic from "next/dynamic";
import { useParams } from "next/navigation";
import { PageSkeleton } from "@/components/loading/Skeletons";

const TenderDetailView = dynamic(
  () => import("@/features/tenders/TenderDetailView").then((m) => m.TenderDetailView),
  { loading: () => <PageSkeleton /> },
);

export default function TenderDetailPage() {
  const params = useParams<{ id: string }>();
  return <TenderDetailView id={params.id} />;
}
