import dynamic from "next/dynamic";
import { PageSkeleton } from "@/components/loading/Skeletons";

const NotificationsView = dynamic(
  () => import("@/features/operations/NotificationsView").then((m) => m.NotificationsView),
  { loading: () => <PageSkeleton /> },
);

export const metadata = { title: "Notifications" };

export default function NotificationsPage() {
  return <NotificationsView />;
}
