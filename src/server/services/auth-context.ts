import { getBearerToken, getVerifiedAuthUser } from "@/lib/supabase/auth-user";
import type { Database } from "@/lib/supabase/database.types";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadUserRecords } from "@/server/services/user-records";

type Tables = Database["public"]["Tables"];
type AppUser = Tables["app_users"]["Row"];
type Membership = Tables["memberships"]["Row"];
type Organization = Tables["organizations"]["Row"];
type Location = Tables["locations"]["Row"];

export type AppPermissions = {
  isEmployee: boolean;
  isManager: boolean;
  isOwner: boolean;
  isSuperadmin: boolean;
};

export type AppContext = {
  authUser: {
    id: string;
    email?: string | null;
  };
  appUser: AppUser | null;
  membership: Membership | null;
  organization: Organization | null;
  location: Location | null;
  permissions: AppPermissions;
};

export type AppContextResult =
  | { ok: true; context: AppContext }
  | { ok: false; status: number; error: string };

function permissionsFor(appUser: AppUser | null, membership: Membership | null): AppPermissions {
  const isSuperadmin = appUser?.system_role === "superadmin";
  const isOwner = Boolean(membership?.is_owner);
  const isManager = isSuperadmin || membership?.role === "manager";
  const isEmployee = membership?.role === "employee";

  return { isEmployee, isManager, isOwner, isSuperadmin };
}

export async function getCurrentAppContext(
  options: { includePending?: boolean } = {},
): Promise<AppContextResult> {
  const supabase = (await createSupabaseServerClient()) as any;
  // Bearer fallback for native clients — see requireContext for the rationale.
  const user = await getVerifiedAuthUser(supabase, await getBearerToken());

  if (!user) {
    return { ok: false, status: 401, error: "Please sign in to continue." };
  }

  const loaded = await loadUserRecords(user.id, Boolean(options.includePending));
  if (!loaded.ok) return { ok: false, status: 500, error: loaded.error };

  const { appUser, membership, organization, location } = loaded.records;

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
  };
}

export async function requireAuth() {
  return getCurrentAppContext({ includePending: true });
}

export async function requireCompletedProfile() {
  const result = await requireAuth();
  if (!result.ok) return result;

  const { appUser } = result.context;
  if (!appUser?.full_name || !appUser?.phone) {
    return { ok: false as const, status: 403, error: "Complete your profile before continuing." };
  }

  return result;
}

export async function requireActiveMembership() {
  const result = await requireCompletedProfile();
  if (!result.ok) return result;

  if (result.context.membership?.status !== "active") {
    return {
      ok: false as const,
      status: 403,
      error: "You need an active organization membership to access this feature.",
    };
  }

  return result;
}

export async function requireManager() {
  const result = await requireActiveMembership();
  if (!result.ok) return result;

  if (result.context.permissions.isManager) return result;
  return { ok: false as const, status: 403, error: "Only managers can perform this action." };
}

export async function requireOwner() {
  const result = await requireManager();
  if (!result.ok) return result;

  if (result.context.permissions.isOwner || result.context.permissions.isSuperadmin) return result;
  return {
    ok: false as const,
    status: 403,
    error: "Only the organization owner can perform this action.",
  };
}

export async function requireSuperadmin() {
  const result = await requireAuth();
  if (!result.ok) return result;

  if (result.context.permissions.isSuperadmin) return result;
  return { ok: false as const, status: 403, error: "Only a superadmin can perform this action." };
}
