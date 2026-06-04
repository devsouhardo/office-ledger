"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOut, useAppSession as useSession } from "@/lib/use-app-session";
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Menu,
  Megaphone,
} from "lucide-react";
import { getDashboardNavForRole, getDashboardPathForRole, getNavigationItem, PUBLIC_ROUTES } from "@/lib/navigation";
import { clearSeenNoticeIds, getUnseenNoticeIds, markNoticesSeen } from "@/lib/notice-read-state";
import {
  clearSessionLifecycle,
  hasTabSessionReady,
  isLoginPending,
  isPageReload,
  markSessionReady,
  unregisterSessionTab,
} from "@/lib/session-lifecycle";
import { resetWorkspaceSnapshot, useWorkspaceStore } from "@/lib/workspace-store";
import { useRealtimeSync } from "@/lib/use-realtime-sync";
import { BrandMark } from "@/components/app/brand-mark";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const SIDEBAR_KEY = "ol-sidebar-collapsed";
const HEADER_NAV_TARGETS = new Set(["/attendance-tracker"]);
const WORKSPACE_SYNC_INTERVAL_MS = 300000;
const WORKSPACE_SYNC_MIN_AGE_MS = 12000;

let workspaceSyncInFlight: Promise<void> | null = null;
let lastWorkspaceSyncAt = 0;

function matchesPath(currentPath: string, href: string) {
  if (href === "/") return currentPath === "/";
  return currentPath.startsWith(href);
}

type ShellNavItem = { href: string; label: string; description?: string; icon: React.ElementType };

function buildSidebarGroups(items: ShellNavItem[]) {
  const order = [
    {
      label: "Main",
      hrefs: ["/manager-dashboard", "/employee-dashboard", "/superadmin-dashboard", "/setup-office", "/inbox", "/employees"],
    },
    {
      label: "Operations",
      hrefs: ["/attendance", "/attendance-tracker", "/leave-requests", "/taskboard", "/calendar"],
    },
    {
      label: "Reports",
      hrefs: ["/performance-index", "/eod-summary"],
    },
    {
      label: "Workspace",
      hrefs: ["/announcements", "/complaints", "/settings"],
    },
  ];

  return order
    .map((group) => ({
      label: group.label,
      items: group.hrefs
        .map((href) => items.find((item) => item.href === href))
        .filter(Boolean) as ShellNavItem[],
    }))
    .filter((group) => group.items.length > 0);
}

function SidebarNavItem({
  item,
  active,
  collapsed,
  onClick,
}: {
  item: ShellNavItem;
  active: boolean;
  collapsed: boolean;
  onClick?: () => void;
}) {
  const Icon = item.icon;
  const content = (
    <Link
      href={item.href}
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-sm transition-all duration-150",
        collapsed ? "justify-center px-0" : "",
        active
          ? "bg-[var(--color-sidebar-active)] text-[var(--color-sidebar-active-foreground)] font-semibold shadow-sm"
          : "text-[var(--color-sidebar-foreground)] hover:bg-[var(--color-sidebar-hover)] hover:text-[var(--color-foreground)]",
      )}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden />
      {!collapsed && <span className="truncate">{item.label}</span>}
    </Link>
  );

  if (collapsed) {
    return (
      <Tooltip delayDuration={0}>
        <TooltipTrigger asChild>{content}</TooltipTrigger>
        <TooltipContent side="right">{item.label}</TooltipContent>
      </Tooltip>
    );
  }
  return content;
}

type SidebarGroup = { label: string; items: ShellNavItem[] };

type SidebarContentProps = {
  collapsed: boolean;
  pathname: string;
  sidebarGroups: SidebarGroup[];
  profileItem: ShellNavItem | undefined;
  workspaceName: string;
  accountName: string;
  accountInitials: string;
  dashboardHref: string;
  roleLabel: string;
  onToggleCollapsed: () => void;
  onLogout: () => void;
  onItemClick?: () => void;
};

