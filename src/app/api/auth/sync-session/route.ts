import { NextResponse, type NextRequest } from "next/server"
import { createSupabaseAdminClient } from "@/lib/supabase/admin"
import { createSupabaseServerClient } from "@/lib/supabase/server"

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}))
  const accessToken = typeof body.access_token === "string" ? body.access_token : ""
  const refreshToken = typeof body.refresh_token === "string" ? body.refresh_token : ""

  if (!accessToken || !refreshToken) {
    return NextResponse.json({ error: "Missing Supabase session tokens." }, { status: 400 })
  }

  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken })

  if (error || !data.user) {
    return NextResponse.json({ error: error?.message ?? "Could not sync the Supabase session." }, { status: 401 })
  }

  const admin = createSupabaseAdminClient() as any
  const { data: appUser, error: appUserError } = await admin
    .from("app_users")
    .select("*")
    .eq("auth_user_id", data.user.id)
    .maybeSingle()

  if (appUserError) {
    return NextResponse.json({ error: appUserError.message }, { status: 500 })
  }

  let membership = null
  if (appUser?.active_membership_id) {
    const result = await admin.from("memberships").select("*").eq("id", appUser.active_membership_id).maybeSingle()
    if (result.error) return NextResponse.json({ error: result.error.message }, { status: 500 })
    membership = result.data
  }

  if (!membership && appUser?.id) {
    const result = await admin
      .from("memberships")
      .select("*")
      .eq("user_id", appUser.id)
      .in("status", ["active", "pending"])
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle()

    if (result.error) return NextResponse.json({ error: result.error.message }, { status: 500 })
    membership = result.data
  }

  const isSuperadmin = appUser?.system_role === "superadmin"
  const role = isSuperadmin ? "superadmin" : membership?.status === "active" ? membership.role : "onboarding"
  const name = appUser?.full_name ?? data.user.user_metadata?.full_name ?? data.user.email?.split("@")[0] ?? "Workspace user"

  return NextResponse.json({
    user: {
      id: data.user.id,
      appUserId: appUser?.id ?? null,
      name,
      email: appUser?.email ?? data.user.email ?? null,
      phone: appUser?.phone ?? null,
      role,
      effectiveRole: role,
      systemRole: appUser?.system_role ?? null,
      activeMembershipId: membership?.status === "active" ? membership.id : null,
      organizationId: membership?.organization_id ?? null,
      locationId: membership?.location_id ?? null,
      membershipStatus: membership?.status ?? null,
      isSupermanager: Boolean(membership?.is_owner),
    },
  })
}
