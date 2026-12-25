import Link from "next/link";
import { FileQuestion, House } from "lucide-react";

export default function NotFound() {
  return (
    <main className="hydration-screen">
      <div className="hydration-card">
        <div className="empty-icon-wrap mx-auto">
          <FileQuestion size={40} strokeWidth={1.6} />
        </div>
        <h2 className="m-0 mb-2 text-[22px] font-semibold text-[var(--foreground)]">
          Page not found
        </h2>
        <p className="muted m-0 mb-6 text-[15px] leading-relaxed">
          The page you opened does not exist or may have been moved.
        </p>
        <Link className="btn primary" href="/dashboard">
          <House size={18} /> Return to Dashboard
        </Link>
      </div>
    </main>
  );
}
