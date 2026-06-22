import { NextResponse, type NextRequest } from "next/server"
import { updateSupabaseSession } from "@/lib/supabase/middleware"

const publicPrefixes = ["/", "/login", "/register", "/auth/callback"]
const superadminPrefixes = ["/superadmin", "/superadmin-dashboard"]
const authPages = ["/login", "/register"]
const employeeBlocked = ["/manager-dashboard", "/employees", "/employee-masterchart", "/attendance-tracker", "/daily-tracker", "/inbox", "/settings", "/eod-summary", "/summary", "/performance-index"]
const publicAssetExtension = /\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|txt|xml|json|webmanifest)$/i

function startsWithAny(pathname: string, prefixes: string[]) {
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
}

function isPublicAsset(pathname: string) {
  return publicAssetExtension.test(pathname)
}

async function getProfileAndMembership(supabase: Awaited<ReturnType<typeof updateSupabaseSession>>["supabase"], userId: string) {
  const client = supabase as any
  const { data: appUser } = await client.from("app_users").select("*").eq("auth_user_id", userId).maybeSingle()
  let membership = null
  if (appUser?.active_membership_id) {
    const result = await client.from("memberships").select("*").eq("id", appUser.active_membership_id).maybeSingle()
    membership = result.data
  }
  if (!membership && appUser?.id) {
    const result = await client.from("memberships").select("*").eq("user_id", appUser.id).in("status", ["active", "pending"]).order("updated_at", { ascending: false }).limit(1).maybeSingle()
    membership = result.data
  }
  return { appUser, membership }
}

export default async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname
  const { response, supabase, user } = await updateSupabaseSession(request)

  if (pathname === "/" || pathname.startsWith("/auth/callback") || isPublicAsset(pathname)) return response

  if (startsWithAny(pathname, superadminPrefixes)) return response

  if (!user) {
    if (startsWithAny(pathname, publicPrefixes)) return response
    return NextResponse.redirect(new URL("/login", request.url))
  }

  const { appUser, membership } = await getProfileAndMembership(supabase, user.id)
  const completeProfile = Boolean(appUser?.full_name && appUser?.phone)
  const isSuperadmin = appUser?.system_role === "superadmin"
  const hasActiveMembership = Boolean(membership?.status === "active") || isSuperadmin
  const role = isSuperadmin ? "superadmin" : membership?.role

  if (startsWithAny(pathname, authPages)) {
    const target = !completeProfile ? "/complete-profile" : !hasActiveMembership ? "/setup-office" : role === "superadmin" ? "/superadmin" : role === "manager" ? "/manager-dashboard" : "/employee-dashboard"
    return NextResponse.redirect(new URL(target, request.url))
  }

  if (!completeProfile && pathname !== "/complete-profile") {
    return NextResponse.redirect(new URL("/complete-profile", request.url))
  }

  if (!hasActiveMembership && pathname !== "/setup-office" && pathname !== "/my-profile" && pathname !== "/complete-profile") {
    return NextResponse.redirect(new URL("/setup-office", request.url))
  }

  if (role === "employee" && startsWithAny(pathname, employeeBlocked)) {
    return NextResponse.redirect(new URL("/employee-dashboard", request.url))
  }

  if (role !== "employee" && pathname.startsWith("/employee-dashboard")) {
    if (role === "superadmin" || role === "manager") {
      return NextResponse.redirect(new URL(role === "superadmin" ? "/superadmin" : "/manager-dashboard", request.url))
    }
  }

  return response
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|txt|xml|json|webmanifest)$).*)"],
}
