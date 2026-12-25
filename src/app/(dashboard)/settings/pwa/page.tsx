import dynamic from "next/dynamic";
import { PageSkeleton } from "@/components/loading/Skeletons";

const PwaSettingsView = dynamic(
  () => import("@/features/pwa/PwaSettingsView").then((m) => m.PwaSettingsView),
  { loading: () => <PageSkeleton /> },
);

export const metadata = { title: "App Settings" };

export default function PwaSettingsPage() {
  return <PwaSettingsView />;
}
