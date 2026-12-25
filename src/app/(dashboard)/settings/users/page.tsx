import dynamic from "next/dynamic";
import type { Metadata } from "next";
import { TableSkeleton } from "@/components/loading/Skeletons";

const UsersManagementView = dynamic(
  () => import("@/features/settings/UsersManagementView").then((m) => m.UsersManagementView),
  { loading: () => <TableSkeleton rows={5} cols={5} /> },
);

export const metadata: Metadata = { title: "Users & Roles" };

export default function UsersSettingsPage() {
  return <UsersManagementView />;
}
