"use client";

import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOut, useAppSession as useSession } from "@/lib/use-app-session";
import {
  ChevronsLeft,
  ChevronsRight,
  Flag,
  LogOut,
  Menu,
  Waypoints,
  X,
} from "lucide-react";
import { getDashboardNavForRole, getDashboardPathForRole, getNavigationItem, PUBLIC_ROUTES } from "@/lib/navigation";
import { getUnseenNoticeIds, markNoticesSeen } from "@/lib/notice-read-state";
import {
  clearSessionLifecycle,
  hasBrowserSession,
  hasTabSessionReady,
  markSessionReady,
  unregisterSessionTab,
} from "@/lib/session-lifecycle";
import { useWorkspaceStore } from "@/lib/workspace-store";
import { BrandMark } from "@/components/app/brand-mark";
import toast from "react-hot-toast";

const SIDEBAR_KEY = "ol-sidebar-collapsed";
const HEADER_NAV_TARGETS = new Set(["/attendance-tracker", "/calendar", "/taskboard"]);

function matchesPath(currentPath: string, href: string) {
  if (href === "/") {
    return currentPath === "/";
  }
  return currentPath.startsWith(href);
}

type ShellNavItem = { href: string; label: string; description?: string; icon: React.ElementType };

type SidebarWorkspace = {
  name: string;
  address: string;
  timezone: string;
  inviteCode: string;
  capacity?: number;
  officeStartTime?: string;
  officeEndTime?: string;
  lateThresholdMinutes?: number;
  weekendDays?: number[];
  remoteDaysPerWeek?: number;
  requireManagerApproval?: boolean;
  scheduledBreaks?: unknown[];
};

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

