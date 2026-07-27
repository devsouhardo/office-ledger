"use client";

import {
  AlertTriangle,
  Bell,
  BellRing,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Expand,
  LogOut,
  Megaphone,
  Menu,
  RefreshCw,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { BrandMark } from "@/components/app/brand-mark";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  getDashboardNavForRole,
  getDashboardPathForRole,
  getNavigationItem,
  PUBLIC_ROUTES,
} from "@/lib/navigation";
import { clearSeenNoticeIds, getUnseenNoticeIds, markNoticesSeen } from "@/lib/notice-read-state";
import {
  clearSessionLifecycle,
  hasTabSessionReady,
  isLoginPending,
  isPageReload,
  markSessionReady,
  unregisterSessionTab,
} from "@/lib/session-lifecycle";
import { signOut, useAppSession as useSession } from "@/lib/use-app-session";
import { useRealtimeSync } from "@/lib/use-realtime-sync";
import { cn } from "@/lib/utils";
import { resetWorkspaceSnapshot, useWorkspaceStore } from "@/lib/workspace-store";

const SIDEBAR_KEY = "ol-sidebar-collapsed";
const HEADER_NAV_TARGETS = new Set(["/attendance-tracker"]);
const UNPAID_OWNER_ROUTES = new Set(["/billing", "/my-profile", "/setup-office"]);
const UNPAID_MEMBER_ROUTES = new Set(["/my-profile"]);
const WORKSPACE_SYNC_INTERVAL_MS = 300000;
const WORKSPACE_SYNC_MIN_AGE_MS = 12000;

let workspaceSyncInFlight: Promise<void> | null = null;
let lastWorkspaceSyncAt = 0;

function matchesPath(currentPath: string, href: string) {
  if (href === "/") return currentPath === "/";
  if (href === "/superadmin") return currentPath === "/superadmin";
  return currentPath.startsWith(href);
}

