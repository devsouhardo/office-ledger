import { type NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { clearUserRecordsCache } from "@/server/services/user-records";

// Behind the Dokploy/Traefik proxy `request.url` resolves to the container's own
// origin (http://localhost:3000), so `new URL(path, request.url)` sends OAuth users
// to a dead localhost URL. A relative Location is resolved by the browser against
// the URL it actually requested, so it is correct on any host.
function redirectTo(path: string) {
  return new NextResponse(null, { status: 307, headers: { location: path } });
}

function dashboardTarget(appUser: any, membership: any) {
  if (!appUser?.full_name || !appUser?.phone) return "/complete-profile";
  if (appUser.system_role === "superadmin") return "/superadmin";
  if (!membership || membership.status !== "active") return "/setup-office";
  return membership.role === "employee"
    ? "/employee-dashboard?login=1"
    : "/manager-dashboard?login=1";
}

function metadataName(user: any) {
  return (
    user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split("@")[0] || null
  );
}

async function ensureAppUser(user: any) {
  const admin = createSupabaseAdminClient() as any;
  const { data: existing, error: existingError } = await admin
    .from("app_users")
    .select("*")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (existingError) throw new Error(existingError.message);

  const email = user.email ?? existing?.email ?? "";
  const fullName = existing?.full_name || metadataName(user) || "";

  // Do not create app_users during OAuth callback when phone is missing.
  // The live schema requires a non-blank phone number, so new OAuth users
  // must go through /complete-profile before an app_users row is inserted.
  if (!existing) {
    return {
      id: null,
      auth_user_id: user.id,
      email,
      full_name: fullName,
      phone: null,
      system_role: null,
      active_membership_id: null,
    };
  }

  const patch: Record<string, string> = {};
  if (!existing.email && email) patch.email = email;
  if (!existing.full_name && fullName) patch.full_name = fullName;

  if (Object.keys(patch).length === 0) return existing;

  const { data, error } = await admin
    .from("app_users")
    .update(patch)
    .eq("id", existing.id)
    .select("*")
    .single();

  if (error) throw new Error(error.message);
  clearUserRecordsCache();
  return data;
}

async function getMembership(appUser: any) {
  if (!appUser?.id) return null;
  const admin = createSupabaseAdminClient() as any;

  if (appUser.active_membership_id) {
    const result = await admin
      .from("memberships")
      .select("*")
      .eq("id", appUser.active_membership_id)
      .maybeSingle();
    if (result.error) throw new Error(result.error.message);
    if (result.data) return result.data;
  }

  const result = await admin
    .from("memberships")
    .select("*")
    .eq("user_id", appUser.id)
    .in("status", ["active", "pending"])
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (result.error) throw new Error(result.error.message);
  return result.data;
}

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const oauthError =
    requestUrl.searchParams.get("error_description") || requestUrl.searchParams.get("error");
  const supabase = await createSupabaseServerClient();

  if (oauthError) {
    return redirectTo(`/login?error=${encodeURIComponent(oauthError)}`);
  }

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      return redirectTo(`/login?error=${encodeURIComponent(error.message)}`);
    }
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return redirectTo("/login");

  try {
    const appUser = await ensureAppUser(user);
    const membership = await getMembership(appUser);
    return redirectTo(dashboardTarget(appUser, membership));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Google sign in failed.";
    return redirectTo(`/login?error=${encodeURIComponent(message)}`);
  }
}
