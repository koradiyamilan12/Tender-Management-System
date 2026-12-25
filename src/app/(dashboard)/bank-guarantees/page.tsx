import dynamic from "next/dynamic";
import { TableSkeleton } from "@/components/loading/Skeletons";

const BankGuaranteesView = dynamic(
  () => import("@/features/bank-guarantees/BankGuaranteesView").then((m) => m.BankGuaranteesView),
  { loading: () => <TableSkeleton rows={6} cols={6} /> },
);

export const metadata = { title: "Bank Guarantees" };

export default function BankGuaranteesPage() {
  return <BankGuaranteesView />;
}