function formatNoticeTimestamp(value?: string) {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

type ShellNavItem = { href: string; label: string; description?: string; icon: React.ElementType };
type HeaderNotificationItem = {
  id: string;
  title: string;
  message: string;
  href?: string | null;
  status: "unread" | "read";
  sourceType: string;
  sourceId?: string | null;
  createdAt: string;
};
export type BillingAccessState = {
  status: string;
  effectiveStatus?: string;
  isActive: boolean;
  canManageBilling: boolean;
  platformStatus?: string;
  currentPeriodEnd?: string | null;
};

const HEADER_ICON_BUTTON_CLASS =
  "tap-target relative flex h-8 w-8 items-center justify-center rounded-md transition-all duration-150";
const HEADER_DROPDOWN_PANEL_CLASS =
  "animate-fade-in-down absolute right-0 top-10 z-50 w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-[var(--color-border)] bg-[var(--color-card)] shadow-[0_18px_45px_rgba(1,20,35,0.16)]";
const HEADER_DROPDOWN_HEAD_CLASS =
  "flex items-center justify-between border-b border-[var(--color-border)] px-4 py-3";
const HEADER_DROPDOWN_BODY_CLASS = "max-h-[24rem] overflow-y-auto p-2";
const HEADER_DROPDOWN_EMPTY_CLASS =
  "rounded-lg border border-dashed border-[var(--color-border)] bg-[var(--color-muted)]/20 px-4 py-6 text-center";
const HEADER_DROPDOWN_CARD_CLASS = "rounded-lg border px-3 py-3 transition-colors";

function buildSidebarGroups(items: ShellNavItem[]) {
  const order = [
    {
      label: "Main",
      hrefs: [
        "/manager-dashboard",
        "/employee-dashboard",
        "/superadmin",
        "/setup-office",
        "/inbox",
        "/employees",
      ],
    },
    {
      label: "Platform",
      hrefs: ["/superadmin/organizations"],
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
      hrefs: ["/announcements", "/complaints", "/settings", "/billing"],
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
      aria-label={collapsed ? item.label : undefined}
      className={cn(
        "flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-sm transition-all duration-150",
        collapsed ? "justify-center px-0" : "",
        active
          ? "bg-[var(--color-sidebar-active)] text-[var(--color-sidebar-active-foreground)] font-semibold shadow-sm"
          : "text-[var(--color-sidebar-foreground)] hover:bg-[var(--color-sidebar-hover)] hover:text-[var(--color-sidebar-foreground)]",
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
      <div
        className={cn(
          "flex h-14 shrink-0 items-center border-b border-[var(--color-sidebar-border)]",
          collapsed ? "justify-center px-0" : "px-4",
        )}
      >
        {collapsed ? (
          <BrandMark compact href={dashboardHref} />
        ) : (
          <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
            <BrandMark href={dashboardHref} />
            <Button
              variant="ghost"
              size="icon"
              className="hidden h-7 w-7 shrink-0 text-[var(--color-sidebar-foreground-muted)] hover:bg-[var(--color-sidebar-hover)] hover:text-[var(--color-sidebar-foreground)] lg:flex"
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
            className="absolute -right-3 top-3.5 hidden h-6 w-6 rounded-full border border-[var(--color-sidebar-border)] bg-[var(--color-card)] text-[var(--color-office-navy)] shadow-sm lg:flex"
            onClick={onToggleCollapsed}
            aria-label="Expand sidebar"
          >
            <ChevronRight className="h-3 w-3" />
          </Button>
        )}
      </div>

      {/* Workspace name — hidden when it only echoes the brand mark */}
      {!collapsed && workspaceName ? (
        <div className="border-b border-[var(--color-sidebar-border)] px-4 py-2.5">
          <p className="truncate text-xs font-medium text-[var(--color-sidebar-foreground-muted)]">
            {workspaceName}
          </p>
        </div>
      ) : null}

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
      <div
        className={cn(
          "shrink-0 border-t border-[var(--color-sidebar-border)] py-3",
          collapsed ? "px-2" : "px-3",
        )}
      >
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
              <p className="truncate text-xs font-medium text-[var(--color-sidebar-foreground)]">
                {accountName}
              </p>
              <p className="truncate text-[10px] text-[var(--color-sidebar-foreground-muted)]">
                {roleLabel}
              </p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 shrink-0 text-[var(--color-sidebar-foreground-muted)] hover:bg-[var(--color-sidebar-hover)] hover:text-[var(--color-sidebar-foreground)]"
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
                type="button"
                onClick={onLogout}
                aria-label="Sign out"
                className="flex h-8 w-full items-center justify-center rounded-md text-[var(--color-sidebar-foreground)] transition-colors hover:bg-[var(--color-sidebar-hover)] hover:text-[var(--color-sidebar-foreground)]"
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

/**
 * Accessibility for the header popovers: dismiss on outside-click, close on
 * Escape and return focus to the trigger, move focus into the panel on open,
 * and trap Tab within the panel so keyboard users can't tab out behind it.
 */
function useHeaderDropdownA11y(
  open: boolean,
  setOpen: (open: boolean) => void,
  containerRef: React.RefObject<HTMLDivElement | null>,
  panelRef: React.RefObject<HTMLDivElement | null>,
  triggerRef: React.RefObject<HTMLButtonElement | null>,
) {
  useEffect(() => {
    if (!open) return;

    const focusables = () =>
      Array.from(
        panelRef.current?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), textarea, select, [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      );

    // Move focus into the panel once it has rendered.
    const focusTimer = window.setTimeout(() => {
      (focusables()[0] ?? panelRef.current)?.focus();
    }, 0);

    const handlePointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusables();
      const active = document.activeElement as HTMLElement | null;
      if (items.length === 0) {
        event.preventDefault();
        panelRef.current?.focus();
        return;
      }
      if (!panelRef.current?.contains(active)) {
        event.preventDefault();
        items[0].focus();
        return;
      }
      const index = items.indexOf(active as HTMLElement);
      if (event.shiftKey && index <= 0) {
        event.preventDefault();
        items[items.length - 1].focus();
      } else if (!event.shiftKey && index === items.length - 1) {
        event.preventDefault();
        items[0].focus();
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [open, setOpen, containerRef, panelRef, triggerRef]);
}

export default function AppShell({
  children,
  initialBillingAccess = null,
}: {
  children: React.ReactNode;
  initialBillingAccess?: BillingAccessState | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session, status } = useSession();
  const { snapshot, setSnapshot } = useWorkspaceStore();
  const [collapsed, setCollapsed] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return localStorage.getItem(SIDEBAR_KEY) === "true";
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notificationDropdownOpen, setNotificationDropdownOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [headerNotifications, setHeaderNotifications] = useState<HeaderNotificationItem[]>([]);
  const [headerNotificationsLoading, setHeaderNotificationsLoading] = useState(false);
  const [headerNotificationsError, setHeaderNotificationsError] = useState(false);
  const [noticeDropdownOpen, setNoticeDropdownOpen] = useState(false);
  const [sessionLifecycleAccepted, setSessionLifecycleAccepted] = useState(false);
  const [syncError, setSyncError] = useState(false);
  const [billingAccess, setBillingAccess] = useState<BillingAccessState | null>(
    initialBillingAccess,
  );
  const [billingAccessLoading, setBillingAccessLoading] = useState(false);
  // Server-rendered billing access for this page load; consumed once so the gate does
  // not spend a round trip re-asking for what the layout already resolved.
  const pendingBillingAccessRef = useRef(initialBillingAccess);
  const notificationDropdownRef = useRef<HTMLDivElement>(null);
  const noticeDropdownRef = useRef<HTMLDivElement>(null);
  const notificationTriggerRef = useRef<HTMLButtonElement>(null);
  const noticeTriggerRef = useRef<HTMLButtonElement>(null);
  const notificationPanelRef = useRef<HTMLDivElement>(null);
  const noticePanelRef = useRef<HTMLDivElement>(null);
  const syncWorkspaceRef = useRef<((force?: boolean) => void) | null>(null);
  const isSuperadminLoginRoute = pathname === "/superadmin/login";
  const isPublicRoute = PUBLIC_ROUTES.has(pathname) || isSuperadminLoginRoute;
  const isSuperadminRoute =
    !isSuperadminLoginRoute && (pathname === "/superadmin" || pathname.startsWith("/superadmin/"));
  const role =
    session?.user?.effectiveRole ??
    session?.user?.role ??
    (isSuperadminRoute ? "superadmin" : undefined);
  const isOwner = Boolean(
    session?.user?.isSupermanager || session?.user?.systemRole === "superadmin",
  );
  const hasActiveMembership = Boolean(session?.user?.activeMembershipId) || role === "superadmin";
  const currentUserId = session?.user?.appUserId ?? session?.user?.id;
  const currentLocationId = session?.user?.locationId;
  const currentMembershipId = session?.user?.activeMembershipId;
  const hasWorkspaceContext = Boolean(currentLocationId || currentMembershipId);
  const requiresWorkspaceSetup =
    status === "authenticated" && role !== "superadmin" && !hasActiveMembership;
  // The shell reads sessionStorage/localStorage while rendering, which the server
  // cannot see. Now that the layout hands down a session, the server would render the
  // signed-in shell and the first client render would disagree with it — so hold the
  // skeleton for one render and let the effects below settle the client-only state.
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  const hasAcceptedSession =
    status !== "authenticated" || sessionLifecycleAccepted || hasTabSessionReady();
  const requiresBillingGate =
    status === "authenticated" && role !== "superadmin" && hasActiveMembership;
  const platformSuspended =
    billingAccess?.platformStatus === "suspended" || billingAccess?.effectiveStatus === "suspended";
  const billingLocked = requiresBillingGate && billingAccess ? !billingAccess.isActive : false;
  const unpaidAllowedRoutes = isOwner ? UNPAID_OWNER_ROUTES : UNPAID_MEMBER_ROUTES;
  const lockedAllowedRoutes = platformSuspended ? UNPAID_MEMBER_ROUTES : unpaidAllowedRoutes;
  const unpaidRouteAllowed = Array.from(lockedAllowedRoutes).some(
    (href) => pathname === href || pathname.startsWith(`${href}/`),
  );

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_KEY, String(next));
      } catch {
        /* ignore */
      }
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

  useEffect(() => {
    if (!requiresBillingGate || !hasAcceptedSession) {
      setBillingAccess(null);
      setBillingAccessLoading(false);
      return;
    }

    const seeded = pendingBillingAccessRef.current;
    if (seeded) {
      pendingBillingAccessRef.current = null;
      setBillingAccess(seeded);
      setBillingAccessLoading(false);
      return;
    }

    let cancelled = false;
    setBillingAccessLoading(true);
    void (async () => {
      try {
        const response = await fetch("/api/billing/access", { cache: "no-store" });
        const data = await response.json().catch(() => null);
        if (!cancelled)
          setBillingAccess(
            response.ok ? data : { status: "inactive", isActive: false, canManageBilling: isOwner },
          );
      } catch {
        if (!cancelled)
          setBillingAccess({ status: "inactive", isActive: false, canManageBilling: isOwner });
      } finally {
        if (!cancelled) setBillingAccessLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [hasAcceptedSession, isOwner, requiresBillingGate]);

  useEffect(() => {
    if (
      !billingLocked ||
      billingAccessLoading ||
      unpaidRouteAllowed ||
      !isOwner ||
      platformSuspended
    )
      return;
    router.replace("/billing?required=1");
  }, [billingAccessLoading, billingLocked, isOwner, platformSuspended, router, unpaidRouteAllowed]);

  // ── Granular sync functions (used by realtime + polling fallback) ──
  const syncAttendance = useCallback(async () => {
    try {
      const res = await fetch("/api/attendance", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setSnapshot((s) => ({
        ...s,
        attendance: Array.isArray(data.attendance) ? data.attendance : s.attendance,
      }));
    } catch {
      return;
    }
  }, [setSnapshot]);

  const syncTasks = useCallback(async () => {
    try {
      const res = await fetch("/api/tasks", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setSnapshot((s) => ({ ...s, tasks: Array.isArray(data.tasks) ? data.tasks : s.tasks }));
    } catch {
      return;
    }
  }, [setSnapshot]);

  const syncMeetings = useCallback(async () => {
    try {
      const res = await fetch("/api/meetings", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setSnapshot((s) => ({
        ...s,
        meetings: Array.isArray(data.meetings) ? data.meetings : s.meetings,
      }));
    } catch {
      return;
    }
  }, [setSnapshot]);

  const syncComplaints = useCallback(async () => {
    try {
      const res = await fetch("/api/complaints", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setSnapshot((s) => ({
        ...s,
        complaints: Array.isArray(data.complaints) ? data.complaints : s.complaints,
      }));
    } catch {
      return;
    }
  }, [setSnapshot]);

  const syncNotices = useCallback(async () => {
    try {
      const res = await fetch("/api/notices", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setSnapshot((s) => ({
        ...s,
        notices: Array.isArray(data.notices) ? data.notices : s.notices,
      }));
    } catch {
      return;
    }
  }, [setSnapshot]);

  const syncNotificationCount = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setUnreadCount(Number(data.unreadCount ?? 0));
    } catch {
      return;
    }
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markAllRead: true }),
      });
      if (!res.ok) return;
      const data = await res.json();
      setHeaderNotifications(Array.isArray(data.notifications) ? data.notifications : []);
      setUnreadCount(Number(data.unreadCount ?? 0));
      window.dispatchEvent(
        new CustomEvent("office-ledger:notifications-updated", {
          detail: { unreadCount: Number(data.unreadCount ?? 0) },
        }),
      );
    } catch {
      return;
    }
  }, []);

  const loadHeaderNotifications = useCallback(async () => {
    setHeaderNotificationsLoading(true);
    setHeaderNotificationsError(false);
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) {
        setHeaderNotificationsError(true);
        return;
      }
      const data = await res.json();
      // Opening the panel does NOT mark anything read; the unread state is
      // cleared only by the explicit "Mark all read" action or by opening an item.
      setHeaderNotifications(Array.isArray(data.notifications) ? data.notifications : []);
      setUnreadCount(Number(data.unreadCount ?? 0));
    } catch {
      setHeaderNotificationsError(true);
    } finally {
      setHeaderNotificationsLoading(false);
    }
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
          current.office.name === "" &&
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
      if (!force && Date.now() - lastWorkspaceSyncAt < WORKSPACE_SYNC_MIN_AGE_MS) return;
      if (workspaceSyncInFlight) {
        await workspaceSyncInFlight;
        return;
      }

      workspaceSyncInFlight = (async () => {
        try {
          const [workspaceRes, attendanceRes, noticesRes, complaintsRes, tasksRes, meetingsRes] =
            await Promise.all([
              fetch("/api/workspaces/current", { cache: "no-store" }),
              fetch("/api/attendance", { cache: "no-store" }),
              fetch("/api/notices", { cache: "no-store" }),
              fetch("/api/complaints", { cache: "no-store" }),
              fetch("/api/tasks", { cache: "no-store" }),
              fetch("/api/meetings", { cache: "no-store" }),
            ]);
          // 402 = billing gate (unpaid org); that's handled by the /billing redirect, not a sync
          // failure, so don't alarm the user with an un-dismissable "Sync failed" banner.
          if (!workspaceRes.ok) {
            if (workspaceRes.status !== 402 && !cancelled) setSyncError(true);
            return;
          }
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
              lateThresholdMinutes:
                data.workspace.lateThresholdMinutes ?? current.settings.lateThresholdMinutes,
              weekendDays: Array.isArray(data.workspace.weekendDays)
                ? data.workspace.weekendDays
                : current.settings.weekendDays,
              remoteDaysPerWeek:
                data.workspace.remoteDaysPerWeek ?? current.settings.remoteDaysPerWeek,
              requireManagerApproval:
                data.workspace.requireManagerApproval ?? current.settings.requireManagerApproval,
              scheduledBreaks: Array.isArray(data.workspace.scheduledBreaks)
                ? data.workspace.scheduledBreaks
                : current.settings.scheduledBreaks,
            },
            joinedUserIds: currentUserId
              ? Array.from(new Set([...current.joinedUserIds, currentUserId]))
              : current.joinedUserIds,
            attendance: Array.isArray(attendanceData.attendance)
              ? attendanceData.attendance
              : current.attendance,
            meetings: Array.isArray(meetingsData.meetings)
              ? meetingsData.meetings
              : current.meetings,
            tasks: Array.isArray(tasksData.tasks) ? tasksData.tasks : current.tasks,
            complaints: Array.isArray(complaintsData.complaints)
              ? complaintsData.complaints
              : current.complaints,
            notices: Array.isArray(noticesData.notices) ? noticesData.notices : current.notices,
          }));
          lastWorkspaceSyncAt = Date.now();
          if (!cancelled) setSyncError(false);
        } catch {
          if (!cancelled) setSyncError(true);
        }
      })();

      try {
        await workspaceSyncInFlight;
      } finally {
        workspaceSyncInFlight = null;
      }
    };

    syncWorkspaceRef.current = syncWorkspace;
    void syncWorkspace(true);
    const interval = window.setInterval(() => {
      void syncWorkspace();
    }, WORKSPACE_SYNC_INTERVAL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [
    currentLocationId,
    currentUserId,
    hasAcceptedSession,
    hasWorkspaceContext,
    isPublicRoute,
    setSnapshot,
    status,
  ]);

  // ── Realtime subscriptions ─────────────────────────────────
  useRealtimeSync(
    hasWorkspaceContext && status === "authenticated" && hasAcceptedSession,
    { locationId: currentLocationId, membershipId: currentMembershipId },
    {
      onAttendanceChange: syncAttendance,
      onNotificationsChange: syncNotificationCount,
      onTasksChange: syncTasks,
      onMeetingsChange: syncMeetings,
      onComplaintsChange: syncComplaints,
      onNoticesChange: syncNotices,
    },
  );

  useEffect(() => {
    if (!isPublicRoute && requiresWorkspaceSetup && pathname !== "/setup-office") {
      router.replace("/setup-office");
    }
  }, [isPublicRoute, pathname, requiresWorkspaceSetup, router]);

  // ── Meeting notifications ──────────────────────────────────
  const prevMeetingsRef = useRef(snapshot.meetings);
  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      "Notification" in window &&
      Notification.permission === "default"
    ) {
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
    if (
      typeof window === "undefined" ||
      isPublicRoute ||
      !currentUserId ||
      (!pathname.startsWith("/announcements") && !pathname.startsWith("/notices"))
    )
      return;
    markNoticesSeen(
      snapshot.notices.map((notice) => notice.id),
      currentUserId,
    );
  }, [currentUserId, isPublicRoute, pathname, snapshot.notices]);

  useHeaderDropdownA11y(
    notificationDropdownOpen,
    setNotificationDropdownOpen,
    notificationDropdownRef,
    notificationPanelRef,
    notificationTriggerRef,
  );
  useHeaderDropdownA11y(
    noticeDropdownOpen,
    setNoticeDropdownOpen,
    noticeDropdownRef,
    noticePanelRef,
    noticeTriggerRef,
  );

  useEffect(() => {
    setNotificationDropdownOpen(false);
    setNoticeDropdownOpen(false);
  }, [pathname]);

  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (typeof window === "undefined" || isPublicRoute) return;
    mainRef.current?.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [isPublicRoute, pathname]);

  // ── Notification count (initial load; realtime handles subsequent updates) ──
  useEffect(() => {
    if (isPublicRoute || status !== "authenticated" || !hasActiveMembership || !hasAcceptedSession)
      return;
    void syncNotificationCount();
  }, [hasAcceptedSession, hasActiveMembership, isPublicRoute, status, syncNotificationCount]);

  if (isPublicRoute) return <>{children}</>;

  if (
    !mounted ||
    status === "loading" ||
    !hasAcceptedSession ||
    (status === "authenticated" && hasActiveMembership && !role)
  ) {
    return (
      <div className="flex h-dvh overflow-hidden bg-[var(--color-background)]">
        <aside className="fixed inset-y-0 left-0 z-30 hidden h-dvh w-[var(--sidebar-width)] border-r border-[var(--color-sidebar-border)] bg-[var(--color-sidebar)] text-[var(--color-sidebar-foreground)] lg:flex lg:flex-col">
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
              {Array.from({ length: 3 }, (_, i) => (
                <div key={i} className="skeleton h-24 rounded-lg" />
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const currentItem = getNavigationItem(pathname);
  const dashboardNav = getDashboardNavForRole(role, hasActiveMembership);
  const baseNavItems = requiresWorkspaceSetup
    ? dashboardNav.filter((item) => item.href === "/setup-office" || item.href === "/my-profile")
    : dashboardNav.filter(
        (item) => item.href !== "/setup-office" && (item.href !== "/billing" || isOwner),
      );
  const availableNavItems = billingLocked
    ? baseNavItems.filter((item) => lockedAllowedRoutes.has(item.href))
    : baseNavItems;
  const profileItem = availableNavItems.find((item) => item.href === "/my-profile");
  const navItems = availableNavItems.filter(
    (item) =>
      !HEADER_NAV_TARGETS.has(item.href) &&
      item.href !== "/notices" &&
      item.href !== "/announcements" &&
      item.href !== "/my-profile",
  );
  const sidebarGroups = buildSidebarGroups(navItems);
  const mobileNavItems = availableNavItems.filter((item) => item.mobile);
  // Only show a workspace label when it's a real office name — avoid echoing the brand mark.
  const rawWorkspaceName = snapshot.office.name?.trim() ?? "";
  const workspaceName =
    rawWorkspaceName && rawWorkspaceName !== "Office Ledger" ? rawWorkspaceName : "";
  const accountName = session?.user?.name ?? (isSuperadminRoute ? "Superadmin" : "User");
  const accountInitials = accountName
    .split(" ")
    .map((n: string) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const hasUnseenNotices =
    typeof window !== "undefined" &&
    !pathname.startsWith("/announcements") &&
    !pathname.startsWith("/notices") &&
    Boolean(currentUserId) &&
    getUnseenNoticeIds(snapshot.notices, currentUserId).length > 0;
  const activeNotices = snapshot.notices.filter((notice) => !notice.archivedAt);
  const recentNotices = activeNotices.slice(0, 5);
  const unseenNoticeIds = currentUserId ? getUnseenNoticeIds(activeNotices, currentUserId) : [];
  const dashboardHref = getDashboardPathForRole(role, hasActiveMembership);
  const roleLabel =
    role === "manager"
      ? "Manager"
      : role === "employee"
        ? "Employee"
        : role === "superadmin"
          ? "Super Admin"
          : "Member";

  const handleLogout = () => {
    clearSessionLifecycle();
    clearSeenNoticeIds(currentUserId);
    resetWorkspaceSnapshot();
    if (isSuperadminRoute && status !== "authenticated") {
      void fetch("/api/superadmin/access", { method: "DELETE" }).finally(() => {
        router.replace("/superadmin");
        router.refresh();
      });
      return;
    }
    void signOut({ callbackUrl: "/login" });
  };

  if (billingLocked && !billingAccessLoading && !unpaidRouteAllowed) {
    const lockedTitle = platformSuspended ? "Workspace suspended" : "Subscription required";
    const lockedMessage = platformSuspended
      ? "This workspace is suspended by platform operations. Contact support if this is unexpected."
      : "This workspace is waiting for the organization owner to complete the subscription payment.";
    return (
      <TooltipProvider>
        <div className="flex h-dvh overflow-hidden bg-[var(--color-background)]">
          <main className="flex min-h-0 flex-1 items-center justify-center p-6">
            <div className="w-full max-w-lg rounded-xl border border-[var(--color-warning-border)] bg-[var(--color-card)] p-6 text-center shadow-sm">
              <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg bg-[var(--color-warning)] text-white">
                <CreditCard className="h-5 w-5" aria-hidden />
              </span>
              <h1 className="mt-4 text-lg font-semibold text-[var(--color-foreground)]">
                {lockedTitle}
              </h1>
              <p className="mt-2 text-sm leading-6 text-[var(--color-muted-foreground)]">
                {lockedMessage}
              </p>
              <div className="mt-5 flex justify-center gap-2">
                <Button variant="outline" onClick={() => router.replace("/my-profile")}>
                  Open profile
                </Button>
                <Button variant="ghost" onClick={handleLogout}>
                  Sign out
                </Button>
              </div>
            </div>
          </main>
        </div>
      </TooltipProvider>
    );
  }

  const handleToggleNoticeDropdown = () => {
    setNotificationDropdownOpen(false);
    setNoticeDropdownOpen((open) => !open);
  };

  const handleMarkAllNoticesRead = () => {
    if (!currentUserId) return;
    markNoticesSeen(
      activeNotices.map((notice) => notice.id),
      currentUserId,
    );
    setNoticeDropdownOpen(false);
  };

  const handleToggleNotificationDropdown = () => {
    setNoticeDropdownOpen(false);
    const nextOpen = !notificationDropdownOpen;
    setNotificationDropdownOpen(nextOpen);
    if (nextOpen) {
      void loadHeaderNotifications();
    }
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
      <a
        href="#main-content"
        className="sr-only rounded-md bg-[var(--color-card)] px-3 py-2 text-sm font-medium text-[var(--color-foreground)] shadow-lg outline-none focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50 focus:ring-2 focus:ring-[var(--color-ring)]"
      >
        Skip to main content
      </a>
      <div className="flex h-dvh overflow-hidden bg-[var(--color-background)]">
        {/* Desktop sidebar — fixed while page content scrolls */}
        <aside
          className={cn(
            "fixed inset-y-0 left-0 z-30 hidden h-dvh flex-col border-r border-[var(--color-sidebar-border)] bg-[var(--color-sidebar)] text-[var(--color-sidebar-foreground)] shadow-[10px_0_30px_rgb(10_31_61_/_0.12)] transition-[width] duration-200 ease-out lg:flex",
            collapsed ? "w-[var(--sidebar-width-collapsed)]" : "w-[var(--sidebar-width)]",
          )}
        >
          <SidebarContent {...sidebarProps} />
        </aside>

        {/* Mobile sidebar sheet */}
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetContent
            side="left"
            className="w-[var(--sidebar-width)] border-[var(--color-sidebar-border)] bg-[var(--color-sidebar)] p-0 text-[var(--color-sidebar-foreground)] [&>button]:text-[var(--color-sidebar-foreground-muted)] [&>button:hover]:text-[var(--color-sidebar-foreground)]"
          >
            <div className="h-full bg-[var(--color-sidebar)] text-[var(--color-sidebar-foreground)]">
              <SidebarContent {...sidebarProps} onItemClick={() => setMobileOpen(false)} />
            </div>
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
          <header className="z-40 flex h-14 shrink-0 items-center gap-3 border-b border-[var(--color-navbar-border)] bg-[var(--color-navbar)] px-4 text-white shadow-[0_8px_24px_rgb(10_31_61_/_0.10)]">
            {/* Mobile menu trigger */}
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-white/78 hover:bg-white/10 hover:text-white lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </Button>

            {/* Page title — toolbar label, not the document heading (the page's PageHeader owns <h1>) */}
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-semibold tracking-tight text-white">
                {currentItem?.label ?? "Office Ledger"}
              </p>
            </div>

            {/* Stale-data indicator — surfaces a failed background sync with a manual retry */}
            {syncError ? (
              <button
                type="button"
                onClick={() => {
                  setSyncError(false);
                  syncWorkspaceRef.current?.(true);
                }}
                className="tap-target inline-flex shrink-0 items-center gap-1.5 rounded-md bg-[var(--color-warning-muted)] px-2.5 py-1 text-xs font-medium text-[var(--color-warning-text)] transition-colors hover:bg-[var(--color-warning-surface)]"
                aria-label="Workspace data is out of date. Retry sync."
              >
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
                <span className="hidden sm:inline">Sync failed</span>
                <span className="font-semibold underline underline-offset-2">Retry</span>
              </button>
            ) : null}

            {/* Right actions */}
            <div className="flex shrink-0 items-center gap-1">
              {/* Notifications */}
              <div className="relative" ref={notificationDropdownRef}>
                <Tooltip delayDuration={300}>
                  <TooltipTrigger asChild>
                    <button
                      ref={notificationTriggerRef}
                      type="button"
                      onClick={handleToggleNotificationDropdown}
                      className={cn(
                        HEADER_ICON_BUTTON_CLASS,
                        notificationDropdownOpen ? "bg-white/12" : "hover:bg-white/10",
                        unreadCount > 0
                          ? "text-[var(--color-danger-surface)] hover:text-[var(--color-danger-surface)]"
                          : "text-white/72 hover:text-white",
                      )}
                      aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ""}`}
                      aria-haspopup="dialog"
                      aria-expanded={notificationDropdownOpen}
                    >
                      <Bell className="h-4 w-4" />
                      {unreadCount > 0 && (
                        <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--color-danger)] px-1 text-[9px] font-bold text-[var(--color-danger-foreground)] shadow-sm">
                          {unreadCount > 99 ? "99+" : unreadCount}
                        </span>
                      )}
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>Notifications</TooltipContent>
                </Tooltip>

                {notificationDropdownOpen && (
                  <div
                    className={HEADER_DROPDOWN_PANEL_CLASS}
                    ref={notificationPanelRef}
                    tabIndex={-1}
                    role="dialog"
                    aria-label="Notifications"
                  >
                    <div className={HEADER_DROPDOWN_HEAD_CLASS}>
                      <div>
                        <p className="text-sm font-semibold text-[var(--color-foreground)]">
                          Notifications
                        </p>
                        <p className="text-xs text-[var(--color-muted-foreground)]">
                          {unreadCount > 0
                            ? `${unreadCount} unread update${unreadCount === 1 ? "" : "s"}`
                            : "You are all caught up"}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {headerNotifications.length > 0 ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => void markAllNotificationsRead()}
                            disabled={unreadCount === 0}
                          >
                            Mark all read
                          </Button>
                        ) : null}
                        <Button variant="outline" size="sm" asChild>
                          <Link
                            href="/notifications"
                            onClick={() => setNotificationDropdownOpen(false)}
                          >
                            <Expand className="h-3.5 w-3.5" />
                            Expand
                          </Link>
                        </Button>
                      </div>
                    </div>

                    <div className={HEADER_DROPDOWN_BODY_CLASS}>
                      {headerNotificationsLoading ? (
                        <div className="space-y-2">
                          {Array.from({ length: 3 }, (_, index) => (
                            <div
                              key={index}
                              className="h-20 animate-pulse rounded-lg bg-[var(--color-muted)]/40"
                            />
                          ))}
                        </div>
                      ) : headerNotificationsError ? (
                        <div className={HEADER_DROPDOWN_EMPTY_CLASS} role="alert">
                          <p className="text-sm font-medium text-[var(--color-foreground)]">
                            Couldn&apos;t load notifications
                          </p>
                          <p className="mt-1 text-xs text-[var(--color-muted-foreground)]">
                            Check your connection and try again.
                          </p>
                          <Button
                            variant="outline"
                            size="sm"
                            className="mt-3"
                            onClick={() => void loadHeaderNotifications()}
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            Try again
                          </Button>
                        </div>
                      ) : headerNotifications.length === 0 ? (
                        <div className={HEADER_DROPDOWN_EMPTY_CLASS}>
                          <p className="text-sm font-medium text-[var(--color-foreground)]">
                            No notifications yet
                          </p>
                          <p className="mt-1 text-xs text-[var(--color-muted-foreground)]">
                            Meetings, decisions, and alerts will appear here.
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {headerNotifications.slice(0, 5).map((item) => (
                            <article
                              key={item.id}
                              className={cn(
                                HEADER_DROPDOWN_CARD_CLASS,
                                item.status === "unread"
                                  ? "border-[var(--color-info-border)] bg-[var(--color-info-surface)]"
                                  : "border-[var(--color-border)] bg-[var(--color-card)] hover:bg-[var(--color-muted)]/20",
                              )}
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2">
                                    <p className="truncate text-sm font-semibold text-[var(--color-foreground)]">
                                      {item.title}
                                    </p>
                                    {item.status === "unread" ? (
                                      <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--color-danger)]" />
                                    ) : null}
                                  </div>
                                  <p className="mt-1 line-clamp-2 text-xs leading-5 text-[var(--color-muted-foreground)]">
                                    {item.message}
                                  </p>
                                </div>
                              </div>
                              <div className="mt-2 flex items-center justify-between gap-3 text-[11px] text-[var(--color-muted-foreground)]">
                                <span>{formatNoticeTimestamp(item.createdAt)}</span>
                                {item.href ? (
                                  <Link
                                    href={item.href}
                                    onClick={() => setNotificationDropdownOpen(false)}
                                    className="inline-flex shrink-0 items-center gap-1 text-[var(--color-primary-text)] hover:underline"
                                  >
                                    <BellRing className="h-3 w-3" />
                                    Open
                                  </Link>
                                ) : null}
                              </div>
                            </article>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Announcements */}
              <div className="relative" ref={noticeDropdownRef}>
                <Tooltip delayDuration={300}>
                  <TooltipTrigger asChild>
                    <button
                      ref={noticeTriggerRef}
                      type="button"
                      onClick={handleToggleNoticeDropdown}
                      className={cn(
                        HEADER_ICON_BUTTON_CLASS,
                        noticeDropdownOpen
                          ? "bg-white/12 text-white"
                          : "text-white/72 hover:bg-white/10 hover:text-white",
                      )}
                      aria-label="Announcements"
                      aria-haspopup="dialog"
                      aria-expanded={noticeDropdownOpen}
                    >
                      <Megaphone className="h-4 w-4" />
                      {hasUnseenNotices && (
                        <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[var(--color-warning)]" />
                      )}
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>Announcements</TooltipContent>
                </Tooltip>

                {noticeDropdownOpen && (
                  <div
                    className={HEADER_DROPDOWN_PANEL_CLASS}
                    ref={noticePanelRef}
                    tabIndex={-1}
                    role="dialog"
                    aria-label="Announcements"
                  >
                    <div className={HEADER_DROPDOWN_HEAD_CLASS}>
                      <div>
                        <p className="text-sm font-semibold text-[var(--color-foreground)]">
                          Announcements
                        </p>
                        <p className="text-xs text-[var(--color-muted-foreground)]">
                          {recentNotices.length > 0
                            ? `${recentNotices.length} recent notice${recentNotices.length === 1 ? "" : "s"}`
                            : "No notices right now"}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {recentNotices.length > 0 ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={handleMarkAllNoticesRead}
                            disabled={unseenNoticeIds.length === 0}
                          >
                            Mark all read
                          </Button>
                        ) : null}
                        <Button variant="outline" size="sm" asChild>
                          <Link href="/announcements" onClick={() => setNoticeDropdownOpen(false)}>
                            <Expand className="h-3.5 w-3.5" />
                            Expand
                          </Link>
                        </Button>
                      </div>
                    </div>

                    <div className={HEADER_DROPDOWN_BODY_CLASS}>
                      {recentNotices.length === 0 ? (
                        <div className={HEADER_DROPDOWN_EMPTY_CLASS}>
                          <p className="text-sm font-medium text-[var(--color-foreground)]">
                            No announcements yet
                          </p>
                          <p className="mt-1 text-xs text-[var(--color-muted-foreground)]">
                            Workspace notices will appear here.
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {recentNotices.map((notice) => {
                            const unread = unseenNoticeIds.includes(notice.id);
                            return (
                              <article
                                key={notice.id}
                                className={cn(
                                  HEADER_DROPDOWN_CARD_CLASS,
                                  unread
                                    ? "border-[var(--color-info-border)] bg-[var(--color-info-muted)]"
                                    : "border-[var(--color-border)] bg-[var(--color-card)] hover:bg-[var(--color-muted)]/20",
                                )}
                              >
                                <div className="flex items-start justify-between gap-3">
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-2">
                                      <p className="truncate text-sm font-semibold text-[var(--color-foreground)]">
                                        {notice.title}
                                      </p>
                                      {unread ? (
                                        <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--color-warning)]" />
                                      ) : null}
                                    </div>
                                    <p className="mt-1 line-clamp-2 text-xs leading-5 text-[var(--color-muted-foreground)]">
                                      {notice.content}
                                    </p>
                                  </div>
                                </div>
                                <div className="mt-2 flex items-center justify-between gap-3 text-[11px] text-[var(--color-muted-foreground)]">
                                  <span className="truncate">{notice.authorName}</span>
                                  <span className="shrink-0">
                                    {formatNoticeTimestamp(notice.createdAt)}
                                  </span>
                                </div>
                              </article>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <Separator orientation="vertical" className="mx-1 h-5 bg-white/16" />

              {/* User avatar */}
              <Link
                href="/my-profile"
                className="tap-target relative flex items-center gap-2 rounded-md px-2 py-1 transition-colors hover:bg-white/10"
              >
                <Avatar className="h-6 w-6">
                  <AvatarFallback className="bg-[var(--color-office-lavender)] text-[9px] text-[var(--color-office-navy)]">
                    {accountInitials}
                  </AvatarFallback>
                </Avatar>
                <span className="hidden text-xs font-medium text-white sm:block">
                  {accountName.split(" ")[0]}
                </span>
              </Link>
            </div>
          </header>

          {/* Page content */}
          <main
            id="main-content"
            ref={mainRef}
            tabIndex={-1}
            className="min-h-0 flex-1 overflow-y-auto px-4 py-5 pb-20 outline-none sm:px-6 lg:pb-6"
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
