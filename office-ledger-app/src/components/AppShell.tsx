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
import { BrandMark } from "@/components/app/brand-mark";
import toast from "react-hot-toast";

const SIDEBAR_KEY = "ol-sidebar-collapsed";
const HEADER_NAV_TARGETS = new Set(["/attendance-tracker"]);
const WORKSPACE_SYNC_INTERVAL_MS = 60000;
const WORKSPACE_SYNC_MIN_AGE_MS = 12000;

let workspaceSyncInFlight: Promise<void> | null = null;
let lastWorkspaceSyncAt = 0;

function matchesPath(currentPath: string, href: string) {
  if (href === "/") {
    return currentPath === "/";
  }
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
      className={`flex items-center gap-4 rounded-[8px] transition-all ${
        collapsed ? "justify-center px-3 py-4" : "px-6 py-4"
      } ${active ? "bg-[#10c6a8]" : "hover:bg-[#10c6a8]/10"}`}
    >
      <span className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center transition-all ${active ? "text-[#004b3e]" : "text-[#3c4a45]"}`}>
        <Icon className="h-[18px] w-[18px]" />
      </span>
      {!collapsed && (
        <span className={`block truncate text-[14px] font-normal leading-[20px] ${active ? "text-[#004b3e]" : "text-[#3c4a45]"}`}>
          {item.label}
        </span>
      )}
    </Link>
  );
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session, status } = useSession();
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
  const [sessionLifecycleAccepted, setSessionLifecycleAccepted] = useState(false);
  const isPublicRoute = PUBLIC_ROUTES.has(pathname);
  const role = session?.user?.effectiveRole ?? session?.user?.role;
  const hasActiveMembership = Boolean(session?.user?.activeMembershipId) || role === "superadmin";
  const currentUserId = session?.user?.appUserId ?? session?.user?.id;
  const currentLocationId = session?.user?.locationId;
  const currentMembershipId = session?.user?.activeMembershipId;
  const hasWorkspaceContext = Boolean(currentLocationId || currentMembershipId);

  const requiresWorkspaceSetup = status === "authenticated" && role !== "superadmin" && !hasActiveMembership;
  const requiresWorkspaceJoin = requiresWorkspaceSetup;
  const hasAcceptedSession =
    status !== "authenticated" || sessionLifecycleAccepted || hasTabSessionReady();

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
    if (isPublicRoute || status !== "authenticated" || !hasAcceptedSession) return;

    if (!hasWorkspaceContext) {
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

    const syncWorkspace = async (force = false) => {
      if (!force && Date.now() - lastWorkspaceSyncAt < WORKSPACE_SYNC_MIN_AGE_MS) {
        return;
      }

      if (workspaceSyncInFlight) {
        await workspaceSyncInFlight;
        return;
      }

      workspaceSyncInFlight = (async () => {
        try {
          const workspaceResponse = await fetch("/api/workspaces/current", { cache: "no-store" });
          if (!workspaceResponse.ok) return;
          const data = await workspaceResponse.json();
          if (cancelled || !data.workspace) return;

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
              scheduledBreaks: Array.isArray(data.workspace.scheduledBreaks) ? data.workspace.scheduledBreaks : current.settings.scheduledBreaks,
            },
            joinedUserIds: currentUserId ? Array.from(new Set([...current.joinedUserIds, currentUserId])) : current.joinedUserIds,
          }));

          const [attendanceResult, noticesResult, complaintsResult, tasksResult, meetingsResult] = await Promise.allSettled([
            fetch("/api/attendance", { cache: "no-store" }).then((response) => response.ok ? response.json() : { attendance: [] }),
            fetch("/api/notices", { cache: "no-store" }).then((response) => response.ok ? response.json() : { notices: [] }),
            fetch("/api/complaints", { cache: "no-store" }).then((response) => response.ok ? response.json() : { complaints: [] }),
            fetch("/api/tasks", { cache: "no-store" }).then((response) => response.ok ? response.json() : { tasks: [] }),
            fetch("/api/meetings", { cache: "no-store" }).then((response) => response.ok ? response.json() : { meetings: [] }),
          ]);

          if (cancelled) return;

          const attendanceData = attendanceResult.status === "fulfilled" ? attendanceResult.value : { attendance: [] };
          const noticesData = noticesResult.status === "fulfilled" ? noticesResult.value : { notices: [] };
          const complaintsData = complaintsResult.status === "fulfilled" ? complaintsResult.value : { complaints: [] };
          const tasksData = tasksResult.status === "fulfilled" ? tasksResult.value : { tasks: [] };
          const meetingsData = meetingsResult.status === "fulfilled" ? meetingsResult.value : { meetings: [] };

          setSnapshot((current) => ({
            ...current,
            attendance: Array.isArray(attendanceData.attendance) ? attendanceData.attendance : current.attendance,
            meetings: Array.isArray(meetingsData.meetings) ? meetingsData.meetings : current.meetings,
            tasks: Array.isArray(tasksData.tasks) ? tasksData.tasks : current.tasks,
            complaints: Array.isArray(complaintsData.complaints) ? complaintsData.complaints : current.complaints,
            notices: Array.isArray(noticesData.notices) ? noticesData.notices : current.notices,
          }));
          lastWorkspaceSyncAt = Date.now();
        } catch { return; }
      })();

      try {
        await workspaceSyncInFlight;
      } finally {
        workspaceSyncInFlight = null;
      }
    };

    void syncWorkspace(true);
    const interval = window.setInterval(() => { void syncWorkspace(); }, WORKSPACE_SYNC_INTERVAL_MS);
    return () => { cancelled = true; window.clearInterval(interval); };
  }, [currentLocationId, currentUserId, hasAcceptedSession, hasWorkspaceContext, isPublicRoute, setSnapshot, status]);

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
    if (isPublicRoute || status !== "authenticated" || !hasAcceptedSession) return;
    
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
  }, [snapshot.meetings, currentUserId, hasAcceptedSession, isPublicRoute, status]);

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
    if (isPublicRoute || status !== "authenticated" || !hasActiveMembership || !hasAcceptedSession) return;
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
  }, [hasAcceptedSession, hasActiveMembership, isPublicRoute, status]);

  if (isPublicRoute) return <>{children}</>;

  if (status === "loading" || !hasAcceptedSession || (status === "authenticated" && hasActiveMembership && !role)) {
    return <div className="min-h-screen bg-transparent" />;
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
  const workspaceName = snapshot.office.name || "No workspace yet";
  const workspaceAddress = snapshot.office.address || "Create a workspace to add address details";
  const accountName = session?.user?.name ?? "Workspace user";
  const hasUnseenNotices =
    typeof window !== "undefined" &&
    !pathname.startsWith("/announcements") && !pathname.startsWith("/notices") &&
    Boolean(currentUserId) &&
    getUnseenNoticeIds(snapshot.notices, currentUserId).length > 0;
  const dashboardHref = getDashboardPathForRole(role, hasActiveMembership);

  const handleLogout = () => {
    clearSessionLifecycle();
    clearSeenNoticeIds(currentUserId);
    resetWorkspaceSnapshot();
    void signOut({ callbackUrl: "/login" });
  };

  return (
    <div className="min-h-screen bg-transparent">
      <div className="mx-auto flex min-h-screen max-w-[1680px]">

        {/* ── Desktop Sidebar ──────────────────────────────── */}
        <aside
          className={`sticky top-0 hidden h-screen shrink-0 flex-col overflow-hidden py-8 lg:flex transition-all duration-300 ease-in-out ${
            collapsed ? "w-[72px]" : "w-[280px]"
          }`}
          style={{
            background: "rgba(215,239,235,0.61)",
            boxShadow: "0px 1px 2px 0px rgba(0,0,0,0.05), inset 0px 4px 4px 0px rgba(0,0,0,0.25)",
          }}
        >
          {/* Logo with toggle button */}
          <div className={`mb-8 flex items-start gap-4 px-6 ${collapsed ? "justify-center px-3" : ""}`}>
            
            <button
              type="button"
              onClick={toggleCollapsed}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="group relative flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-[8px] bg-[#10c6a8] shadow-sm transition-all duration-200 hover:scale-[1.05] hover:bg-[#0da990] hover:shadow-md focus:outline-none"
            >
              <Waypoints className="h-[18px] w-[18px] text-[#004b3e] transition-transform duration-300 group-hover:rotate-12" />
              
              <div className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-[6px] border border-[#bbcac4] bg-white/90 text-[#3c4a45] shadow-sm transition-transform duration-200 group-hover:scale-110">
                {collapsed ? <ChevronsRight className="h-3 w-3" /> : <ChevronsLeft className="h-3 w-3" />}
              </div>
            </button>

            {!collapsed && (
              <Link href="/" className="group block transition-opacity hover:opacity-80">
                <p className="text-[24px] font-semibold leading-[30px] text-[#10c6a8] transition-colors group-hover:text-[#0da990]" style={{ fontFamily: "Inter, sans-serif" }}>Office Ledger</p>
                <p className="text-[12px] font-medium tracking-[0.5px] text-[#3c4a45]">
                  {workspaceName !== "No workspace yet" ? workspaceName : "Multi-Office Ops"}
                </p>
              </Link>
            )}
          </div>

          {/* Nav items */}
          <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto px-4">
            {sidebarGroups.map((group) => (
              <div key={group.label} className="mb-4 space-y-1">
                {!collapsed && (
                  <p className="px-6 pb-1 text-[10px] font-bold uppercase tracking-[0.4em] text-[#3c4a45]/50">{group.label}</p>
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

          {/* Bottom: profile + sign out */}
          <div className="shrink-0 border-t border-[#bbcac4] px-4 pt-6">
            {!collapsed && (
              <div className="mb-3 px-6">
                <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-[#3c4a45]/60">Signed in as</p>
                <p className="mt-0.5 truncate text-[14px] font-semibold text-[#1a1c1c]">{accountName}</p>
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
              className={`mt-1 flex w-full items-center gap-4 rounded-[8px] px-6 py-4 text-[14px] text-[#3c4a45] transition hover:bg-[#10c6a8]/10 ${collapsed ? "justify-center px-3" : ""}`}
            >
              <LogOut className="h-[18px] w-[18px] shrink-0" />
              {!collapsed && <span>Sign out</span>}
            </button>
          </div>
        </aside>

        {/* ── Main content area ────────────────────────────── */}
        <div className="flex min-w-0 flex-1 flex-col">

          {/* Top header bar */}
          <header className="sticky top-0 z-40 h-[64px] border-b border-[#e5e7eb]" style={{ background: "rgba(255,255,255,0.8)", backdropFilter: "blur(6px)", boxShadow: "0px 1px 2px 0px rgba(0,0,0,0.05)" }}>
            <div className="flex h-full items-center justify-between px-8">

              {/* Left: mobile menu + search */}
              <div className="flex flex-1 items-center gap-4">
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full p-2 text-[#3c4a45] transition hover:bg-[#eaeaea] lg:hidden"
                  aria-label="Open menu"
                >
                  <Menu className="h-5 w-5" />
                </button>
                {/* Search bar */}
                <div className="relative hidden max-w-[448px] flex-1 lg:block">
                  <div className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#3c4a45]">
                    <svg className="h-[18px] w-[18px]" fill="none" viewBox="0 0 18 18"><path d="M15.75 15.75L11.25 11.25M12.75 7.5C12.75 10.3995 10.3995 12.75 7.5 12.75C4.60051 12.75 2.25 10.3995 2.25 7.5C2.25 4.60051 4.60051 2.25 7.5 2.25C10.3995 2.25 12.75 4.60051 12.75 7.5Z" stroke="#3C4A45" strokeLinecap="round" strokeWidth="1.5"/></svg>
                  </div>
                  <input
                    type="search"
                    placeholder="Search tasks, people or documents..."
                    className="h-[40px] w-full rounded-[8px] bg-[#eaeaea] pl-10 pr-4 text-[14px] text-[#3c4a45] placeholder-[#6b7280] outline-none focus:ring-2 focus:ring-[#10c6a8]/40"
                  />
                </div>
              </div>

              {/* Right: actions + profile */}
              <div className="flex shrink-0 items-center gap-2">
                {/* Notifications */}
                <Link
                  href="/notifications"
                  className="relative flex h-9 w-9 items-center justify-center rounded-full p-2 text-[#3c4a45] transition hover:bg-[#eaeaea]"
                  aria-label="Updates"
                >
                  <svg className="h-5 w-4" fill="none" viewBox="0 0 20 16"><path d="M1 4L10 10L19 4M1 2H19V14H1V2Z" stroke="#3C4A45" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5"/></svg>
                  {unreadNotificationCount > 0 && <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-[#ba1a1a] px-1 text-[10px] font-bold text-white">{unreadNotificationCount}</span>}
                </Link>
                {/* Announcements */}
                <Link
                  href="/announcements"
                  className="relative flex h-9 w-9 items-center justify-center rounded-full p-2 text-[#3c4a45] transition hover:bg-[#eaeaea]"
                  aria-label="Announcements"
                >
                  <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 24 24"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.26 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/></svg>
                  {hasUnseenNotices && <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full bg-[#ba1a1a] animate-pulse" />}
                </Link>

                {/* Profile Link */}
                <Link href="/my-profile" className="group ml-4 flex items-center gap-3 border-l border-[#bbcac4] pl-6 transition-all hover:opacity-80">
                  <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-full border-2 border-[#05c4a6] bg-[#d7efeb] transition-transform group-hover:scale-105">
                    <span className="flex h-full w-full items-center justify-center text-[14px] font-bold text-[#004b3e]">{accountName[0]?.toUpperCase()}</span>
                  </div>
                  <div className="hidden lg:block">
                    <p className="text-[14px] font-semibold leading-[17.5px] text-[#1a1c1c] transition-colors group-hover:text-[#10c6a8]">{accountName}</p>
                    <p className="text-[12px] font-medium tracking-[0.5px] text-[#3c4a45]">{role === "manager" ? "Manager" : role === "employee" ? "Employee" : "Admin"}</p>
                  </div>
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
          <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={() => setMobileMenuOpen(false)} />
          <aside className="absolute bottom-0 left-0 top-0 flex w-[280px] flex-col overflow-hidden py-8 shadow-2xl" style={{ background: "rgba(215,239,235,0.97)" }}>
            <div className="mb-8 flex items-center justify-between px-6">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-[8px] bg-[#10c6a8]">
                  <Waypoints className="h-[18px] w-[18px] text-[#004b3e]" />
                </div>
                <Link href="/" onClick={() => setMobileMenuOpen(false)}>
                  <p className="text-[20px] font-semibold text-[#10c6a8]">Office Ledger</p>
                </Link>
              </div>
              <button type="button" onClick={() => setMobileMenuOpen(false)} className="grid h-8 w-8 place-items-center rounded-[8px] border border-[#bbcac4] text-[#3c4a45]">
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto px-4">
              {sidebarGroups.map((group) => (
                <div key={group.label} className="mb-4 space-y-1">
                  <p className="px-6 pb-1 text-[10px] font-bold uppercase tracking-[0.4em] text-[#3c4a45]/50">{group.label}</p>
                  {group.items.map((item) => (
                    <SidebarNavItem key={item.href} item={item} active={matchesPath(pathname, item.href)} collapsed={false} onClick={() => setMobileMenuOpen(false)} />
                  ))}
                </div>
              ))}
            </nav>
            <div className="mt-auto border-t border-[#bbcac4] px-4 pt-6">
              <div className="mb-3 px-6">
                <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-[#3c4a45]/60">Signed in as</p>
                <p className="mt-0.5 truncate text-[14px] font-semibold text-[#1a1c1c]">{accountName}</p>
              </div>
              {profileItem && <SidebarNavItem item={profileItem} active={matchesPath(pathname, profileItem.href)} collapsed={false} onClick={() => setMobileMenuOpen(false)} />}
              <button onClick={handleLogout} className="mt-1 flex w-full items-center gap-4 rounded-[8px] px-6 py-4 text-[14px] text-[#3c4a45] transition hover:bg-[#10c6a8]/10">
                <LogOut className="h-[18px] w-[18px]" />
                <span>Sign out</span>
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
