import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/database.types";

type Tables = Database["public"]["Tables"];
type AppUser = Tables["app_users"]["Row"];
type Membership = Tables["memberships"]["Row"];
type Organization = Tables["organizations"]["Row"];
type Location = Tables["locations"]["Row"];

export type UserRecords = {
  appUser: AppUser | null;
  membership: Membership | null;
  organization: Organization | null;
  location: Location | null;
};

export type UserRecordsResult = { ok: true; records: UserRecords } | { ok: false; error: string };

// The auth context is read by every route handler, the middleware, and the session
// endpoint — a single dashboard load derives it 11-14 times — but it only changes on
// the handful of mutations that touch app_users/memberships. Those call
// clearUserRecordsCache(); the TTL is the backstop for anything changed out of band
// (Supabase dashboard, SQL, another instance).
// ponytail: per-process Map. A multi-instance deploy gets one cache per instance and
// falls back to the TTL for cross-instance invalidation — move to Redis only if a
// 30s role-change delay ever becomes a real complaint.
const TTL_MS = 30_000;
const MAX_ENTRIES = 5_000;

const cache = new Map<string, { at: number; records: UserRecords }>();

// Bumped on every invalidation. A load that started before a clear finishes holding rows
// that are already stale, and writing them back would defeat the clear for a whole TTL --
// which is how an approved member could stay "pending" for 30s after the approval landed.
let generation = 0;

export function clearUserRecordsCache() {
  cache.clear();
  generation += 1;
}

/**
 * Loads the app_user + membership + organization + location behind an auth user id.
 * `includePending` widens the fallback membership lookup past "active" for the
 * onboarding screens, so it is part of the cache key.
 */
export async function loadUserRecords(
  authUserId: string,
  includePending: boolean,
  admin: any = createSupabaseAdminClient(),
  options: { skipCache?: boolean } = {},
): Promise<UserRecordsResult> {
  const key = `${authUserId}:${includePending ? "pending" : "active"}`;
  const startedAt = generation;
  if (!options.skipCache) {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < TTL_MS) return { ok: true, records: hit.records };
  }

  const { data: appUser, error: appUserError } = await admin
    .from("app_users")
    .select("*")
    .eq("auth_user_id", authUserId)
    .maybeSingle();

  if (appUserError) return { ok: false, error: appUserError.message };

  let membership: Membership | null = null;

  if (appUser?.active_membership_id) {
    const { data, error } = await admin
      .from("memberships")
      .select("*")
      .eq("id", appUser.active_membership_id)
      .maybeSingle();

    if (error) return { ok: false, error: error.message };
    membership = data;
  }

  if (!membership && appUser?.id) {
    const statuses = includePending ? ["active", "pending", "rejected", "deactivated"] : ["active"];
    const { data, error } = await admin
      .from("memberships")
      .select("*")
      .eq("user_id", appUser.id)
      .in("status", statuses)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) return { ok: false, error: error.message };
    membership = data;
  }

  // Organization and location depend only on membership, not each other — fetch concurrently.
  const [orgRes, locRes] = await Promise.all([
    membership?.organization_id
      ? admin.from("organizations").select("*").eq("id", membership.organization_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    membership?.location_id
      ? admin.from("locations").select("*").eq("id", membership.location_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (orgRes.error) return { ok: false, error: orgRes.error.message };
  if (locRes.error) return { ok: false, error: locRes.error.message };

  const records: UserRecords = {
    appUser: appUser ?? null,
    membership,
    organization: orgRes.data,
    location: locRes.data,
  };

  // A skipCache caller is one whose module instance clearUserRecordsCache() cannot reach,
  // so there is nothing to gain from warming an entry only it would ever read. Nor is there
  // anything to gain from caching rows an invalidation has already overtaken.
  if (!options.skipCache && generation === startedAt) {
    // Crude bound so a long-lived process can't grow the map without limit.
    if (cache.size >= MAX_ENTRIES) cache.clear();
    cache.set(key, { at: Date.now(), records });
  }

  return { ok: true, records };
}
