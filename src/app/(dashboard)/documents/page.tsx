import dynamic from "next/dynamic";
import { DocumentSkeleton } from "@/components/loading/Skeletons";

const DocumentCenterView = dynamic(
  () => import("@/features/documents/DocumentCenterView").then((m) => m.DocumentCenterView),
  { loading: () => <DocumentSkeleton /> },
);

export const metadata = { title: "Document Center" };

export default function DocumentsPage() {
  return <DocumentCenterView />;
}
