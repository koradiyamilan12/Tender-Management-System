"use client";

import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import * as Tooltip from "@radix-ui/react-tooltip";
import {
  AlertCircle,
  BarChart3,
  Bell,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  FilePlus2,
  FileSignature,
  FileText,
  FolderOpen,
  HardHat,
  History,
  House,
  Landmark,
  LogOut,
  Menu,
  Moon,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  ReceiptIndianRupee,
  Search,
  Settings,
  ShieldCheck,
  Smartphone,
  Sun,
  Upload,
  UserCog,
  Users,
  X,
} from "lucide-react";
import { useTheme } from "next-themes";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import type { Role } from "@/types/domain";
import { Kbd } from "@/components/ui/shadcn";
import { PwaStatusBanner } from "@/components/pwa/PwaStatusBanner";

const CommandPalette = dynamic(
  () => import("./CommandPalette").then((m) => m.CommandPalette),
  { ssr: false },
);

type NavItem = {
  href: string;
  label: string;
  icon: typeof House;
  exact?: boolean;
  roles?: Role[];
};

type NavGroup = {
  id: string;
  title: string;
  items: NavItem[];
};

const NAV_GROUPS: NavGroup[] = [
  {
    id: "overview",
    title: "Overview",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: House, exact: true },
      { href: "/calendar", label: "Calendar", icon: CalendarDays },
      { href: "/reports", label: "Reports", icon: BarChart3 },
    ],
  },
  {
    id: "tenders",
    title: "Tender Management",
    items: [
      { href: "/tenders", label: "Tenders", icon: FileText },
      { href: "/approvals", label: "Approvals", icon: ShieldCheck },
      { href: "/bank-guarantees", label: "Bank Guarantees", icon: Landmark },
      { href: "/payments", label: "Payments", icon: ReceiptIndianRupee },
      { href: "/sd-agreements", label: "Security Deposits", icon: FileSignature },
    ],
  },
  {
    id: "execution",
    title: "Execution",
    items: [
      { href: "/work-orders", label: "Work Orders", icon: ClipboardList },
      { href: "/work-completion", label: "Work Completion", icon: CheckCircle2 },
      { href: "/sites", label: "Sites", icon: Building2 },
      { href: "/supervisors", label: "Supervisors", icon: HardHat },
      { href: "/supervisor-updates", label: "Daily Site Reports", icon: NotebookPen },
    ],
  },
  {
    id: "workspace",
    title: "Workspace",
    items: [
      { href: "/documents", label: "Documents", icon: FolderOpen },
      { href: "/notifications", label: "Notifications", icon: Bell },
    ],
  },
  {
    id: "admin",
    title: "Administration",
    items: [
      { href: "/audit-logs", label: "Activity History", icon: History, roles: ["Administrator"] },
      { href: "/settings/users", label: "Users & Roles", icon: Users, roles: ["Administrator"] },
      { href: "/settings", label: "Settings & Backup", icon: Settings, exact: true },
      { href: "/settings/pwa", label: "App Settings", icon: Smartphone },
    ],
  },
];

const ROUTE_LABELS: Record<string, string> = {
  dashboard: "Dashboard",
  tenders: "Tenders",
  new: "New Tender",
  edit: "Edit Tender",
  calendar: "Calendar",
  approvals: "Approvals",
  "bank-guarantees": "Bank Guarantees",
  payments: "Payments",
  "sd-agreements": "Security Deposits",
  "work-orders": "Work Orders",
  "work-completion": "Work Completion",
  sites: "Sites",
  supervisors: "Supervisors",
  "supervisor-updates": "Daily Site Reports",
  documents: "Documents",
  reports: "Reports",
  notifications: "Notifications",
  "audit-logs": "Activity History",
  settings: "Settings & Backup",
  users: "Users & Roles",
  pwa: "App Settings",
};

const GROUPS_STORAGE_KEY = "tenderflow_nav_groups_v1";

