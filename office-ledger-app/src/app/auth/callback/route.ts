/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse, type NextRequest } from "next/server"
import { createSupabaseServerClient } from "@/lib/supabase/server"

function dashboardTarget(appUser: any, membership: any) {
  if (!appUser?.full_name || !appUser?.phone) return "/complete-profile"
  if (appUser.system_role === "superadmin") return "/superadmin-dashboard"
  if (!membership || membership.status !== "active") return "/setup-office"
  return membership.role === "employee" ? "/employee-dashboard" : "/manager-dashboard"
}

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url)
  const code = requestUrl.searchParams.get("code")
  const fallback = requestUrl.searchParams.get("next") || "/setup-office"
  const supabase = await createSupabaseServerClient()

  if (code) {
    await supabase.auth.exchangeCodeForSession(code)
  }

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.redirect(new URL("/login", request.url))

  const { data: appUser } = await (supabase as any).from("app_users").select("*").eq("auth_user_id", user.id).maybeSingle()
  let membership = null

  if (appUser?.active_membership_id) {
    const result = await (supabase as any).from("memberships").select("*").eq("id", appUser.active_membership_id).maybeSingle()
    membership = result.data
  }

  if (!membership && appUser?.id) {
    const result = await (supabase as any).from("memberships").select("*").eq("user_id", appUser.id).in("status", ["active", "pending"]).order("updated_at", { ascending: false }).limit(1).maybeSingle()
    membership = result.data
  }

  const target = appUser ? dashboardTarget(appUser, membership) : fallback
  return NextResponse.redirect(new URL(target, request.url))
}
