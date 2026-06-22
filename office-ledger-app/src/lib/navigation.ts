import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  BellRing,
  BriefcaseBusiness,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  HeartPulse,
  Home,
  Inbox,
  LayoutDashboard,
  MessageSquareWarning,
  ServerCog,
  Settings2,
  ShieldCheck,
  UserCircle,
  UsersRound,
  Waypoints,
} from "lucide-react";

export type DashboardRole = "superadmin" | "manager" | "employee" | "onboarding";

export interface NavigationItem {
  href: string;
  label: string;
  shortLabel: string;
  description?: string;
  icon: LucideIcon;
  accent: string;
  mobile: boolean;
  roles?: DashboardRole[];
}

export const AUTH_ROUTES = new Set(["/login", "/register", "/complete-profile"]);
export const PUBLIC_ROUTES = new Set(["/", ...AUTH_ROUTES]);

export function getDashboardPathForRole(role?: string | null, hasActiveMembership = true) {
  if (!hasActiveMembership && role !== "superadmin") return "/setup-office";
  if (role === "employee") return "/employee-dashboard";
  if (role === "superadmin") return "/superadmin";
  if (role === "manager") return "/manager-dashboard";
  return "/employee-dashboard";
}

export const DASHBOARD_NAV: NavigationItem[] = [
  {
    href: "/superadmin",
    label: "Overview",
    shortLabel: "Overview",
    icon: LayoutDashboard,
    accent: "from-sky-500/20 to-cyan-400/20",
    mobile: true,
    roles: ["superadmin"],
  },
  {
    href: "/superadmin/organizations",
    label: "Organizations",
    shortLabel: "Orgs",
    icon: UsersRound,
    accent: "from-emerald-500/20 to-teal-400/20",
    mobile: true,
    roles: ["superadmin"],
  },
  {
    href: "/superadmin/billing",
    label: "Billing Ops",
    shortLabel: "Billing",
    icon: CreditCard,
    accent: "from-emerald-500/20 to-sky-400/20",
    mobile: true,
    roles: ["superadmin"],
  },
  {
    href: "/superadmin/provisioning",
    label: "Provisioning",
    shortLabel: "Provision",
    icon: ServerCog,
    accent: "from-violet-500/20 to-sky-400/20",
    mobile: true,
    roles: ["superadmin"],
  },
  {
    href: "/superadmin/audit",
    label: "Audit",
    shortLabel: "Audit",
    icon: ShieldCheck,
    accent: "from-amber-500/20 to-orange-400/20",
    mobile: true,
    roles: ["superadmin"],
  },
  {
    href: "/superadmin/health",
    label: "Health",
    shortLabel: "Health",
    icon: HeartPulse,
    accent: "from-rose-500/20 to-orange-400/20",
    mobile: true,
    roles: ["superadmin"],
  },
  {
    href: "/manager-dashboard",
    label: "Dashboard",
    shortLabel: "Dashboard",
    icon: LayoutDashboard,
    accent: "from-cyan-500/20 to-blue-500/20",
    mobile: true,
    roles: ["manager"],
  },
  {
    href: "/employee-dashboard",
    label: "Dashboard",
    shortLabel: "Home",
    icon: Home,
    accent: "from-cyan-500/20 to-blue-500/20",
    mobile: true,
    roles: ["employee"],
  },
  {
    href: "/inbox",
    label: "Inbox",
    shortLabel: "Inbox",
    icon: Inbox,
    accent: "from-amber-500/20 to-orange-400/20",
    mobile: true,
    roles: ["manager"],
  },
  {
    href: "/employees",
    label: "Employees",
    shortLabel: "Employees",
    icon: UsersRound,
    accent: "from-emerald-500/20 to-teal-400/20",
    mobile: true,
    roles: ["manager"],
  },
  {
    href: "/attendance",
    label: "Attendance",
    shortLabel: "Attendance",
    icon: ClipboardCheck,
    accent: "from-sky-500/20 to-cyan-400/20",
    mobile: true,
    roles: ["manager", "employee"],
  },
  {
    href: "/attendance-tracker",
    label: "Daily Tracker",
    shortLabel: "Tracker",
    icon: ClipboardList,
    accent: "from-sky-500/20 to-cyan-400/20",
    mobile: true,
    roles: ["manager"],
  },
  {
    href: "/leave-requests",
    label: "Leave Requests",
    shortLabel: "Leave",
    icon: CalendarClock,
    accent: "from-emerald-500/20 to-cyan-400/20",
    mobile: true,
    roles: ["manager", "employee"],
  },
  {
    href: "/taskboard",
    label: "Taskboard",
    shortLabel: "Tasks",
    icon: BriefcaseBusiness,
    accent: "from-violet-500/20 to-sky-400/20",
    mobile: true,
    roles: ["manager", "employee"],
  },
  {
    href: "/calendar",
    label: "Calendar",
    shortLabel: "Calendar",
    icon: CalendarClock,
    accent: "from-amber-500/20 to-rose-400/20",
    mobile: true,
    roles: ["manager", "employee"],
  },
  {
    href: "/announcements",
    label: "Announcements",
    shortLabel: "News",
    icon: BellRing,
    accent: "from-indigo-500/20 to-cyan-500/20",
    mobile: false,
    roles: ["manager", "employee"],
  },
  {
    href: "/complaints",
    label: "Complaints",
    shortLabel: "Issues",
    icon: MessageSquareWarning,
    accent: "from-rose-500/20 to-orange-400/20",
    mobile: true,
    roles: ["manager", "employee"],
  },
  {
    href: "/performance-index",
    label: "Performance",
    shortLabel: "Perf",
    icon: BarChart3,
    accent: "from-emerald-500/20 to-cyan-400/20",
    mobile: true,
    roles: ["manager"],
  },
  {
    href: "/eod-summary",
    label: "Daily Report",
    shortLabel: "Report",
    icon: ClipboardList,
    accent: "from-slate-500/20 to-zinc-500/20",
    mobile: true,
    roles: ["manager"],
  },
  {
    href: "/settings",
    label: "Settings",
    shortLabel: "Settings",
    icon: Settings2,
    accent: "from-slate-500/20 to-zinc-500/20",
    mobile: true,
    roles: ["manager"],
  },
  {
    href: "/billing",
    label: "Billing",
    shortLabel: "Billing",
    icon: CreditCard,
    accent: "from-emerald-500/20 to-sky-400/20",
    mobile: false,
    roles: ["manager"],
  },
  {
    href: "/my-profile",
    label: "My Profile",
    shortLabel: "Profile",
    icon: UserCircle,
    accent: "from-slate-500/20 to-zinc-500/20",
    mobile: false,
    roles: ["manager", "employee", "onboarding"],
  },
  {
    href: "/setup-office",
    label: "Setup Office",
    shortLabel: "Setup",
    icon: Waypoints,
    accent: "from-teal-500/20 to-emerald-500/20",
    mobile: false,
    roles: ["onboarding"],
  },
];

const LEGACY_ROUTE_LABELS: Record<string, string> = {
  "/superadmin-dashboard": "/superadmin",
  "/employee-masterchart": "/employees",
  "/daily-tracker": "/attendance-tracker",
  "/notices": "/announcements",
  "/schedule": "/calendar",
  "/summary": "/eod-summary",
};

export function getDashboardNavForRole(role?: string, hasActiveMembership = true) {
  const navRole: DashboardRole = !hasActiveMembership && role !== "superadmin" ? "onboarding" : (role as DashboardRole) || "employee";
  return DASHBOARD_NAV.filter((item) => !item.roles || item.roles.includes(navRole));
}

export function getNavigationItem(pathname: string) {
  const normalizedPath = LEGACY_ROUTE_LABELS[pathname] ?? pathname;
  return [...DASHBOARD_NAV].sort((left, right) => right.href.length - left.href.length).find((item) => normalizedPath === item.href || normalizedPath.startsWith(`${item.href}/`));
}
