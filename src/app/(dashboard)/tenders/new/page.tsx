import dynamic from "next/dynamic";
import { FormSkeleton } from "@/components/loading/Skeletons";

const TenderFormView = dynamic(
  () => import("@/features/tenders/TenderFormView").then((m) => m.TenderFormView),
  { loading: () => <FormSkeleton /> },
);

export const metadata = { title: "Register Tender" };

export default function NewTenderPage() {
  return <TenderFormView />;
}
