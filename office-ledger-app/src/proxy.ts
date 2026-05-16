import { withAuth } from "next-auth/middleware";
import { NextResponse } from "next/server";

function getDashboardPathForRole(role?: string | null, hasActiveMembership = true) {
  if (!hasActiveMembership && role !== "superadmin") return "/setup-office";
  if (role === "employee") return "/employee-dashboard";
  if (role === "superadmin") return "/superadmin-dashboard";
  return "/manager-dashboard";
}

const employeeOnlyPrefixes = ["/employee-dashboard"];
const managerOnlyPrefixes = [
  "/manager-dashboard",
  "/employees",
  "/employee-masterchart",
  "/attendance-tracker",
  "/daily-tracker",
  "/inbox",
  "/settings",
  "/eod-summary",
  "/summary",
];
const protectedOrgPrefixes = [
  "/attendance",
  "/taskboard",
  "/calendar",
  "/schedule",
  "/announcements",
  "/notices",
  "/complaints",
  "/performance-index",
  "/leave-requests",
];

function startsWithAny(pathname: string, prefixes: string[]) {
  return prefixes.some((prefix) => pathname.startsWith(prefix));
}

export default withAuth(
  function proxy(req) {
    const token = req.nextauth.token;
    const pathname = req.nextUrl.pathname;
    const isAuthPage = pathname.startsWith("/login") || pathname.startsWith("/register");
    const role = (token?.effectiveRole || token?.role) as string | null | undefined;
    const hasActiveMembership = Boolean(token?.activeMembershipId) || role === "superadmin";

    if (token && isAuthPage) {
      return NextResponse.redirect(new URL(getDashboardPathForRole(role, hasActiveMembership), req.url));
    }

    if (token && !hasActiveMembership && pathname !== "/setup-office" && pathname !== "/my-profile") {
      return NextResponse.redirect(new URL("/setup-office", req.url));
    }

    if (role === "superadmin" && startsWithAny(pathname, ["/manager-dashboard", "/employee-dashboard"])) {
      return NextResponse.redirect(new URL("/superadmin-dashboard", req.url));
    }

    if (role !== "superadmin" && pathname.startsWith("/superadmin-dashboard")) {
      return NextResponse.redirect(new URL(getDashboardPathForRole(role, hasActiveMembership), req.url));
    }

    if (role === "employee" && startsWithAny(pathname, managerOnlyPrefixes)) {
      return NextResponse.redirect(new URL("/employee-dashboard", req.url));
    }

    if (role !== "employee" && startsWithAny(pathname, employeeOnlyPrefixes)) {
      return NextResponse.redirect(new URL(getDashboardPathForRole(role, hasActiveMembership), req.url));
    }

    if (token && !hasActiveMembership && startsWithAny(pathname, protectedOrgPrefixes)) {
      return NextResponse.redirect(new URL("/setup-office", req.url));
    }

    return NextResponse.next();
  },
  {
    callbacks: {
      authorized: ({ token, req }) => {
        if (
          req.nextUrl.pathname === "/" ||
          req.nextUrl.pathname.startsWith("/login") ||
          req.nextUrl.pathname.startsWith("/register")
        ) {
          return true;
        }
        return Boolean(token);
      },
    },
  },
);

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|jpg|jpeg|png|gif|webp|ico)).*)"],
};
