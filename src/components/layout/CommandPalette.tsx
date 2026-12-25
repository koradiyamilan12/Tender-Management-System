"use client";

import { Command } from "cmdk";
import {
  BarChart3,
  Bell,
  Building2,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  FilePlus2,
  FileSignature,
  FileText,
  FolderOpen,
  HardHat,
  History,
  House,
  Landmark,
  Moon,
  NotebookPen,
  ReceiptIndianRupee,
  Settings,
  ShieldCheck,
  Smartphone,
  Sun,
  Upload,
  Users,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ButtonLoader } from "@/components/loading/Skeletons";
import { useDebouncedValue } from "@/hooks/useDbQueries";
import { useAppStore } from "@/store/useAppStore";
import type { Role, Tender } from "@/types/domain";

const NAV_COMMANDS: Array<{
  label: string;
  href: string;
  icon: typeof House;
  roles?: Role[];
}> = [
  { label: "Dashboard", href: "/dashboard", icon: House },
  { label: "Calendar", href: "/calendar", icon: CalendarDays },
  { label: "Reports", href: "/reports", icon: BarChart3 },
  { label: "Tenders", href: "/tenders", icon: FileText },
  { label: "Approvals", href: "/approvals", icon: ShieldCheck },
  { label: "Bank Guarantees", href: "/bank-guarantees", icon: Landmark },
  { label: "Payments", href: "/payments", icon: ReceiptIndianRupee },
  { label: "Security Deposits", href: "/sd-agreements", icon: FileSignature },
  { label: "Work Orders", href: "/work-orders", icon: ClipboardList },
  { label: "Work Completion", href: "/work-completion", icon: CheckCircle2 },
  { label: "Sites", href: "/sites", icon: Building2 },
  { label: "Supervisors", href: "/supervisors", icon: HardHat },
  { label: "Daily Site Reports", href: "/supervisor-updates", icon: NotebookPen },
  { label: "Documents", href: "/documents", icon: FolderOpen },
  { label: "Notifications", href: "/notifications", icon: Bell },
  { label: "Activity History", href: "/audit-logs", icon: History, roles: ["Administrator"] },
  { label: "Users & Roles", href: "/settings/users", icon: Users, roles: ["Administrator"] },
  { label: "App Settings", href: "/settings/pwa", icon: Smartphone },
  { label: "Settings & Backup", href: "/settings", icon: Settings },
];

export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const user = useAppStore((s) => s.user);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const tendersVersion = useAppStore((s) => s.moduleVersions.tenders);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 220);
  const [tenders, setTenders] = useState<Tender[]>([]);
  const [searching, setSearching] = useState(false);

  const visibleNav = useMemo(
    () =>
      NAV_COMMANDS.filter(
        (item) => !item.roles || (user?.role ? item.roles.includes(user.role) : false),
      ),
    [user?.role],
  );

  useEffect(() => {
    if (!open) {
      setSearch("");
      return;
    }
    const controller = new AbortController();
    setSearching(true);
    void import("@/lib/api/client")
      .then(({ apiGet }) =>
        apiGet<{ items: Tender[] }>(
          "/api/tenders",
          {
            page: 1,
            pageSize: 8,
            search: debouncedSearch.trim() || undefined,
            sortBy: "updatedAt",
            sortDir: "desc",
          },
          { signal: controller.signal },
        ),
      )
      .then((res) => {
        if (!controller.signal.aborted) {
          setTenders(res.items ?? []);
          setSearching(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setSearching(false);
      });
    return () => {
      controller.abort();
    };
  }, [open, debouncedSearch, tendersVersion]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, [open, onOpenChange]);

  const go = (href: string) => {
    onOpenChange(false);
    router.push(href);
  };

  const isAdmin = user?.role === "Administrator";
  const canMutate = user?.role !== "Viewer";

  return (
    <Command.Dialog open={open} onOpenChange={onOpenChange} label="Global Command Menu">
      <div className="relative">
        <Command.Input
          value={search}
          onValueChange={setSearch}
          placeholder="Search pages, quick actions, or tender IDs…"
        />
        {searching && (
          <span
            aria-label="Searching tenders"
            className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]"
          >
            <ButtonLoader />
          </span>
        )}
      </div>
      <Command.List>
        <Command.Empty>No matching pages, actions, or tenders found.</Command.Empty>

        <Command.Group heading="Quick Actions">
          {isAdmin && (
            <Command.Item onSelect={() => go("/tenders/new")}>
              <FilePlus2 size={17} className="text-[var(--primary)]" /> Register New Tender
            </Command.Item>
          )}
          {canMutate && (
            <>
              <Command.Item onSelect={() => go("/documents")}>
                <Upload size={17} className="text-[var(--primary)]" /> Upload Document
              </Command.Item>
              <Command.Item onSelect={() => go("/supervisor-updates")}>
                <NotebookPen size={17} className="text-[var(--primary)]" /> Log Daily Site Update
              </Command.Item>
            </>
          )}
          <Command.Item
            onSelect={() => {
              const next = resolvedTheme === "dark" ? "light" : "dark";
              setTheme(next);
              updateSettings({ theme: next });
              onOpenChange(false);
            }}
          >
            {resolvedTheme === "dark" ? <Sun size={19} /> : <Moon size={19} />}
            Switch to {resolvedTheme === "dark" ? "Light" : "Dark"} Theme
          </Command.Item>
        </Command.Group>

        <Command.Group heading="Navigation">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            return (
              <Command.Item key={item.href} onSelect={() => go(item.href)}>
                <Icon size={17} className="text-[var(--muted-foreground)]" />
                {item.label}
              </Command.Item>
            );
          })}
        </Command.Group>

        {tenders.length > 0 && (
          <Command.Group heading={debouncedSearch.trim() ? "Matching Tenders" : "Recent Tenders"}>
            {tenders.map((tender) => (
              <Command.Item
                key={tender.id}
                value={`${tender.tenderId} ${tender.name} ${tender.department}`}
                onSelect={() => go(`/tenders/${tender.id}`)}
              >
                <span className="shrink-0 font-mono text-[14px] font-semibold text-[var(--primary-text)]">
                  {tender.tenderId}
                </span>
                <span className="min-w-0 flex-1 truncate">{tender.name}</span>
                <span className="shrink-0 text-[13.5px] text-[var(--muted-foreground)]">
                  {tender.workflowStage}
                </span>
              </Command.Item>
            ))}
          </Command.Group>
        )}
      </Command.List>
    </Command.Dialog>
  );
}
