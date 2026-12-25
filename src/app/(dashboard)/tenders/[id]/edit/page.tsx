"use client";

import dynamic from "next/dynamic";
import { useParams, useRouter } from "next/navigation";
import { Button, EmptyState } from "@/components/common";
import { FormSkeleton } from "@/components/loading/Skeletons";
import { useEntityById } from "@/hooks/useDbQueries";
import type { Tender } from "@/types/domain";

const TenderFormView = dynamic(
  () => import("@/features/tenders/TenderFormView").then((m) => m.TenderFormView),
  { loading: () => <FormSkeleton /> },
);

export default function EditTenderPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { data: tender, loading, error } = useEntityById<Tender>("tenders", params.id);

  if (loading) {
    return <FormSkeleton />;
  }

  if (error || !tender) {
    return (
      <EmptyState
        title={error ? "Could not load tender" : "Tender not found"}
        message={error ?? "This tender could not be found. It may have been removed."}
        action={
          <Button variant="primary" onClick={() => router.push("/tenders")}>
            Return to tenders
          </Button>
        }
      />
    );
  }
  return <TenderFormView tender={tender} />;
}
