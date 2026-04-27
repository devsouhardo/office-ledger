import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  BellRing,
  BriefcaseBusiness,
  CalendarClock,
  ClipboardCheck,
  LayoutDashboard,
  Settings2,
  UsersRound,
  Waypoints,
} from "lucide-react";

export type DashboardRole = "superadmin" | "manager" | "employee";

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

export const AUTH_ROUTES = new Set(["/login", "/register"]);
export const PUBLIC_ROUTES = new Set(["/", ...AUTH_ROUTES]);

export function getDashboardPathForRole(role?: string | null) {
  if (role === "employee") {
    return "/employee-dashboard";
  }

  if (role === "superadmin") {
    return "/superadmin-dashboard";
  }

  return "/manager-dashboard";
}

export const DASHBOARD_NAV: NavigationItem[] = [
  {
    href: "/superadmin-dashboard",
    label: "Superadmin Dashboard",
    shortLabel: "Admin",
    icon: UsersRound,
    accent: "from-sky-500/20 to-cyan-400/20",
    mobile: true,
    roles: ["superadmin"],
  },
  {
    href: "/manager-dashboard",
    label: "Manager Dashboard",
    shortLabel: "Manager",
    icon: LayoutDashboard,
    accent: "from-cyan-500/20 to-blue-500/20",
    mobile: true,
    roles: ["manager"],
  },
  {
    href: "/employee-dashboard",
    label: "Employee Dashboard",
    shortLabel: "Home",
    icon: LayoutDashboard,
    accent: "from-cyan-500/20 to-blue-500/20",
    mobile: true,
    roles: ["employee"],
  },
  {
    href: "/employee-masterchart",
    label: "Employee Masterchart",
    shortLabel: "Masterchart",
    icon: UsersRound,
    accent: "from-emerald-500/20 to-teal-400/20",
    mobile: true,
    roles: ["manager"],
  },
  {
    href: "/daily-tracker",
    label: "Daily Tracker",
    shortLabel: "Tracker",
    icon: ClipboardCheck,
    accent: "from-sky-500/20 to-cyan-400/20",
    mobile: true,
    roles: ["manager"],
  },
  {
    href: "/performance-index",
    label: "Performance Index",
    shortLabel: "Ranking",
    icon: BarChart3,
    accent: "from-emerald-500/20 to-cyan-400/20",
    mobile: true,
    roles: ["manager"],
  },
  {
    href: "/schedule",
    label: "Schedule",
    shortLabel: "Schedule",
    icon: CalendarClock,
    accent: "from-amber-500/20 to-rose-400/20",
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
    href: "/notices",
    label: "Notices",
    shortLabel: "Notices",
    icon: BellRing,
    accent: "from-indigo-500/20 to-cyan-500/20",
    mobile: false,
    roles: ["manager", "employee"],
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
    href: "/setup-office",
    label: "Setup Office",
    shortLabel: "Setup",
    icon: Waypoints,
    accent: "from-teal-500/20 to-emerald-500/20",
    mobile: false,
    roles: ["manager", "employee"],
  },
];

export function getDashboardNavForRole(role?: string) {
  return DASHBOARD_NAV.filter((item) => !item.roles || !role || item.roles.includes(role as DashboardRole));
}

export function getNavigationItem(pathname: string) {
  return DASHBOARD_NAV.find((item) => pathname.startsWith(item.href));
}
