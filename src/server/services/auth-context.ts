import { createSupabaseServerClient } from "@/lib/supabase/server"
import { createSupabaseAdminClient } from "@/lib/supabase/admin"
import type { Database } from "@/lib/supabase/database.types"

type Tables = Database["public"]["Tables"]
type AppUser = Tables["app_users"]["Row"]
type Membership = Tables["memberships"]["Row"]
type Organization = Tables["organizations"]["Row"]
type Location = Tables["locations"]["Row"]

export type AppPermissions = {
  isEmployee: boolean
  isManager: boolean
  isOwner: boolean
  isSuperadmin: boolean
}

export type AppContext = {
  authUser: {
    id: string
    email?: string | null
  }
  appUser: AppUser | null
  membership: Membership | null
  organization: Organization | null
  location: Location | null
  permissions: AppPermissions
}

export type AppContextResult =
  | { ok: true; context: AppContext }
  | { ok: false; status: number; error: string }

function permissionsFor(appUser: AppUser | null, membership: Membership | null): AppPermissions {
  const isSuperadmin = appUser?.system_role === "superadmin"
  const isOwner = Boolean(membership?.is_owner)
  const isManager = isSuperadmin || membership?.role === "manager"
  const isEmployee = membership?.role === "employee"

  return { isEmployee, isManager, isOwner, isSuperadmin }
}

export async function getCurrentAppContext(options: { includePending?: boolean } = {}): Promise<AppContextResult> {
  const supabase = (await createSupabaseServerClient()) as any
  const admin = createSupabaseAdminClient() as any
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()

  if (userError || !user) {
    return { ok: false, status: 401, error: "Please sign in to continue." }
  }

  const { data: appUser, error: appUserError } = await admin
    .from("app_users")
    .select("*")
    .eq("auth_user_id", user.id)
    .maybeSingle()

  if (appUserError) {
    return { ok: false, status: 500, error: appUserError.message }
  }

  let membership: Membership | null = null

  if (appUser?.active_membership_id) {
    const { data, error } = await admin
      .from("memberships")
      .select("*")
      .eq("id", appUser.active_membership_id)
      .maybeSingle()

    if (error) return { ok: false, status: 500, error: error.message }
    membership = data
  }

  if (!membership && appUser) {
    const allowedStatuses = options.includePending ? ["active", "pending", "rejected", "deactivated"] : ["active"]
    const { data, error } = await admin
      .from("memberships")
      .select("*")
      .eq("user_id", appUser.id)
      .in("status", allowedStatuses)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle()

    if (error) return { ok: false, status: 500, error: error.message }
    membership = data
  }

  // Organization and location depend only on membership, not each other — fetch concurrently.
  const [orgRes, locRes] = await Promise.all([
    membership?.organization_id
      ? admin.from("organizations").select("*").eq("id", membership.organization_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    membership?.location_id
      ? admin.from("locations").select("*").eq("id", membership.location_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ])
  if (orgRes.error) return { ok: false, status: 500, error: orgRes.error.message }
  if (locRes.error) return { ok: false, status: 500, error: locRes.error.message }
  const organization: Organization | null = orgRes.data
  const location: Location | null = locRes.data

  return {
    ok: true,
    context: {
      authUser: { id: user.id, email: user.email },
      appUser,
      membership,
      organization,
      location,
      permissions: permissionsFor(appUser, membership),
    },
  }
}

export async function requireAuth() {
  return getCurrentAppContext({ includePending: true })
}

export async function requireCompletedProfile() {
  const result = await requireAuth()
  if (!result.ok) return result

  const { appUser } = result.context
  if (!appUser?.full_name || !appUser?.phone) {
    return { ok: false as const, status: 403, error: "Complete your profile before continuing." }
  }

  return result
}

export async function requireActiveMembership() {
  const result = await requireCompletedProfile()
  if (!result.ok) return result

  if (!result.context.membership || result.context.membership.status !== "active") {
    return { ok: false as const, status: 403, error: "You need an active organization membership to access this feature." }
  }

  return result
}

export async function requireManager() {
  const result = await requireActiveMembership()
  if (!result.ok) return result

  if (result.context.permissions.isManager) return result
  return { ok: false as const, status: 403, error: "Only managers can perform this action." }
}

export async function requireOwner() {
  const result = await requireManager()
  if (!result.ok) return result

  if (result.context.permissions.isOwner || result.context.permissions.isSuperadmin) return result
  return { ok: false as const, status: 403, error: "Only the organization owner can perform this action." }
}

export async function requireSuperadmin() {
  const result = await requireAuth()
  if (!result.ok) return result

  if (result.context.permissions.isSuperadmin) return result
  return { ok: false as const, status: 403, error: "Only a superadmin can perform this action." }
}