function SidebarContent({
  collapsed,
  pathname,
  sidebarGroups,
  profileItem,
  workspaceName,
  accountName,
  accountInitials,
  dashboardHref,
  roleLabel,
  onToggleCollapsed,
  onLogout,
  onItemClick,
}: SidebarContentProps) {
  return (
    <div className="flex h-full flex-col">
      {/* Logo */}
      <div className={cn("flex h-14 shrink-0 items-center border-b border-[var(--color-sidebar-border)]", collapsed ? "justify-center px-0" : "px-4")}>
        {collapsed ? (
          <BrandMark compact href={dashboardHref} />
        ) : (
          <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
            <BrandMark href={dashboardHref} />
            <Button
              variant="ghost"
              size="icon"
              className="hidden h-7 w-7 shrink-0 lg:flex"
              onClick={onToggleCollapsed}
              aria-label="Collapse sidebar"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
          </div>
        )}
        {collapsed && (
          <Button
            variant="ghost"
            size="icon"
            className="absolute -right-3 top-3.5 hidden h-6 w-6 rounded-full border border-[var(--color-border)] bg-[var(--color-card)] shadow-sm lg:flex"
            onClick={onToggleCollapsed}
            aria-label="Expand sidebar"
          >
            <ChevronRight className="h-3 w-3" />
          </Button>
        )}
      </div>

      {/* Workspace name */}
      {!collapsed && (
        <div className="border-b border-[var(--color-sidebar-border)] px-4 py-2.5">
          <p className="truncate text-xs font-medium text-[var(--color-sidebar-foreground-muted)]">{workspaceName}</p>
        </div>
      )}

      {/* Navigation */}
      <nav className="min-h-0 flex-1 overflow-y-auto py-3 no-scrollbar">
        <div className={cn("space-y-4", collapsed ? "px-2" : "px-3")}>
          {sidebarGroups.map((group) => (
            <div key={group.label}>
              {!collapsed && (
                <p className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--color-sidebar-foreground-muted)]">
                  {group.label}
                </p>
              )}
              <div className="space-y-0.5">
                {group.items.map((item) => (
                  <SidebarNavItem
                    key={item.href}
                    item={item}
                    active={matchesPath(pathname, item.href)}
                    collapsed={collapsed}
                    onClick={onItemClick}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </nav>

      {/* Bottom: profile + sign out */}
      <div className={cn("shrink-0 border-t border-[var(--color-sidebar-border)] py-3", collapsed ? "px-2" : "px-3")}>
        {profileItem && (
          <SidebarNavItem
            item={profileItem}
            active={matchesPath(pathname, profileItem.href)}
            collapsed={collapsed}
            onClick={onItemClick}
          />
        )}
        {!collapsed ? (
          <div className="mt-2 flex items-center gap-2.5 rounded-md px-2 py-1.5">
            <Avatar className="h-6 w-6 shrink-0">
              <AvatarFallback className="text-[9px]">{accountInitials}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-[var(--color-foreground)]">{accountName}</p>
              <p className="truncate text-[10px] text-[var(--color-sidebar-foreground-muted)]">{roleLabel}</p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 shrink-0 text-[var(--color-sidebar-foreground-muted)] hover:text-[var(--color-foreground)]"
              onClick={onLogout}
              title="Sign out"
            >
              <LogOut className="h-3.5 w-3.5" />
            </Button>
          </div>
        ) : (
          <Tooltip delayDuration={0}>
            <TooltipTrigger asChild>
              <button
                onClick={onLogout}
                className="flex h-8 w-full items-center justify-center rounded-md text-[var(--color-sidebar-foreground)] transition-colors hover:bg-[var(--color-sidebar-hover)] hover:text-[var(--color-foreground)]"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="right">Sign out</TooltipContent>
          </Tooltip>
        )}
      </div>
    </div>
  );
}

export default function AppShell({ children }: { children: React.ReactNode }) {

  const pathname = usePathname();
  const router = useRouter();
  const { data: session, status } = useSession();
  const { snapshot, setSnapshot } = useWorkspaceStore();
  const [collapsed, setCollapsed] = useState(() => {
    if (typeof window === "undefined") return false;
    try { return localStorage.getItem(SIDEBAR_KEY) === "true"; } catch { return false; }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [sessionLifecycleAccepted, setSessionLifecycleAccepted] = useState(false);
  const isPublicRoute = PUBLIC_ROUTES.has(pathname);
  const role = session?.user?.effectiveRole ?? session?.user?.role;
  const hasActiveMembership = Boolean(session?.user?.activeMembershipId) || role === "superadmin";
  const currentUserId = session?.user?.appUserId ?? session?.user?.id;
  const currentLocationId = session?.user?.locationId;
  const currentMembershipId = session?.user?.activeMembershipId;
  const hasWorkspaceContext = Boolean(currentLocationId || currentMembershipId);
  const requiresWorkspaceSetup = status === "authenticated" && role !== "superadmin" && !hasActiveMembership;
  const hasAcceptedSession = status !== "authenticated" || sessionLifecycleAccepted || hasTabSessionReady();

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try { localStorage.setItem(SIDEBAR_KEY, String(next)); } catch { /* ignore */ }
      return next;
    });
  };

  // ── Session lifecycle ──────────────────────────────────────
  useEffect(() => {
    if (isPublicRoute || status !== "authenticated") {
      setSessionLifecycleAccepted(false);
      return;
    }
    const tabReady = hasTabSessionReady();
    if (!tabReady) {
      if (isPageReload() || isLoginPending()) {
        markSessionReady();
        setSessionLifecycleAccepted(true);
      } else {
        clearSessionLifecycle();
        clearSeenNoticeIds();
        resetWorkspaceSnapshot();
        setSessionLifecycleAccepted(false);
        void signOut({ redirect: false }).finally(() => {
          router.replace("/login");
          router.refresh();
        });
        return;
      }
    }
    markSessionReady();
    setSessionLifecycleAccepted(true);
    const handlePageHide = () => { unregisterSessionTab(); };
    window.addEventListener("pagehide", handlePageHide);
    return () => { window.removeEventListener("pagehide", handlePageHide); };
  }, [isPublicRoute, router, status]);

  // ── Granular sync functions (used by realtime + polling fallback) ──
  const syncAttendance = useCallback(async () => {
    try {
      const res = await fetch("/api/attendance", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setSnapshot((s) => ({ ...s, attendance: Array.isArray(data.attendance) ? data.attendance : s.attendance }));
    } catch { return; }
  }, [setSnapshot]);

  const syncTasks = useCallback(async () => {
    try {
      const res = await fetch("/api/tasks", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setSnapshot((s) => ({ ...s, tasks: Array.isArray(data.tasks) ? data.tasks : s.tasks }));
    } catch { return; }
  }, [setSnapshot]);

  const syncMeetings = useCallback(async () => {
    try {
      const res = await fetch("/api/meetings", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setSnapshot((s) => ({ ...s, meetings: Array.isArray(data.meetings) ? data.meetings : s.meetings }));
    } catch { return; }
  }, [setSnapshot]);

  const syncComplaints = useCallback(async () => {
    try {
      const res = await fetch("/api/complaints", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setSnapshot((s) => ({ ...s, complaints: Array.isArray(data.complaints) ? data.complaints : s.complaints }));
    } catch { return; }
  }, [setSnapshot]);

  const syncNotices = useCallback(async () => {
    try {
      const res = await fetch("/api/notices", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setSnapshot((s) => ({ ...s, notices: Array.isArray(data.notices) ? data.notices : s.notices }));
    } catch { return; }
  }, [setSnapshot]);

  const syncNotificationCount = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setUnreadCount(Number(data.unreadCount ?? 0));
    } catch { return; }
  }, []);

  useEffect(() => {
    const handler = (event: Event) => {
      const customEvent = event as CustomEvent<{ unreadCount?: number }>;
      if (typeof customEvent.detail?.unreadCount === "number") {
        setUnreadCount(customEvent.detail.unreadCount);
        return;
      }
      void syncNotificationCount();
    };
    window.addEventListener("office-ledger:notifications-updated", handler);
    return () => window.removeEventListener("office-ledger:notifications-updated", handler);
  }, [syncNotificationCount]);

  // ── Workspace sync ─────────────────────────────────────────
  useEffect(() => {
    if (isPublicRoute || status !== "authenticated" || !hasAcceptedSession) return;

    if (!hasWorkspaceContext) {
      setSnapshot((current) => {
        const nextJoinedUserIds = currentUserId
          ? current.joinedUserIds.filter((id) => id !== currentUserId)
          : current.joinedUserIds;
        const alreadyReset =
          current.office.name === "" && current.office.inviteCode === "______" &&
          !current.office.onboardingComplete && nextJoinedUserIds.length === current.joinedUserIds.length;
        if (alreadyReset) return current;
        return {
          ...current,
          office: { ...current.office, name: "", address: "", region: "", inviteCode: "______", onboardingComplete: false },
          joinedUserIds: nextJoinedUserIds,
        };
      });
      return;
    }

    let cancelled = false;
    const syncWorkspace = async (force = false) => {
      if (!force && Date.now() - lastWorkspaceSyncAt < WORKSPACE_SYNC_MIN_AGE_MS) return;
      if (workspaceSyncInFlight) { await workspaceSyncInFlight; return; }

      workspaceSyncInFlight = (async () => {
        try {
          const [workspaceRes, attendanceRes, noticesRes, complaintsRes, tasksRes, meetingsRes] = await Promise.all([
            fetch("/api/workspaces/current", { cache: "no-store" }),
            fetch("/api/attendance", { cache: "no-store" }),
            fetch("/api/notices", { cache: "no-store" }),
            fetch("/api/complaints", { cache: "no-store" }),
            fetch("/api/tasks", { cache: "no-store" }),
            fetch("/api/meetings", { cache: "no-store" }),
          ]);
          if (!workspaceRes.ok) return;
          const data = await workspaceRes.json();
          const attendanceData = attendanceRes.ok ? await attendanceRes.json() : { attendance: [] };
          const noticesData = noticesRes.ok ? await noticesRes.json() : { notices: [] };
          const complaintsData = complaintsRes.ok ? await complaintsRes.json() : { complaints: [] };
          const tasksData = tasksRes.ok ? await tasksRes.json() : { tasks: [] };
          const meetingsData = meetingsRes.ok ? await meetingsRes.json() : { meetings: [] };
          if (cancelled || !data.workspace) return;
          setSnapshot((current) => ({
            ...current,
            office: {
              ...current.office,
              name: data.workspace.name, address: data.workspace.address,
              region: data.workspace.address, timezone: data.workspace.timezone,
              inviteCode: data.workspace.inviteCode, capacity: data.workspace.capacity ?? 0,
              onboardingComplete: true,
            },
            settings: {
              officeStartTime: data.workspace.officeStartTime ?? current.settings.officeStartTime,
              officeEndTime: data.workspace.officeEndTime ?? current.settings.officeEndTime,
              lateThresholdMinutes: data.workspace.lateThresholdMinutes ?? current.settings.lateThresholdMinutes,
              weekendDays: Array.isArray(data.workspace.weekendDays) ? data.workspace.weekendDays : current.settings.weekendDays,
              remoteDaysPerWeek: data.workspace.remoteDaysPerWeek ?? current.settings.remoteDaysPerWeek,
              requireManagerApproval: data.workspace.requireManagerApproval ?? current.settings.requireManagerApproval,
              scheduledBreaks: Array.isArray(data.workspace.scheduledBreaks) ? data.workspace.scheduledBreaks : current.settings.scheduledBreaks,
            },
            joinedUserIds: currentUserId ? Array.from(new Set([...current.joinedUserIds, currentUserId])) : current.joinedUserIds,
            attendance: Array.isArray(attendanceData.attendance) ? attendanceData.attendance : current.attendance,
            meetings: Array.isArray(meetingsData.meetings) ? meetingsData.meetings : current.meetings,
            tasks: Array.isArray(tasksData.tasks) ? tasksData.tasks : current.tasks,
            complaints: Array.isArray(complaintsData.complaints) ? complaintsData.complaints : current.complaints,
            notices: Array.isArray(noticesData.notices) ? noticesData.notices : current.notices,
          }));
          lastWorkspaceSyncAt = Date.now();
        } catch { return; }
      })();

      try { await workspaceSyncInFlight; } finally { workspaceSyncInFlight = null; }
    };

    void syncWorkspace(true);
    const interval = window.setInterval(() => { void syncWorkspace(); }, WORKSPACE_SYNC_INTERVAL_MS);
    return () => { cancelled = true; window.clearInterval(interval); };
  }, [currentLocationId, currentUserId, hasAcceptedSession, hasWorkspaceContext, isPublicRoute, setSnapshot, status]);

  // ── Realtime subscriptions ─────────────────────────────────
  useRealtimeSync(hasWorkspaceContext && status === "authenticated" && hasAcceptedSession, {
    onAttendanceChange: syncAttendance,
    onNotificationsChange: syncNotificationCount,
    onTasksChange: syncTasks,
    onMeetingsChange: syncMeetings,
    onComplaintsChange: syncComplaints,
    onNoticesChange: syncNotices,
  });

  useEffect(() => {
    if (!isPublicRoute && (requiresWorkspaceSetup) && pathname !== "/setup-office") {
      router.replace("/setup-office");
    }
  }, [isPublicRoute, pathname, requiresWorkspaceSetup, router]);

  // ── Meeting notifications ──────────────────────────────────
  const prevMeetingsRef = useRef(snapshot.meetings);
  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "default") {
      Notification.requestPermission().catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (isPublicRoute || status !== "authenticated" || !hasAcceptedSession) return;
    const prev = prevMeetingsRef.current;
    const curr = snapshot.meetings;
    if (prev.length > 0 && curr.length > prev.length) {
      const newMeetings = curr.filter((m) => !prev.find((p) => p.id === m.id));
      newMeetings.forEach((meeting) => {
        if (meeting.organizerId !== currentUserId) {
          toast.info(`New meeting: ${meeting.title}`, {
            description: `Scheduled by ${meeting.organizerName} at ${meeting.startTime}`,
          });
        }
      });
    }
    prevMeetingsRef.current = curr;
  }, [snapshot.meetings, currentUserId, hasAcceptedSession, isPublicRoute, status]);

  useEffect(() => {
    if (typeof window === "undefined" || isPublicRoute || !currentUserId || (!pathname.startsWith("/announcements") && !pathname.startsWith("/notices"))) return;
    markNoticesSeen(snapshot.notices.map((notice) => notice.id), currentUserId);
  }, [currentUserId, isPublicRoute, pathname, snapshot.notices]);

  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (typeof window === "undefined" || isPublicRoute) return;
    mainRef.current?.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [isPublicRoute, pathname]);

  // ── Notification count (initial load; realtime handles subsequent updates) ──
  useEffect(() => {
    if (isPublicRoute || status !== "authenticated" || !hasActiveMembership || !hasAcceptedSession) return;
    void syncNotificationCount();
  }, [hasAcceptedSession, hasActiveMembership, isPublicRoute, status, syncNotificationCount]);

  if (isPublicRoute) return <>{children}</>;

  if (status === "loading" || !hasAcceptedSession || (status === "authenticated" && hasActiveMembership && !role)) {
    return (
      <div className="flex h-dvh overflow-hidden bg-[var(--color-background)]">
        <aside className="fixed inset-y-0 left-0 z-30 hidden h-dvh w-[var(--sidebar-width)] border-r border-[var(--color-sidebar-border)] bg-[var(--color-sidebar)] lg:flex lg:flex-col">
          <div className="p-4">
            <div className="skeleton h-7 w-32 rounded-md" />
          </div>
          <div className="mt-4 space-y-1 px-3">
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="skeleton h-8 w-full rounded-md" />
            ))}
          </div>
        </aside>
        <div className="flex min-h-0 flex-1 flex-col lg:pl-[var(--sidebar-width)]">
          <div className="skeleton h-14 w-full shrink-0 rounded-none" />
          <div className="min-h-0 flex-1 overflow-y-auto p-6 space-y-4">
            <div className="skeleton h-8 w-64 rounded-md" />
            <div className="skeleton h-4 w-96 rounded-md" />
            <div className="grid gap-4 sm:grid-cols-3 mt-4">
              {Array.from({ length: 3 }, (_, i) => <div key={i} className="skeleton h-24 rounded-lg" />)}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const currentItem = getNavigationItem(pathname);
  const dashboardNav = getDashboardNavForRole(role, hasActiveMembership);
  const availableNavItems = requiresWorkspaceSetup
    ? dashboardNav.filter((item) => item.href === "/setup-office" || item.href === "/my-profile")
    : dashboardNav.filter((item) => item.href !== "/setup-office");
  const profileItem = availableNavItems.find((item) => item.href === "/my-profile");
  const navItems = availableNavItems.filter((item) => !HEADER_NAV_TARGETS.has(item.href) && item.href !== "/notices" && item.href !== "/announcements" && item.href !== "/my-profile");
  const sidebarGroups = buildSidebarGroups(navItems);
  const mobileNavItems = availableNavItems.filter((item) => item.mobile);
  const workspaceName = snapshot.office.name || "Office Ledger";
  const accountName = session?.user?.name ?? "User";
  const accountInitials = accountName.split(" ").map((n: string) => n[0]).join("").slice(0, 2).toUpperCase();
  const hasUnseenNotices =
    typeof window !== "undefined" &&
    !pathname.startsWith("/announcements") && !pathname.startsWith("/notices") &&
    Boolean(currentUserId) &&
    getUnseenNoticeIds(snapshot.notices, currentUserId).length > 0;
  const dashboardHref = getDashboardPathForRole(role, hasActiveMembership);
  const roleLabel = role === "manager" ? "Manager" : role === "employee" ? "Employee" : role === "superadmin" ? "Super Admin" : "Member";

  const handleLogout = () => {
    clearSessionLifecycle();
    clearSeenNoticeIds(currentUserId);
    resetWorkspaceSnapshot();
    void signOut({ callbackUrl: "/login" });
  };

  const sidebarProps: SidebarContentProps = {
    collapsed,
    pathname,
    sidebarGroups,
    profileItem,
    workspaceName,
    accountName,
    accountInitials,
    dashboardHref,
    roleLabel,
    onToggleCollapsed: toggleCollapsed,
    onLogout: handleLogout,
  };

  return (
    <TooltipProvider>
      <div className="flex h-dvh overflow-hidden bg-[var(--color-background)]">

        {/* Desktop sidebar — fixed while page content scrolls */}
        <aside
          className={cn(
            "fixed inset-y-0 left-0 z-30 hidden h-dvh flex-col border-r border-[var(--color-sidebar-border)] bg-[var(--color-sidebar)] transition-[width] duration-200 ease-out lg:flex",
            collapsed ? "w-[var(--sidebar-width-collapsed)]" : "w-[var(--sidebar-width)]",
          )}
        >
          <SidebarContent {...sidebarProps} />
        </aside>

        {/* Mobile sidebar sheet */}
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetContent side="left" className="w-[var(--sidebar-width)] p-0">
            <SidebarContent {...sidebarProps} onItemClick={() => setMobileOpen(false)} />
          </SheetContent>
        </Sheet>

        {/* Main content */}
        <div
          className={cn(
            "flex min-h-0 min-w-0 flex-1 flex-col transition-[padding-left] duration-200 ease-out",
            collapsed ? "lg:pl-[var(--sidebar-width-collapsed)]" : "lg:pl-[var(--sidebar-width)]",
          )}
        >

          {/* Header — stays fixed above scrolling content */}
          <header className="z-40 flex h-14 shrink-0 items-center border-b border-[var(--color-border)] bg-[var(--color-card)] px-4 gap-3">
            {/* Mobile menu trigger */}
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </Button>

            {/* Page title */}
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-sm font-semibold text-[var(--color-foreground)]">
                {currentItem?.label ?? "Office Ledger"}
              </h1>
            </div>

            {/* Right actions */}
            <div className="flex shrink-0 items-center gap-1">
              {/* Notifications */}
              <Tooltip delayDuration={300}>
                <TooltipTrigger asChild>
                  <Link
                    href="/notifications"
                    className={cn(
                      "relative flex h-8 w-8 items-center justify-center rounded-md transition-all duration-150 hover:bg-[var(--color-accent)]",
                      unreadCount > 0
                        ? "text-[var(--color-danger-text)] hover:text-[var(--color-danger-text)]"
                        : "text-[var(--color-muted-foreground)] hover:text-[var(--color-foreground)]",
                    )}
                    aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ""}`}
                  >
                    <Bell className="h-4 w-4" />
                    {unreadCount > 0 && (
                      <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--color-danger)] px-1 text-[9px] font-bold text-[var(--color-danger-foreground)] shadow-sm">
                        {unreadCount > 99 ? "99+" : unreadCount}
                      </span>
                    )}
                  </Link>
                </TooltipTrigger>
                <TooltipContent>Notifications</TooltipContent>
              </Tooltip>

              {/* Announcements */}
              <Tooltip delayDuration={300}>
                <TooltipTrigger asChild>
                  <Link
                    href="/announcements"
                    className="relative flex h-8 w-8 items-center justify-center rounded-md text-[var(--color-muted-foreground)] transition-colors hover:bg-[var(--color-accent)] hover:text-[var(--color-foreground)]"
                    aria-label="Announcements"
                  >
                    <Megaphone className="h-4 w-4" />
                    {hasUnseenNotices && (
                      <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[var(--color-warning)]" />
                    )}
                  </Link>
                </TooltipTrigger>
                <TooltipContent>Announcements</TooltipContent>
              </Tooltip>

              <Separator orientation="vertical" className="mx-1 h-5" />

              {/* User avatar */}
              <Link
                href="/my-profile"
                className="flex items-center gap-2 rounded-md px-2 py-1 transition-colors hover:bg-[var(--color-accent)]"
              >
                <Avatar className="h-6 w-6">
                  <AvatarFallback className="text-[9px]">{accountInitials}</AvatarFallback>
                </Avatar>
                <span className="hidden text-xs font-medium text-[var(--color-foreground)] sm:block">
                  {accountName.split(" ")[0]}
                </span>
              </Link>
            </div>
          </header>

          {/* Page content */}
          <main
            ref={mainRef}
            className="min-h-0 flex-1 overflow-y-auto px-4 py-5 pb-20 sm:px-6 lg:pb-6"
          >
            {children}
          </main>
        </div>

        {/* Mobile bottom nav */}
        {mobileNavItems.length > 0 && (
          <nav
            className="fixed bottom-0 left-0 right-0 z-40 flex h-14 items-stretch border-t border-[var(--color-border)] bg-[var(--color-card)] px-1 lg:hidden"
            aria-label="Quick navigation"
          >
            {mobileNavItems.slice(0, 5).map((item) => {
              const Icon = item.icon;
              const active = matchesPath(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex flex-1 flex-col items-center justify-center gap-0.5 rounded-md px-1 py-1.5 text-[10px] font-medium transition-colors",
                    active
                      ? "bg-[var(--color-sidebar-active)] text-[var(--color-sidebar-active-foreground)] font-semibold"
                      : "text-[var(--color-muted-foreground)] hover:bg-[var(--color-accent)]",
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden />
                  <span className="truncate">{item.shortLabel}</span>
                </Link>
              );
            })}
          </nav>
        )}
      </div>
    </TooltipProvider>
  );
}