function isNavItemActive(item: NavItem, pathname: string): boolean {
  if (item.exact) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

/**
 * Applies the page-enter animation only to client-side navigations.
 * The class is frozen at mount so later re-renders cannot restart or strip it,
 * keeping the initial (LCP) paint free of entrance animation.
 */
function PageEnter({
  animate,
  children,
}: {
  animate: boolean;
  children: ReactNode;
}) {
  const [className] = useState(() => (animate ? "tf-page-enter" : undefined));
  return <div className={className}>{children}</div>;
}

function Breadcrumbs() {
  const pathname = usePathname();
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length === 0) return null;

  return (
    <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1.5 text-[15px] md:flex">
      {segments.map((seg, idx) => {
        const href = `/${segments.slice(0, idx + 1).join("/")}`;
        const isLast = idx === segments.length - 1;
        const label =
          ROUTE_LABELS[seg] ?? (seg.length > 16 ? `${seg.slice(0, 10)}…` : seg);
        return (
          <span key={href} className="inline-flex min-w-0 items-center gap-1.5">
            {idx > 0 && (
              <ChevronRight size={16} className="shrink-0 text-[var(--muted-foreground)]" aria-hidden="true" />
            )}
            {isLast ? (
              <span className="truncate font-semibold text-[var(--foreground)]" aria-current="page">
                {label}
              </span>
            ) : (
              <Link
                href={href}
                className="truncate text-[var(--muted-foreground)] transition-colors hover:text-[var(--foreground)]"
              >
                {label}
              </Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}

function SidebarContent({
  collapsed = false,
  mobile = false,
  onNavigate,
  onToggleCollapse,
}: {
  collapsed?: boolean;
  mobile?: boolean;
  onNavigate?: () => void;
  onToggleCollapse?: () => void;
}) {
  const pathname = usePathname();
  const unread = useAppStore((s) => s.unreadCount);
  const user = useAppStore((s) => s.user);
  const role = user?.role;

  const visibleGroups = useMemo(
    () =>
      NAV_GROUPS.map((group) => ({
        ...group,
        items: group.items.filter(
          (item) => !item.roles || (role ? item.roles.includes(role) : false),
        ),
      })).filter((group) => group.items.length > 0),
    [role],
  );

  const navRef = useRef<HTMLElement | null>(null);
  const activeRef = useRef<HTMLAnchorElement | null>(null);
  const scrollTimerRef = useRef<number | null>(null);
  const [isScrolling, setIsScrolling] = useState(false);

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => ({
    overview: true,
    tenders: true,
    execution: true,
    workspace: true,
    admin: true,
  }));

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(GROUPS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, boolean>;
        setOpenGroups((prev) => ({ ...prev, ...parsed }));
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Automatically expand the group containing the active route & reveal active item
  useEffect(() => {
    const activeGroup = NAV_GROUPS.find((g) =>
      g.items.some((item) => isNavItemActive(item, pathname)),
    );
    if (activeGroup) {
      setOpenGroups((prev) => (prev[activeGroup.id] ? prev : { ...prev, [activeGroup.id]: true }));
    }
    const timer = window.setTimeout(() => {
      activeRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [pathname]);

  const toggleGroup = (id: string) => {
    setOpenGroups((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      try {
        window.localStorage.setItem(GROUPS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const handleNavScroll = () => {
    setIsScrolling(true);
    if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = window.setTimeout(() => setIsScrolling(false), 900);
  };

  useEffect(() => {
    return () => {
      if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
    };
  }, []);

  return (
    <div
      className="flex h-full flex-col bg-[var(--sidebar)] text-[var(--sidebar-foreground)]"
      style={{
        paddingTop: mobile ? "env(safe-area-inset-top)" : undefined,
        paddingBottom: mobile ? "env(safe-area-inset-bottom)" : undefined,
      }}
    >
      {/* Fixed Brand Header */}
      <div
        className={cn(
          "flex h-[68px] shrink-0 items-center border-b border-[var(--sidebar-border)] px-4",
          collapsed && !mobile ? "justify-center px-2" : "justify-between gap-2",
        )}
      >
        <Link
          href="/dashboard"
          className="flex min-w-0 items-center gap-3 rounded-[8px] focus-visible:outline-2"
          onClick={onNavigate}
          aria-label="TenderFlow Dashboard"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[var(--primary-action)] text-[var(--primary-foreground)]">
            <Building2 size={22} strokeWidth={2} />
          </span>
          {(!collapsed || mobile) && (
            <span className="min-w-0 leading-tight">
              <strong className="block truncate text-[17px] font-bold tracking-tight text-[var(--foreground)]">
                TenderFlow
              </strong>
              <span className="block truncate text-[13.5px] text-[var(--sidebar-muted)]">
                Tender &amp; Site ERP
              </span>
            </span>
          )}
        </Link>
        {mobile && (
          <button
            type="button"
            onClick={onNavigate}
            className="compact-icon"
            aria-label="Close navigation menu"
          >
            <X size={22} />
          </button>
        )}
      </div>

      {/* Scrollable Navigation Region */}
      <nav
        ref={navRef}
        onScroll={handleNavScroll}
        aria-label="Primary navigation"
        className={cn(
          "tf-sidebar-scroll min-h-0 flex-1 space-y-5 px-3 py-4",
          isScrolling && "is-scrolling",
        )}
      >
        {visibleGroups.map((group) => {
          const isOpen = collapsed && !mobile ? true : Boolean(openGroups[group.id]);
          const hasActiveChild = group.items.some((item) => isNavItemActive(item, pathname));

          return (
            <div key={group.id} className="space-y-1">
              {(!collapsed || mobile) && (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  aria-expanded={isOpen}
                  className={cn(
                    "flex w-full items-center justify-between rounded-[8px] px-3 py-2 text-[14px] font-semibold tracking-[0.01em] transition-colors hover:bg-[var(--sidebar-hover)] hover:text-[var(--foreground)]",
                    hasActiveChild && !isOpen
                      ? "text-[var(--foreground)]"
                      : "text-[var(--sidebar-muted)]",
                  )}
                >
                  <span>{group.title}</span>
                  <ChevronDown
                    size={16}
                    className={cn(
                      "shrink-0 transition-transform duration-150",
                      !isOpen && "-rotate-90",
                    )}
                    aria-hidden="true"
                  />
                </button>
              )}

              {isOpen && (
                <div className="space-y-1 pt-0.5">
                  {group.items.map((item) => {
                        const Icon = item.icon;
                        const active = isNavItemActive(item, pathname);
                        const showBadge = item.href === "/notifications" && unread > 0;

                        const linkEl = (
                          <Link
                            key={item.href}
                            ref={active ? activeRef : undefined}
                            href={item.href}
                            prefetch={false}
                            onClick={onNavigate}
                            aria-current={active ? "page" : undefined}
                            aria-label={collapsed && !mobile ? item.label : undefined}
                            className={cn(
                              "group relative flex min-h-[48px] items-center rounded-[8px] border text-[16px] transition-colors duration-150",
                              collapsed && !mobile
                                ? "justify-center px-0"
                                : "gap-3 px-3",
                              active
                                ? "border-[var(--sidebar-active-border)] bg-[var(--sidebar-active)] font-medium text-[var(--sidebar-active-fg)]"
                                : "border-transparent font-medium text-[var(--sidebar-foreground)] hover:bg-[var(--sidebar-hover)] hover:text-[var(--foreground)]",
                            )}
                          >
                            {active && (!collapsed || mobile) && (
                              <span
                                aria-hidden="true"
                                className="absolute -left-[1px] top-2.5 bottom-2.5 w-[3px] rounded-r-full bg-[var(--primary)]"
                              />
                            )}
                            <Icon
                              size={22}
                              strokeWidth={active ? 2 : 1.75}
                              className={cn(
                                "shrink-0",
                                active
                                  ? "text-[var(--sidebar-active-fg)]"
                                  : "text-[var(--sidebar-muted)] group-hover:text-[var(--foreground)]",
                              )}
                              aria-hidden="true"
                            />
                            {(!collapsed || mobile) && (
                              <>
                                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                                {showBadge && (
                                  <span className="inline-flex h-5.5 min-w-[22px] items-center justify-center rounded-full bg-[var(--destructive)] px-1.5 text-[12.5px] font-semibold text-white tabular-nums">
                                    {unread > 99 ? "99+" : unread}
                                  </span>
                                )}
                              </>
                            )}
                            {collapsed && !mobile && showBadge && (
                              <span
                                aria-hidden="true"
                                className="absolute right-2 top-2 h-2 w-2 rounded-full bg-[var(--destructive)] ring-2 ring-[var(--sidebar)]"
                              />
                            )}
                          </Link>
                        );

                        if (collapsed && !mobile) {
                          return (
                            <Tooltip.Root key={item.href}>
                              <Tooltip.Trigger asChild>{linkEl}</Tooltip.Trigger>
                              <Tooltip.Portal>
                                <Tooltip.Content
                                  side="right"
                                  sideOffset={10}
                                  className="z-[100] flex items-center gap-2 rounded-[8px] border border-[var(--border)] bg-[var(--popover)] px-3 py-1.5 text-[13.5px] font-medium text-[var(--popover-foreground)] shadow-[var(--shadow-md)]"
                                >
                                  <span>{item.label}</span>
                                  {showBadge && (
                                    <span className="rounded-full bg-[var(--destructive)] px-1.5 py-0.5 text-[12px] font-semibold text-white">
                                      {unread}
                                    </span>
                                  )}
                                </Tooltip.Content>
                              </Tooltip.Portal>
                            </Tooltip.Root>
                          );
                        }
                        return linkEl;
                      })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Fixed Sidebar Footer */}
      <div className="shrink-0 border-t border-[var(--sidebar-border)] p-3">
        {!mobile && onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={cn(
              "flex min-h-[44px] w-full items-center rounded-[8px] text-[14.5px] font-medium text-[var(--sidebar-muted)] transition-colors hover:bg-[var(--sidebar-hover)] hover:text-[var(--foreground)]",
              collapsed ? "justify-center" : "gap-2.5 px-3",
            )}
          >
            {collapsed ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}
            {!collapsed && <span>Collapse sidebar</span>}
          </button>
        )}
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { resolvedTheme, setTheme } = useTheme();
  const hydrated = useAppStore((s) => s.hydrated);
  const initError = useAppStore((s) => s.initError);
  const user = useAppStore((s) => s.user);
  const sidebarCollapsed = useAppStore((s) => s.settings.sidebarCollapsed);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const signOut = useAppStore((s) => s.signOut);
  const unread = useAppStore((s) => s.unreadCount);

  const [mobileOpen, setMobileOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdMounted, setCmdMounted] = useState(false);
  const [mounted, setMounted] = useState(false);
  const mountedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    setMounted(true);
  }, []);

  // Global Cmd/Ctrl+K listener kept lightweight so CommandPalette (cmdk) only loads on first open
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setCmdMounted(true);
        setCmdOpen((prev) => !prev);
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, []);

  useEffect(() => {
    if (hydrated && !user) {
      router.replace(`/login?from=${encodeURIComponent(pathname || "/dashboard")}`);
    }
  }, [hydrated, user, pathname, router]);

  // Prevent background scrolling and support Escape key when mobile drawer is open
  useEffect(() => {
    if (!mobileOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileOpen]);

  // Close mobile drawer on route navigation
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);


  return (
    <Tooltip.Provider delayDuration={150}>
    <div className="flex min-h-dvh bg-[var(--background)] text-[var(--foreground)]">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Desktop Collapsible Sidebar */}
      <aside
        className={cn(
          "no-print sticky top-0 hidden h-dvh shrink-0 border-r border-[var(--sidebar-border)] transition-[width] duration-200 md:block",
          sidebarCollapsed ? "w-[76px]" : "w-[280px]",
        )}
      >
        <SidebarContent
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => updateSettings({ sidebarCollapsed: !sidebarCollapsed })}
        />
      </aside>

      {/* Mobile Slide-in Navigation Drawer */}
      <div
        className={cn(
          "fixed inset-0 z-[70] bg-[var(--overlay-backdrop)] transition-opacity duration-150 md:hidden",
          mobileOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none",
        )}
        onClick={() => setMobileOpen(false)}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal={mobileOpen || undefined}
        aria-hidden={!mobileOpen}
        aria-label="Navigation menu"
        className={cn(
          "fixed inset-y-0 left-0 z-[71] w-[min(308px,88vw)] border-r border-[var(--sidebar-border)] shadow-2xl transition-transform duration-200 ease-out md:hidden",
          mobileOpen ? "translate-x-0" : "-translate-x-full pointer-events-none",
        )}
      >
        {mobileOpen && <SidebarContent mobile onNavigate={() => setMobileOpen(false)} />}
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky Global Header */}
        <header className="no-print app-header-safe sticky top-0 z-30 flex items-center gap-3 border-b border-[var(--border)] bg-[var(--header-background)] px-4 lg:px-6">
          <button
            type="button"
            className="icon-btn nav-toggle md:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={mobileOpen}
          >
            <Menu size={22} />
          </button>

          <Breadcrumbs />

          <div className="ml-auto flex items-center gap-2 sm:gap-2.5">
            {/* Command Palette / Global Search Trigger */}
            <button
              type="button"
              onClick={() => {
                setCmdMounted(true);
                setCmdOpen(true);
              }}
              className="flex h-[44px] items-center gap-2.5 rounded-[10px] border border-[var(--border-strong)] bg-[var(--input-background)] px-3.5 text-[15px] text-[var(--muted-foreground)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] sm:w-[250px] lg:w-[280px]"
              aria-label="Search pages, actions, or tenders"
              title="Search or run a command (Ctrl/⌘ K)"
            >
              <Search size={20} className="shrink-0" aria-hidden="true" />
              <span className="hidden flex-1 truncate text-left sm:inline">
                Search or jump…
              </span>
              <span className="hidden sm:inline">
                <Kbd>⌘K</Kbd>
              </span>
            </button>

            {/* Quick Create Menu (Role-aware) */}
            {user?.role !== "Viewer" && (
              <DropdownMenu.Root>
                <DropdownMenu.Trigger asChild>
                  <button
                    type="button"
                    className="btn primary"
                    aria-label="Quick create record"
                    title="Quick create"
                  >
                    <Plus size={17} />
                    <span className="hidden sm:inline">New</span>
                  </button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Portal>
                  <DropdownMenu.Content className="dropdown-menu" align="end" sideOffset={8}>
                    {user?.role === "Administrator" && (
                      <DropdownMenu.Item
                        className="dropdown-item"
                        onSelect={() => router.push("/tenders/new")}
                      >
                        <FilePlus2 size={17} /> Register Tender
                      </DropdownMenu.Item>
                    )}
                    <DropdownMenu.Item
                      className="dropdown-item"
                      onSelect={() => router.push("/documents")}
                    >
                      <Upload size={17} /> Upload Document
                    </DropdownMenu.Item>
                    {user?.role === "Administrator" && (
                      <DropdownMenu.Item
                        className="dropdown-item"
                        onSelect={() => router.push("/bank-guarantees")}
                      >
                        <Landmark size={17} /> Add Bank Guarantee
                      </DropdownMenu.Item>
                    )}
                    <DropdownMenu.Item
                      className="dropdown-item"
                      onSelect={() => router.push("/supervisor-updates")}
                    >
                      <NotebookPen size={17} /> Log Daily Site Update
                    </DropdownMenu.Item>
                  </DropdownMenu.Content>
                </DropdownMenu.Portal>
              </DropdownMenu.Root>
            )}

            {/* Theme Switcher (Light / Dark / System) */}
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                const next = resolvedTheme === "dark" ? "light" : "dark";
                setTheme(next);
                updateSettings({ theme: next });
              }}
              aria-label={mounted && resolvedTheme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              title={mounted && resolvedTheme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            >
              {mounted && resolvedTheme === "dark" ? <Moon size={22} /> : <Sun size={22} />}
            </button>

            {/* Notifications */}
            <button
              type="button"
              className="icon-btn relative"
              onClick={() => router.push("/notifications")}
              aria-label={unread > 0 ? `Open notifications (${unread} unread)` : "Open notifications"}
              title="Notifications"
            >
              <Bell size={22} />
              {unread > 0 && (
                <span className="absolute -right-1 -top-1 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[var(--destructive)] px-1 text-[12px] font-semibold text-white ring-2 ring-[var(--header-background)] tabular-nums">
                  {unread > 9 ? "9+" : unread}
                </span>
              )}
            </button>

            {/* User Profile Menu */}
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <button
                  type="button"
                  aria-label="Open user profile menu"
                  className="flex min-h-[44px] items-center gap-2.5 rounded-[10px] border border-[var(--border)] bg-[var(--card)] px-2.5 text-left transition-colors hover:bg-[var(--surface-hover)] xl:min-w-[176px]"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-[var(--primary-soft)] text-[13px] font-semibold text-[var(--primary-text)]">
                    {user
                      ? user.name
                          .split(" ")
                          .map((part) => part[0])
                          .join("")
                          .slice(0, 2)
                      : "··"}
                  </span>
                  <span className="hidden leading-tight xl:block">
                    <span className="block text-[14.5px] font-semibold text-[var(--foreground)]">
                      {user?.name ?? "…"}
                    </span>
                    <span className="block text-[12.5px] text-[var(--muted-foreground)]">
                      {user?.role ?? ""}
                    </span>
                  </span>
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content className="dropdown-menu" align="end" sideOffset={8}>
                  <div className="px-3 py-2.5">
                    <p className="m-0 text-[14.5px] font-semibold text-[var(--foreground)]">
                      {user?.name ?? "…"}
                    </p>
                    <p className="m-0 mt-0.5 text-[13px] text-[var(--muted-foreground)]">
                      {user ? `${user.email} · ${user.role}` : ""}
                    </p>
                  </div>
                  <DropdownMenu.Separator className="dropdown-separator" />
                  <DropdownMenu.Item
                    className="dropdown-item"
                    onSelect={() => router.push("/settings/pwa")}
                  >
                    <Smartphone size={18} /> App Settings
                  </DropdownMenu.Item>
                  <DropdownMenu.Item
                    className="dropdown-item"
                    onSelect={() => router.push("/settings")}
                  >
                    <UserCog size={18} /> Settings &amp; Backup
                  </DropdownMenu.Item>
                  <DropdownMenu.Separator className="dropdown-separator" />
                  <DropdownMenu.Item
                    className="dropdown-item signout"
                    onSelect={() => {
                      void signOut().then(() => router.replace("/login"));
                    }}
                  >
                    <LogOut size={18} /> Sign out
                  </DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          </div>
        </header>

        {/* PWA Install / Safe Update Banner */}
        <PwaStatusBanner />

        {/* Init Error Banner */}
        {initError && (
          <div className="app-banner" role="alert">
            <AlertCircle size={18} className="shrink-0" />
            <span>Connection notice: {initError}</span>
          </div>
        )}

        {/* Main Page Canvas */}
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-[1520px] flex-1 px-4 py-6 pb-24 focus:outline-none sm:px-5 md:pb-7 lg:px-8 lg:py-7"
        >
          {user?.role === "Viewer" && (
            <div className="notice warning mb-5">
              You are signed in as a viewer. You can look at information but cannot make changes.
            </div>
          )}
          <div key={pathname}>
            <PageEnter animate={mountedRef.current}>{children}</PageEnter>
          </div>
        </main>
      </div>

      {/* App-like Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="mobile-bottom-nav no-print md:hidden"
      >
        {[
          { href: "/dashboard", label: "Home", icon: House, exact: true },
          { href: "/tenders", label: "Tenders", icon: FileText },
          { href: "/documents", label: "Documents", icon: Upload },
          { href: "/supervisor-updates", label: "Sites", icon: ClipboardList },
        ].map((item) => {
          const Icon = item.icon;
          const active = isNavItemActive(item, pathname);
          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={false}
              className={cn("mobile-bottom-link", active && "active")}
              aria-current={active ? "page" : undefined}
            >
              <Icon size={20} strokeWidth={active ? 2.2 : 1.8} />
              <span>{item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          className="mobile-bottom-link"
          onClick={() => setMobileOpen(true)}
          aria-label="Open full navigation menu"
        >
          <Menu size={20} strokeWidth={1.8} />
          <span>More</span>
        </button>
      </nav>

      {cmdMounted && <CommandPalette open={cmdOpen} onOpenChange={setCmdOpen} />}
    </div>
    </Tooltip.Provider>
  );
}
