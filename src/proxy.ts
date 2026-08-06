import { type NextRequest, NextResponse } from "next/server";
import { updateSupabaseSession } from "@/lib/supabase/middleware";
import { loadUserRecords } from "@/server/services/user-records";

const publicPrefixes = ["/", "/login", "/register", "/auth/callback"];
const superadminPrefixes = ["/superadmin", "/superadmin-dashboard"];
const authPages = ["/login", "/register"];
const employeeBlocked = [
  "/manager-dashboard",
  "/employees",
  "/employee-masterchart",
  "/people",
  "/attendance-tracker",
  "/daily-tracker",
  "/inbox",
  "/settings",
  "/eod-summary",
  "/summary",
  "/performance-index",
];
const publicAssetExtension = /\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|txt|xml|json|webmanifest)$/i;

function startsWithAny(pathname: string, prefixes: string[]) {
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

function isPublicAsset(pathname: string) {
  return publicAssetExtension.test(pathname);
}

// updateSupabaseSession may rotate the Supabase auth cookies onto `response`.
// A bare NextResponse.redirect would drop those refreshed cookies, so copy them
// onto every redirect — otherwise a token refresh that coincides with a redirect
// logs the user out on the next request.
function redirectWithSession(to: string, request: NextRequest, response: NextResponse) {
  const redirect = NextResponse.redirect(new URL(to, request.url));
  for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
  return redirect;
}

function isPrefetchRequest(request: NextRequest) {
  return (
    request.headers.get("next-router-prefetch") === "1" ||
    (request.headers.get("sec-purpose") ?? "").includes("prefetch")
  );
}

export default async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const { response, user } = await updateSupabaseSession(request);

  if (pathname.startsWith("/auth/callback") || isPublicAsset(pathname)) return response;

  if (startsWithAny(pathname, superadminPrefixes)) return response;

  if (!user) {
    if (startsWithAny(pathname, publicPrefixes)) return response;
    return redirectWithSession("/login", request, response);
  }

  // Deliberately uncached. The middleware is bundled separately from the route handlers,
  // so it gets its own module instance of the cache -- one that clearUserRecordsCache()
  // can never reach. A cached read here meant that for up to the TTL after
  // POST /api/organizations/setup the middleware still saw "no active membership" and
  // bounced the new owner from /billing back to /setup-office. Same for any role change.
  // Route handlers keep the cache; this is one extra lookup per navigation, not per call.
  const loaded = await loadUserRecords(user.id, true, undefined, { skipCache: true });
  if (!loaded.ok) return response;
  const { appUser, membership } = loaded.records;
  const completeProfile = Boolean(appUser?.full_name && appUser?.phone);
  const isSuperadmin = appUser?.system_role === "superadmin";
  const hasActiveMembership = Boolean(membership?.status === "active") || isSuperadmin;
  const role = isSuperadmin ? "superadmin" : membership?.role;

  if (pathname === "/" || startsWithAny(pathname, authPages)) {
    const target = !completeProfile
      ? "/complete-profile"
      : !hasActiveMembership
        ? "/setup-office"
        : role === "superadmin"
          ? "/superadmin"
          : role === "manager"
            ? "/manager-dashboard"
            : "/employee-dashboard";
    return redirectWithSession(target, request, response);
  }

  if (!completeProfile && pathname !== "/complete-profile") {
    return redirectWithSession("/complete-profile", request, response);
  }

  if (
    !hasActiveMembership &&
    pathname !== "/setup-office" &&
    pathname !== "/my-profile" &&
    pathname !== "/complete-profile"
  ) {
    return redirectWithSession("/setup-office", request, response);
  }

  if (role === "employee" && startsWithAny(pathname, employeeBlocked)) {
    return redirectWithSession("/employee-dashboard", request, response);
  }

  if (role !== "employee" && pathname.startsWith("/employee-dashboard")) {
    if (role === "superadmin" || role === "manager") {
      return redirectWithSession(
        role === "superadmin" ? "/superadmin" : "/manager-dashboard",
        request,
        response,
      );
    }
  }

  // Prefetches (RSC link-hover) hit the middleware too. They intentionally pay the
  // uncached profile/membership lookup and run through every redirect decision above,
  // so a client-supplied prefetch header cannot skip role/onboarding checks.
  if (isPrefetchRequest(request)) return response;

  return response;
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|txt|xml|json|webmanifest)$).*)",
  ],
};
