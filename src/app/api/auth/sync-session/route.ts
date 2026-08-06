import { type NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { validateSameOriginJsonRequest } from "@/server/services/request-security";
import { loadUserRecords } from "@/server/services/user-records";

export async function POST(request: NextRequest) {
  const security = validateSameOriginJsonRequest(request);
  if (!security.ok) {
    return NextResponse.json(
      { error: security.error },
      { status: security.status, headers: { "Cache-Control": "no-store" } },
    );
  }

  const body = await request.json().catch(() => ({}));
  const accessToken = typeof body.access_token === "string" ? body.access_token : "";
  const refreshToken = typeof body.refresh_token === "string" ? body.refresh_token : "";

  if (!accessToken || !refreshToken) {
    return NextResponse.json({ error: "Missing Supabase session tokens." }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken,
  });

  if (error || !data.user) {
    return NextResponse.json(
      { error: error?.message ?? "Could not sync the Supabase session." },
      { status: 401 },
    );
  }

  const loaded = await loadUserRecords(data.user.id, true);
  if (!loaded.ok) return NextResponse.json({ error: loaded.error }, { status: 500 });
  const { appUser, membership } = loaded.records;

  const isSuperadmin = appUser?.system_role === "superadmin";
  const role = isSuperadmin
    ? "superadmin"
    : membership?.status === "active"
      ? membership.role
      : "onboarding";
  const name =
    appUser?.full_name ??
    data.user.user_metadata?.full_name ??
    data.user.email?.split("@")[0] ??
    "Workspace user";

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
  });
}
