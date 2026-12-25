import dynamic from "next/dynamic";
import { PageSkeleton } from "@/components/loading/Skeletons";

const SettingsView = dynamic(
  () => import("@/features/operations/SettingsView").then((m) => m.SettingsView),
  { loading: () => <PageSkeleton /> },
);

export const metadata = { title: "Settings & Backup" };

export default function SettingsPage() {
  return <SettingsView />;
}
