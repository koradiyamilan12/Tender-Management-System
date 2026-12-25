import dynamic from "next/dynamic";
import { PageSkeleton } from "@/components/loading/Skeletons";

const DeadlineCalendarView = dynamic(
  () => import("@/features/calendar/DeadlineCalendarView").then((m) => m.DeadlineCalendarView),
  { loading: () => <PageSkeleton /> },
);

export const metadata = { title: "Deadline Calendar" };

export default function CalendarPage() {
  return <DeadlineCalendarView />;
}