/* ── Collapsible sidebar nav item ── */
function SidebarNavItem({
  item,
  active,
  collapsed,
  onClick,
}: {
  item: { href: string; label: string; description?: string; icon: React.ElementType };
  active: boolean;
  collapsed: boolean;
  onClick?: () => void;
}) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      onClick={onClick}
      title={collapsed ? item.label : undefined}
      aria-current={active ? "page" : undefined}
        className={`sidebar-nav-item ${active ? "sidebar-nav-item-active" : ""} ${collapsed ? "justify-center px-0" : ""}`}
    >
      <span
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-all ${
          active
            ? "bg-[linear-gradient(135deg,#6c5ba4_0%,#2aaad5_55%,#0f848a_100%)] text-white shadow-[0_6px_16px_-4px_rgba(108,91,164,0.45)]"
            : "bg-slate-100 text-slate-500 group-hover:bg-slate-200"
        }`}
      >
        <Icon className="h-4.5 w-4.5 h-[18px] w-[18px]" />
      </span>
      {!collapsed && (
        <span className="min-w-0 flex-1">
          <span className="block truncate">{item.label}</span>
        </span>
      )}
    </Link>
  );
}

function inferRoleFromPath(pathname: string): "manager" | "employee" | "superadmin" | undefined {
  if (pathname.startsWith("/superadmin")) return "superadmin";
  if (
    pathname.startsWith("/manager") ||
    pathname.startsWith("/inbox") ||
    pathname.startsWith("/employees") ||
    pathname.startsWith("/attendance-tracker") ||
    pathname.startsWith("/performance-index") ||
    pathname.startsWith("/eod-summary") ||
    pathname.startsWith("/settings")
  ) return "manager";
  if (pathname.startsWith("/employee") || pathname.startsWith("/attendance") || pathname.startsWith("/leave-requests")) return "employee";
  return undefined;
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isPublicRoute = PUBLIC_ROUTES.has(pathname);
  const { data: session, status } = useSession({ enabled: !isPublicRoute });
  const { snapshot, setSnapshot } = useWorkspaceStore();
  const [collapsed, setCollapsed] = useState(() => {
    if (typeof window === "undefined") {
      return false;
    }

    try {
      return localStorage.getItem(SIDEBAR_KEY) === "true";
    } catch {
      return false;
    }
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);
  const sessionRole = session?.user?.effectiveRole ?? session?.user?.role;
  const role = sessionRole ?? (status === "authenticated" ? inferRoleFromPath(pathname) : undefined);
  const currentUserId = session?.user?.id;
  const currentLocationId = session?.user?.locationId;
  const currentMembershipId = session?.user?.activeMembershipId;
  const hasWorkspaceContext = Boolean(currentLocationId || currentMembershipId);
  const hasActiveMembership = Boolean(session?.user?.activeMembershipId || session?.user?.locationId || session?.user?.organizationId) || role === "superadmin";
  const [sidebarWorkspace, setSidebarWorkspace] = useState<SidebarWorkspace | null>(null);

  const requiresWorkspaceSetup = status === "authenticated" && role !== "superadmin" && !hasActiveMembership;
  const requiresWorkspaceJoin = requiresWorkspaceSetup;

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try { localStorage.setItem(SIDEBAR_KEY, String(next)); } catch { /* ignore */ }
      return next;
    });
  };

  // ── Session lifecycle ──────────────────────────────────────
  // Mark session ready before eviction check so post-login effects cannot race signOut.

  useEffect(() => {
    if (isPublicRoute || status !== "authenticated") return;
    markSessionReady();
    const tabReady = hasTabSessionReady();
    const browserReady = hasBrowserSession();
    if (!tabReady && !browserReady) {
      clearSessionLifecycle();
      void signOut({ redirect: false }).finally(() => {
        router.replace("/login");
        router.refresh();
      });
      return;
    }
    const handlePageHide = () => {
      unregisterSessionTab();
    };
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, [isPublicRoute, router, status]);

  // ── Workspace sync ─────────────────────────────────────────

  useEffect(() => {
    if (isPublicRoute || status !== "authenticated") return;

    if (!hasWorkspaceContext) {
      setSidebarWorkspace(null);
      setSnapshot((current) => {
        const nextJoinedUserIds = currentUserId
          ? current.joinedUserIds.filter((id) => id !== currentUserId)
          : current.joinedUserIds;
        const alreadyReset =
          current.office.name === "" &&
          current.office.address === "" &&
          current.office.region === "" &&
          current.office.inviteCode === "______" &&
          !current.office.onboardingComplete &&
          nextJoinedUserIds.length === current.joinedUserIds.length;
        if (alreadyReset) return current;
        return {
          ...current,
          office: {
            ...current.office,
            name: "",
            address: "",
            region: "",
            inviteCode: "______",
            onboardingComplete: false,
          },
          joinedUserIds: nextJoinedUserIds,
        };
      });
      return;
    }

    let cancelled = false;

    const syncWorkspace = async () => {
      try {
        const workspaceResponse = await fetch("/api/workspaces/current", { cache: "no-store" });
        if (!workspaceResponse.ok) return;
        const data = await workspaceResponse.json();
        if (cancelled || !data.workspace) return;

        setSidebarWorkspace(data.workspace);

        const [attendanceResult, noticesResult, complaintsResult, tasksResult, meetingsResult] = await Promise.allSettled([
          fetch("/api/attendance", { cache: "no-store" }),
          fetch("/api/notices", { cache: "no-store" }),
          fetch("/api/complaints", { cache: "no-store" }),
          fetch("/api/tasks", { cache: "no-store" }),
          fetch("/api/meetings", { cache: "no-store" }),
        ]);

        const attendanceResponse = attendanceResult.status === "fulfilled" ? attendanceResult.value : null;
        const noticesResponse = noticesResult.status === "fulfilled" ? noticesResult.value : null;
        const complaintsResponse = complaintsResult.status === "fulfilled" ? complaintsResult.value : null;
        const tasksResponse = tasksResult.status === "fulfilled" ? tasksResult.value : null;
        const meetingsResponse = meetingsResult.status === "fulfilled" ? meetingsResult.value : null;

        const attendanceData = attendanceResponse?.ok ? await attendanceResponse.json().catch(() => ({ attendance: [] })) : { attendance: [] };
        const noticesData = noticesResponse?.ok ? await noticesResponse.json().catch(() => ({ notices: [] })) : { notices: [] };
        const complaintsData = complaintsResponse?.ok ? await complaintsResponse.json().catch(() => ({ complaints: [] })) : { complaints: [] };
        const tasksData = tasksResponse?.ok ? await tasksResponse.json().catch(() => ({ tasks: [] })) : { tasks: [] };
        const meetingsData = meetingsResponse?.ok ? await meetingsResponse.json().catch(() => ({ meetings: [] })) : { meetings: [] };
        if (cancelled) return;

        setSnapshot((current) => ({
          ...current,
          office: {
            ...current.office,
            name: data.workspace.name,
            address: data.workspace.address,
            region: data.workspace.address,
            timezone: data.workspace.timezone,
            inviteCode: data.workspace.inviteCode,
            capacity: data.workspace.capacity ?? 0,
            onboardingComplete: true,
          },
          settings: {
            officeStartTime: data.workspace.officeStartTime ?? current.settings.officeStartTime,
            officeEndTime: data.workspace.officeEndTime ?? current.settings.officeEndTime,
            lateThresholdMinutes: data.workspace.lateThresholdMinutes ?? current.settings.lateThresholdMinutes,
            weekendDays: Array.isArray(data.workspace.weekendDays) ? data.workspace.weekendDays : current.settings.weekendDays,
            remoteDaysPerWeek: data.workspace.remoteDaysPerWeek ?? current.settings.remoteDaysPerWeek,
            requireManagerApproval: data.workspace.requireManagerApproval ?? current.settings.requireManagerApproval,
            scheduledBreaks: Array.isArray(data.workspace.scheduledBreaks)
              ? data.workspace.scheduledBreaks
              : current.settings.scheduledBreaks,
          },
          joinedUserIds: currentUserId
            ? Array.from(new Set([...current.joinedUserIds, currentUserId]))
            : current.joinedUserIds,
          attendance: Array.isArray(attendanceData.attendance) ? attendanceData.attendance : current.attendance,
          meetings: Array.isArray(meetingsData.meetings) ? meetingsData.meetings : current.meetings,
          tasks: Array.isArray(tasksData.tasks) ? tasksData.tasks : current.tasks,
          complaints: Array.isArray(complaintsData.complaints) ? complaintsData.complaints : current.complaints,
          notices: Array.isArray(noticesData.notices) ? noticesData.notices : current.notices,
        }));
      } catch { return; }
    };

    void syncWorkspace();
    const interval = window.setInterval(() => { void syncWorkspace(); }, 15000);
    return () => { cancelled = true; window.clearInterval(interval); };
  }, [currentLocationId, currentUserId, hasWorkspaceContext, isPublicRoute, setSnapshot, status]);

  useEffect(() => {
    if (!isPublicRoute && (requiresWorkspaceSetup || requiresWorkspaceJoin) && pathname !== "/setup-office") {
      router.replace("/setup-office");
    }
  }, [isPublicRoute, pathname, requiresWorkspaceJoin, requiresWorkspaceSetup, router]);

  // ── Meeting Notifications ───────────────────────────────────

  const prevMeetingsRef = useRef(snapshot.meetings);

  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "default") {
      Notification.requestPermission().catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (isPublicRoute || status !== "authenticated") return;
    
    const prev = prevMeetingsRef.current;
    const curr = snapshot.meetings;

    if (prev.length > 0 && curr.length > prev.length) {
      const newMeetings = curr.filter((m) => !prev.find((p) => p.id === m.id));
      newMeetings.forEach((meeting) => {
        if (meeting.organizerId !== currentUserId) {
          toast.success(`New meeting scheduled by ${meeting.organizerName}`, {
            duration: 6000,
            iconTheme: { primary: '#0ea5e9', secondary: '#fff' },
          });

          if ("Notification" in window && Notification.permission === "granted") {
            try {
              new Notification(`New Meeting: ${meeting.title}`, {
                body: `${meeting.organizerName} scheduled a meeting for ${meeting.startTime}`,
              });
            } catch {
              // ignore
            }
          }
        }
      });
    }
    prevMeetingsRef.current = curr;
  }, [snapshot.meetings, currentUserId, isPublicRoute, status]);

  useEffect(() => {
    if (typeof window === "undefined" || isPublicRoute || !currentUserId || !pathname.startsWith("/announcements") && !pathname.startsWith("/notices")) return;
    markNoticesSeen(snapshot.notices.map((notice) => notice.id), currentUserId);
  }, [currentUserId, isPublicRoute, pathname, snapshot.notices]);

  useEffect(() => {
    if (typeof window === "undefined" || isPublicRoute) {
      return;
    }

    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [isPublicRoute, pathname]);


  useEffect(() => {
    if (isPublicRoute || status !== "authenticated" || !hasActiveMembership) return;
    let cancelled = false;
    const loadNotifications = async () => {
      try {
        const response = await fetch("/api/notifications", { cache: "no-store" });
        if (!response.ok) return;
        const data = await response.json();
        if (!cancelled) setUnreadNotificationCount(Number(data.unreadCount ?? 0));
      } catch {
        return;
      }
    };
    void loadNotifications();
    const interval = window.setInterval(() => { void loadNotifications(); }, 30000);
    return () => { cancelled = true; window.clearInterval(interval); };
  }, [hasActiveMembership, isPublicRoute, status]);

  if (isPublicRoute) return <>{children}</>;

  const hasValidBrowserSession =
    status !== "authenticated" || hasTabSessionReady() || hasBrowserSession();

  if (status === "loading" || !hasValidBrowserSession) {
    return <div className="min-h-screen" style={{ background: "#eeeef7" }} />;
  }

  const currentItem = getNavigationItem(pathname);
  const dashboardNav = getDashboardNavForRole(role, hasActiveMembership);
  const availableNavItems = requiresWorkspaceSetup || requiresWorkspaceJoin
    ? dashboardNav.filter((item) => item.href === "/setup-office" || item.href === "/my-profile")
    : dashboardNav.filter((item) => item.href !== "/setup-office");
  const headerNavItems = availableNavItems.filter((item) => HEADER_NAV_TARGETS.has(item.href));
  const profileItem = availableNavItems.find((item) => item.href === "/my-profile");
  const navItems = availableNavItems.filter((item) => !HEADER_NAV_TARGETS.has(item.href) && item.href !== "/notices" && item.href !== "/announcements" && item.href !== "/my-profile");
  const sidebarGroups = buildSidebarGroups(navItems);
  const workspaceName = sidebarWorkspace?.name || snapshot.office.name || "No workspace yet";
  const workspaceAddress = sidebarWorkspace?.address || snapshot.office.address || "Create a workspace to add address details";
  const workspaceTimezone = sidebarWorkspace?.timezone || snapshot.office.timezone;
  const workspaceInviteCode = sidebarWorkspace?.inviteCode || snapshot.office.inviteCode;
  const accountName = session?.user?.name ?? "Workspace user";
  const hasUnseenNotices =
    typeof window !== "undefined" &&
    !pathname.startsWith("/announcements") && !pathname.startsWith("/notices") &&
    Boolean(currentUserId) &&
    getUnseenNoticeIds(snapshot.notices, currentUserId).length > 0;
  const dashboardHref = getDashboardPathForRole(role, hasActiveMembership);

  const handleLogout = () => {
    clearSessionLifecycle();
    void signOut({ callbackUrl: "/login" });
  };

  return (
    <div className="min-h-screen">
      <div className="mx-auto flex min-h-screen max-w-[1680px]">

        {/* ── Desktop Sidebar ──────────────────────────────── */}
        <aside
          className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r border-white/10 bg-[linear-gradient(180deg,rgba(17,17,34,0.98)_0%,rgba(50,52,103,0.96)_38%,rgba(65,54,99,0.94)_68%,rgba(10,88,92,0.9)_100%)] py-6 backdrop-blur-2xl lg:flex transition-all duration-300 ease-in-out ${
            collapsed ? "w-[80px] px-3" : "w-[268px] px-5"
          }`}
          style={{ boxShadow: "2px 0 30px rgba(30, 41, 59, 0.28)" }}
        >
          {/* Header section */}
          <div className={`relative mb-7 flex items-center ${collapsed ? "justify-center" : ""}`}>
            <BrandMark compact={collapsed} href={dashboardHref} />
          </div>

          <div className={`shrink-0 space-y-5 ${collapsed ? "flex flex-col items-center" : ""}`}>
            {!collapsed && role !== "superadmin" && (
              <div className="rounded-2xl border border-white/10 bg-[linear-gradient(135deg,rgba(255,255,255,0.08)_0%,rgba(170,221,238,0.10)_52%,rgba(255,170,0,0.10)_100%)] px-4 py-4 text-white shadow-[0_20px_44px_-22px_rgba(0,0,0,0.55)] animate-fade-in-up">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-[#d4eef7]/80">Live workspace</p>
                    <h2 className="font-display truncate text-xl tracking-[-0.04em]">{workspaceName}</h2>
                  </div>
                  <button
                    type="button"
                    onClick={toggleCollapsed}
                    title="Collapse sidebar"
                    aria-label="Collapse sidebar"
                    aria-expanded="true"
                    className="group relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/10 text-[#aaddee] shadow-[0_10px_28px_-16px_rgba(0,0,0,0.7)] ring-1 ring-white/10 transition hover:-translate-y-0.5 hover:bg-slate-950 hover:text-[#d4eef7] hover:ring-[#aaddee]/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#aaddee] focus-visible:ring-offset-2 focus-visible:ring-offset-[#2f315c] active:scale-95"
                  >
                    <span className="absolute inset-0 rounded-2xl bg-[#aaddee]/20 opacity-0 blur-sm transition group-hover:opacity-100" />
                    <span className="absolute inset-0 rounded-2xl ring-1 ring-[#aaddee]/25 animate-pulse" />
                    <Waypoints className="relative h-4 w-4 text-[#aaddee]" />
                    <span className="absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full bg-slate-950 text-[#d4eef7] ring-1 ring-white/15 transition group-hover:bg-[#aaddee] group-hover:text-slate-950">
                      <ChevronsLeft className="h-3 w-3" />
                    </span>
                  </button>
                </div>
                <div className="mt-4 space-y-2 text-xs text-slate-300">
                  <div className="flex items-center justify-between gap-2">
                    <span className="shrink-0">Address</span>
                    <span className="min-w-0 truncate text-right font-semibold text-white">{workspaceAddress}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Timezone</span>
                    <span className="font-semibold text-white">{workspaceTimezone}</span>
                  </div>
                  {role !== "employee" && (
                    <div className="flex items-center justify-between">
                      <span>Invite code</span>
                      <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-semibold tracking-[0.22em] text-[#d4eef7]">
                        {workspaceInviteCode}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {collapsed && role !== "superadmin" && (
              <button
                type="button"
                onClick={toggleCollapsed}
                title="Expand sidebar"
                aria-label="Expand sidebar"
                aria-expanded="false"
                className="group relative flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-950 text-[#aaddee] shadow-[0_6px_16px_-4px_rgba(15,23,42,0.6)] ring-1 ring-[#aaddee]/20 transition hover:-translate-y-0.5 hover:bg-white/10 hover:text-[#d4eef7] hover:ring-[#aaddee]/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#aaddee] focus-visible:ring-offset-2 focus-visible:ring-offset-[#252746] active:scale-95"
              >
                <span className="absolute inset-0 rounded-2xl bg-[#aaddee]/20 opacity-0 blur-sm transition group-hover:opacity-100" />
                <span className="absolute inset-0 rounded-2xl ring-1 ring-[#aaddee]/25 animate-pulse" />
                <Waypoints className="relative h-4 w-4 text-[#aaddee]" />
                <span className="absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full bg-[#aaddee] text-slate-950 ring-1 ring-white/15 transition group-hover:bg-white">
                  <ChevronsRight className="h-3 w-3" />
                </span>
              </button>
            )}
          </div>

          {/* Nav items */}
          <nav className="mt-6 min-h-0 flex-1 space-y-5 overflow-y-auto pr-1">
            {sidebarGroups.map((group) => (
              <div key={group.label} className="space-y-1.5">
                {!collapsed && (
                  <p className="px-3 text-[10px] font-bold uppercase tracking-[0.24em] text-[#d4eef7]/45">{group.label}</p>
                )}
                {group.items.map((item) => (
                  <SidebarNavItem
                    key={item.href}
                    item={item}
                    active={matchesPath(pathname, item.href)}
                    collapsed={collapsed}
                  />
                ))}
              </div>
            ))}
          </nav>

          {/* Bottom section (cleans up icons here) */}
          <div className="shrink-0 space-y-2 border-t border-white/10 pt-4">
            {!collapsed && (
              <div className="rounded-xl border border-white/10 bg-white/6 px-3 py-3 backdrop-blur-md">
                <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-[#d4eef7]/55">Signed in as</p>
                <p className="mt-0.5 truncate text-sm font-semibold text-white/88">{accountName}</p>
              </div>
            )}

            {profileItem && (
              <SidebarNavItem
                item={profileItem}
                active={matchesPath(pathname, profileItem.href)}
                collapsed={collapsed}
              />
            )}

            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              className={`sidebar-nav-item w-full text-white/72 hover:text-white ${collapsed ? "justify-center" : ""}`}
            >
              <LogOut className="h-4 w-4 shrink-0" />
              {!collapsed && <span className="truncate text-sm">Sign out</span>}
            </button>
          </div>
        </aside>

        {/* ── Main content area ────────────────────────────── */}
        <div className="flex min-w-0 flex-1 flex-col">

          {/* Top header bar */}
          <header className="sticky top-0 z-40 border-b border-white/10 bg-[linear-gradient(90deg,rgba(50,52,103,0.97)_0%,rgba(65,54,99,0.95)_52%,rgba(10,88,92,0.92)_100%)] backdrop-blur-2xl" style={{ boxShadow: "0 12px 28px -18px rgba(50, 52, 103, 0.65)" }}>
            <div className="flex items-center gap-3 px-4 py-4 sm:px-6 lg:gap-4 lg:px-8">

              {/* Mobile: Drawer Trigger + logo */}
              <div className="flex shrink-0 items-center gap-3 lg:hidden">
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  className="grid h-10 w-10 place-items-center rounded-xl border border-white/12 bg-white/8 text-white active:scale-95 transition-transform"
                  aria-label="Open menu"
                >
                  <Menu className="h-5 w-5" />
                </button>
                <BrandMark compact href={dashboardHref} />
              </div>

              {/* Desktop: page title */}
              <div className="hidden min-w-0 shrink-0 lg:block">
                <p className="text-[10px] font-bold uppercase tracking-[0.32em] text-[#d4eef7]/85">
                  {requiresWorkspaceSetup || requiresWorkspaceJoin ? "Workspace setup required" : "Live operations"}
                </p>
                <div className="mt-1 flex items-center gap-3">
                  <h1 className="font-display text-2xl tracking-[-0.05em] text-white">
                    {currentItem?.label ?? "Office Ledger"}
                  </h1>
                </div>
              </div>

              {headerNavItems.length > 0 && (
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div className="hidden h-10 w-px shrink-0 bg-white/14 lg:block" aria-hidden="true" />
                  <nav className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto no-scrollbar">
                  {headerNavItems.map((item) => {
                    const active = matchesPath(pathname, item.href);
                    const Icon = item.icon;

                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        className={`sidebar-nav-item shrink-0 whitespace-nowrap ${
                          active
                            ? "sidebar-nav-item-active"
                            : ""
                        }`}
                      >
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-all ${
                            active
                              ? "bg-[linear-gradient(135deg,#6c5ba4_0%,#2aaad5_55%,#0f848a_100%)] text-white shadow-[0_6px_16px_-4px_rgba(108,91,164,0.45)]"
                              : "bg-white/8 text-[#d4eef7]/80"
                          }`}
                        >
                          <Icon className="h-[18px] w-[18px]" />
                        </span>
                        <span>{item.label}</span>
                      </Link>
                    );
                  })}
                  </nav>
                </div>
              )}

              {/* Right actions */}
              <div className="flex shrink-0 items-center gap-2">
                {hasUnseenNotices && (
                  <Link
                    href="/notifications"
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white ring-1 ring-white/12 transition hover:bg-white/16"
                    aria-label="New announcements"
                  >
                    <span className="h-2 w-2 rounded-full bg-[#ffcf00] animate-pulse" />
                  </Link>
                )}
                <Link
                  href="/notifications"
                  className="hidden items-center gap-2 rounded-full border border-white/12 bg-white/8 px-4 py-2 text-sm font-semibold text-white backdrop-blur-sm shadow-sm transition hover:bg-white/16 hover:text-white lg:inline-flex relative"
                  aria-label="Notifications"
                >
                  <span className="relative">
                    <Flag className="h-4 w-4" />
                    {unreadNotificationCount > 0 && <span className="absolute -top-2 -right-2 grid h-5 min-w-5 place-items-center rounded-full bg-[#ffcf00] px-1 text-[10px] font-bold text-slate-950">{unreadNotificationCount}</span>}
                  </span>
                  <span>Updates</span>
                </Link>
                <Link
                  href="/announcements"
                  className="hidden items-center gap-2 rounded-full border border-white/12 bg-white/8 px-4 py-2 text-sm font-semibold text-white backdrop-blur-sm shadow-sm transition hover:bg-white/16 hover:text-white lg:inline-flex relative"
                  aria-label="Announcements"
                >
                  <span className="relative">
                    <Flag className="h-4 w-4" />
                    {hasUnseenNotices && <span className="absolute -top-1 -right-1 h-2 w-2 rounded-full bg-[#ffcf00] animate-pulse" />}
                  </span>
                  <span>Announcements</span>
                </Link>
              </div>
            </div>
          </header>

          {/* Page content */}
          <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:pb-10">
            {children}
          </main>
        </div>
      </div>

      {/* ── Mobile Sidebar Drawer ────────────────────────── */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity"
            onClick={() => setMobileMenuOpen(false)}
          />

          {/* Sidebar */}
          <aside className="absolute bottom-0 left-0 top-0 flex w-[280px] flex-col overflow-hidden border-r border-white/10 bg-[linear-gradient(180deg,rgba(17,17,34,0.98)_0%,rgba(50,52,103,0.96)_38%,rgba(65,54,99,0.94)_68%,rgba(10,88,92,0.9)_100%)] p-6 shadow-2xl animate-slide-right">
            <div className="mb-8 flex items-center justify-between">
              <BrandMark href={dashboardHref} />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="grid h-10 w-10 place-items-center rounded-xl border border-white/10 bg-white/8 text-[#d4eef7]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="min-h-0 flex-1 space-y-5 overflow-y-auto pr-1">
              {sidebarGroups.map((group) => (
                <div key={group.label} className="space-y-1.5">
                  <p className="px-3 text-[10px] font-bold uppercase tracking-[0.24em] text-[#d4eef7]/45">{group.label}</p>
                  {group.items.map((item) => (
                    <SidebarNavItem
                      key={item.href}
                      item={item}
                      active={matchesPath(pathname, item.href)}
                      collapsed={false}
                      onClick={() => setMobileMenuOpen(false)}
                    />
                  ))}
                </div>
              ))}
            </nav>

            <div className="mt-auto border-t border-white/10 pt-6">
              {profileItem && (
                <div className="mb-3">
                  <SidebarNavItem
                    item={profileItem}
                    active={matchesPath(pathname, profileItem.href)}
                    collapsed={false}
                    onClick={() => setMobileMenuOpen(false)}
                  />
                </div>
              )}
              <div className="mb-4 rounded-xl bg-white/6 px-4 py-3">
                <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-[#d4eef7]/55">Account</p>
                <p className="mt-0.5 truncate font-semibold text-white/88">{accountName}</p>
              </div>
              <button
                onClick={handleLogout}
                className="flex w-full items-center gap-3 rounded-xl px-4 py-3 font-semibold text-rose-200 transition active:bg-white/8"
              >
                <LogOut className="h-5 w-5" />
                Sign out
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
