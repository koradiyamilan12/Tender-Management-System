import { PageSkeleton } from "@/components/loading/Skeletons";

export default function Loading() {
  return (
    <div className="mx-auto w-full max-w-[1520px] px-4 py-6 sm:px-5 lg:px-8 lg:py-7">
      <PageSkeleton />
    </div>
  );
}
