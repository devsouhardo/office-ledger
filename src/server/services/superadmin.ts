import { createHash, createHmac } from "node:crypto";
import { cookies } from "next/headers";
import { after, type NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { revalidateRiskHeldPayment } from "@/server/services/billing";
import { sendSubscriptionCancelledEmail } from "@/server/services/email/workflows";
import { hitRateLimit } from "@/server/services/rate-limit";
import { maskIp, resolveRequestIp } from "@/server/services/request-ip";
import { generateInviteCode, scrubAuditPayload } from "@/server/services/supabase-domain";
import { filterPostgrestPage, loadAllPostgrestRows } from "./postgrest-pagination";
import { type CleanupAuthUsersResult, cleanupAuthUsers } from "./purge-auth-cleanup";
import { runPurgeAuthCleanupSweep } from "./purge-cleanup-cron";
import { purgePlatformStatusError } from "./purge-organization-rules";
import {
  createPurgeToken,
  hashPurgeToken,
  isUuid,
  normalizedText,
  safeEqual,
  validatePurgeToken,
} from "./purge-token";
import { graceEndsAt as computeGraceEndsAt } from "./subscription-lifecycle";
import {
  countRowsByOrganization,
  distinctUserIds,
  isIsoCalendarDate,
  resolveMemberUpdateFailure,
  resolvePaginationRange,
  summarizeMembershipStatuses,
  totalPageCount,
} from "./superadmin-query-rules";
import { clearUserRecordsCache } from "./user-records";

type AnyRecord = Record<string, any>;

const SUPERADMIN_LOGIN_ID = "office-ledger-official.org";
const SUPERADMIN_LOGIN_PASSWORD = process.env.SUPERADMIN_LOGIN_PASSWORD ?? "";
const SUPERADMIN_ACCESS_COOKIE = "office_ledger_superadmin_access";
const SUPERADMIN_ACCESS_TTL_SECONDS = 8 * 60 * 60;
const SUPERADMIN_LOGIN_WINDOW_MS = 15 * 60 * 1000;
const SUPERADMIN_LOGIN_PER_IP = 10;
const SUPERADMIN_LOGIN_GLOBAL = 100;
const INVALID_SUPERADMIN_CREDENTIALS = "Invalid superadmin credentials.";
const SUPERADMIN_FILTER_SCAN_PAGE_SIZE = 200;

function db() {
  return createSupabaseAdminClient() as any;
}

function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

function superadminAccessKey() {
  return process.env.SUPERADMIN_ACCESS_KEY?.trim() ?? "";
}

function superadminPrincipal() {
  return SUPERADMIN_LOGIN_ID;
}

function opaqueKey(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function superadminRequestIp(req: NextRequest) {
  const resolved = resolveRequestIp(req);
  return {
    key: resolved.usable && resolved.ip ? opaqueKey(resolved.ip) : "unresolved",
    audit: {
      ip: maskIp(resolved.ip),
      source: resolved.source,
      kind: resolved.kind,
    },
  };
}

function superadminLoginThrottle(req: NextRequest) {
  const requestIp = superadminRequestIp(req);
  const policies = [
    { key: `superadmin:login:ip:${requestIp.key}`, limit: SUPERADMIN_LOGIN_PER_IP },
    { key: "superadmin:login:global", limit: SUPERADMIN_LOGIN_GLOBAL },
  ];

  for (const policy of policies) {
    const result = hitRateLimit(policy.key, policy.limit, SUPERADMIN_LOGIN_WINDOW_MS);
    if (!result.allowed) return { blocked: true as const, ...result, requestIp };
  }
  return { blocked: false as const, requestIp };
}

function rateLimitError(retryAfterSeconds: number) {
  return NextResponse.json(
    { error: "Too many authentication attempts. Try again later." },
    {
      status: 429,
      headers: {
        "Cache-Control": "no-store",
        "Retry-After": String(Math.max(1, retryAfterSeconds)),
      },
    },
  );
}

function signAccessCookie(principal: string, expiresAt: number) {
  return createHmac("sha256", superadminAccessKey())
    .update(`${principal}.${expiresAt}`)
    .digest("hex");
}

async function hasSuperadminAccessCookie() {
  const key = superadminAccessKey();
  if (!key) return false;
  const cookieStore = await cookies();
  const value = cookieStore.get(SUPERADMIN_ACCESS_COOKIE)?.value ?? "";
  const [expiresRaw, signature] = value.split(".");
  const expiresAt = Number(expiresRaw);
  if (!Number.isFinite(expiresAt) || !signature || expiresAt <= Date.now()) return false;
  return safeEqual(signature, signAccessCookie(superadminPrincipal(), expiresAt));
}

async function setSuperadminAccessCookie() {
  const expiresAt = Date.now() + SUPERADMIN_ACCESS_TTL_SECONDS * 1000;
  const cookieStore = await cookies();
  cookieStore.set(
    SUPERADMIN_ACCESS_COOKIE,
    `${expiresAt}.${signAccessCookie(superadminPrincipal(), expiresAt)}`,
    {
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: SUPERADMIN_ACCESS_TTL_SECONDS,
    },
  );
}

async function clearSuperadminAccessCookie() {
  const cookieStore = await cookies();
  cookieStore.delete(SUPERADMIN_ACCESS_COOKIE);
}

function subscriptionAccess(row: AnyRecord | null, now = new Date()) {
  const status = row?.status ?? "inactive";
  const periodEnd = row?.current_period_end ? new Date(row.current_period_end) : null;
  const periodEndTime = periodEnd?.getTime() ?? NaN;
  const hasValidPeriodEnd = Number.isFinite(periodEndTime);
  const graceSeconds = Number(row?.billing_plans?.grace_period_seconds);
  const graceEndsAtIso = hasValidPeriodEnd
    ? computeGraceEndsAt(
        periodEnd!.toISOString(),
        Number.isFinite(graceSeconds) ? graceSeconds : undefined,
      )
    : null;
  const graceEndsAt = graceEndsAtIso ? new Date(graceEndsAtIso) : null;
  const graceEndsTime = graceEndsAt?.getTime() ?? NaN;
  const paidActive = status === "active" && hasValidPeriodEnd && periodEndTime > now.getTime();
  const inGrace =
    status === "active" &&
    hasValidPeriodEnd &&
    periodEndTime <= now.getTime() &&
    graceEndsTime > now.getTime();

  return {
    storedStatus: status,
    effectiveStatus: paidActive
      ? "active"
      : inGrace
        ? "grace"
        : status === "active"
          ? "expired"
          : status,
    isActive: paidActive || inGrace,
    inGrace,
    graceEndsAt: graceEndsAt?.toISOString() ?? null,
  };
}

async function superadminContext() {
  if (!superadminAccessKey())
    return { ok: false as const, status: 500, error: "SUPERADMIN_ACCESS_KEY is not configured." };
  const hasAccess = await hasSuperadminAccessCookie();
  if (!hasAccess)
    return {
      ok: false as const,
      status: 403,
      error: "Superadmin access authentication is required.",
    };
  return {
    ok: true as const,
    context: {
      // This cookie principal has no corresponding app_users row. FK-backed actor fields must
      // remain null unless a real system actor is provisioned by schema/migration.
      appUser: null as { id: string } | null,
      authUser: { id: superadminPrincipal(), email: SUPERADMIN_LOGIN_ID },
      actorLabel: superadminPrincipal(),
    },
  };
}

export async function handleSuperadminAccess(req: NextRequest) {
  if (!superadminAccessKey()) {
    return jsonError("SUPERADMIN_ACCESS_KEY is not configured.", 500);
  }
  // Fail closed if the login password is unset — otherwise the password factor
  // degenerates to "password === ''" and login collapses onto the access key alone.
  if (!SUPERADMIN_LOGIN_PASSWORD) {
    return jsonError("Superadmin login is not configured.", 500);
  }

  if (req.method === "GET") {
    const authenticated = await hasSuperadminAccessCookie();
    return NextResponse.json({ authenticated, ttlSeconds: SUPERADMIN_ACCESS_TTL_SECONDS });
  }

  if (req.method === "DELETE") {
    await clearSuperadminAccessCookie();
    return NextResponse.json({ authenticated: false });
  }

  const throttle = superadminLoginThrottle(req);
  if (throttle.blocked) return rateLimitError(throttle.retryAfterSeconds);

  const body = await req.json().catch(() => ({}));
  const officialMail = normalizedText(body.officialMail);
  const password = typeof body.password === "string" ? body.password : "";
  const accessKey = normalizedText(body.accessKey);
  // Evaluate every factor before combining the result so an invalid first factor does
  // not create a factor-specific timing path. The response and audit shape are uniform.
  const validOfficialMail = safeEqual(officialMail, SUPERADMIN_LOGIN_ID);
  const validPassword = safeEqual(password, SUPERADMIN_LOGIN_PASSWORD);
  const validAccessKey = safeEqual(accessKey, superadminAccessKey());
  const validCredentials = validOfficialMail && validPassword && validAccessKey;
  if (!validCredentials) {
    await writePlatformAudit({
      action: "superadmin.access.failed",
      targetType: "superadmin_access",
      reason: "Invalid credentials.",
      after: { requestIp: throttle.requestIp.audit },
    });
    return jsonError(INVALID_SUPERADMIN_CREDENTIALS, 401);
  }

  await setSuperadminAccessCookie();
  return NextResponse.json({ authenticated: true, ttlSeconds: SUPERADMIN_ACCESS_TTL_SECONDS });
}

async function writePlatformAudit(input: {
  actorUserId?: string | null;
  organizationId?: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  reason: string;
  before?: AnyRecord | null;
  after?: AnyRecord | null;
}) {
  const { error } = await db()
    .from("audit_logs")
    .insert({
      organization_id: input.organizationId ?? null,
      location_id: null,
      actor_membership_id: null,
      // The superadmin.* action namespace provides stable source attribution even while the
      // cookie principal has no app_users row and this FK therefore remains null.
      actor_user_id: input.actorUserId ?? null,
      actor_label: superadminPrincipal(),
      action: input.action,
      target_type: input.targetType,
      target_id: isUuid(input.targetId) ? input.targetId : null,
      before_payload: input.before ?? null,
      after_payload: input.after ?? null,
      reason: input.reason,
    });
  // Audit trail write failed — log loudly but don't fail the caller's operation over it.
  if (error) console.error("[superadmin] failed to write platform audit log", input.action, error);
}

async function getOrgOwners(organizationIds: string[]) {
  if (organizationIds.length === 0) return new Map<string, AnyRecord>();
  const { data: owners, error } = await db()
    .from("memberships")
    .select("*")
    .in("organization_id", organizationIds)
    .eq("is_owner", true)
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);

  const userIds = Array.from(
    new Set((owners ?? []).map((row: AnyRecord) => row.user_id).filter(Boolean)),
  );
  const { data: users, error: usersError } = userIds.length
    ? await db().from("app_users").select("*").in("id", userIds)
    : { data: [], error: null };
  if (usersError) throw new Error(usersError.message);

  const usersById = new Map((users ?? []).map((user: AnyRecord) => [user.id, user]));
  const byOrg = new Map<string, AnyRecord>();
  for (const owner of owners ?? []) {
    if (!byOrg.has(owner.organization_id))
      byOrg.set(owner.organization_id, {
        membership: owner,
        user: usersById.get(owner.user_id) ?? null,
      });
  }
  return byOrg;
}

async function trySendSubscriptionCancellationEmail(input: {
  organization: AnyRecord;
  subscription: AnyRecord;
  recipientUser?: AnyRecord | null;
}) {
  try {
    await sendSubscriptionCancelledEmail(input);
  } catch (error) {
    await db()
      .from("payment_events")
      .insert({
        organization_id: input.organization.id,
        transaction_id: input.subscription.latest_transaction_id ?? null,
        event_type: "email.subscription_cancelled_failed",
        payload: {
          error: error instanceof Error ? error.message : "Subscription cancellation email failed.",
        },
      });
  }
}

async function countByOrg(table: string, organizationIds: string[]) {
  if (organizationIds.length === 0) return new Map<string, number>();

  // One org (the detail handler) was never the fan-out problem — an indexed
  // head-count is O(1) and pulls no rows. Only the directory's N-org page needs
  // the batched scan.
  if (organizationIds.length === 1) {
    const [id] = organizationIds;
    const { count, error } = await db()
      .from(table)
      .select("id", { count: "exact", head: true })
      .eq("organization_id", id);
    if (error) throw new Error(error.message);
    return new Map<string, number>([[id, count ?? 0]]);
  }

  // ponytail: 2 paginated scans instead of 2N head-counts. The scan is SERIAL,
  // so it is deeper than the old parallel fan-out once a directory page's orgs
  // total more than ~1000 rows; move to a DB view or an RPC with a real GROUP BY
  // if that becomes the common case.
  const rows = await loadAllPostgrestRows<AnyRecord>((from, to) =>
    db()
      .from(table)
      .select("organization_id")
      .in("organization_id", organizationIds)
      .order("id", { ascending: true })
      .range(from, to),
  );

  return countRowsByOrganization(rows, organizationIds);
}

async function subscriptionsByOrg(organizationIds: string[]): Promise<Map<string, AnyRecord>> {
  if (organizationIds.length === 0) return new Map<string, AnyRecord>();
  const { data, error } = await db()
    .from("organization_subscriptions")
    .select("*, billing_plans(*)")
    .in("organization_id", organizationIds);
  if (error) throw new Error(error.message);
  return new Map<string, AnyRecord>(
    (data ?? []).map((row: AnyRecord) => [row.organization_id, row]),
  );
}

function serializeOrganization(
  row: AnyRecord,
  input: {
    owner?: AnyRecord | null;
    subscription?: AnyRecord | null;
    memberCount?: number;
    locationCount?: number;
    now?: Date;
  },
) {
  const access = subscriptionAccess(input.subscription ?? null, input.now);
  const ownerUser = input.owner?.user;
  return {
    id: row.id,
    name: row.name,
    billingEmail: row.billing_email,
    platformStatus: row.platform_status ?? "active",
    suspendedAt: row.suspended_at,
    suspensionReason: row.suspension_reason,
    internalTags: row.internal_tags ?? [],
    internalNote: row.internal_note ?? "",
    isActive: row.is_active,
    createdAt: row.created_at,
    owner: ownerUser
      ? {
          id: ownerUser.id,
          name: ownerUser.full_name,
          email: ownerUser.email,
          phone: ownerUser.phone,
        }
      : null,
    memberCount: input.memberCount ?? 0,
    locationCount: input.locationCount ?? 0,
    subscription: input.subscription
      ? {
          id: input.subscription.id,
          status: input.subscription.status,
          effectiveStatus: access.effectiveStatus,
          isActive: access.isActive,
          inGrace: access.inGrace,
          currentPeriodStart: input.subscription.current_period_start,
          currentPeriodEnd: input.subscription.current_period_end,
          graceEndsAt: access.graceEndsAt,
          plan: input.subscription.billing_plans
            ? {
                id: input.subscription.billing_plans.id,
                name: input.subscription.billing_plans.name,
                code: input.subscription.billing_plans.code,
                amount: Number(input.subscription.billing_plans.amount ?? 0),
                currency: input.subscription.billing_plans.currency,
              }
            : null,
        }
      : {
          status: "inactive",
          effectiveStatus: "inactive",
          isActive: false,
          inGrace: false,
          currentPeriodEnd: null,
          graceEndsAt: null,
          plan: null,
        },
  };
}

export async function handleSuperadminOverview() {
  const auth = await superadminContext();
  if (!auth.ok) return jsonError(auth.error, auth.status);

  try {
    const admin = db();
    // Opportunistic self-heal: retry any auth-user deletions that failed during a prior org
    // purge (the purge itself is synchronous — this is only a retry net). Runs AFTER the
    // response via after(), so it never slows the dashboard and still completes on Vercel
    // serverless (where a bare fire-and-forget promise would be frozen post-response) as well
    // as on a long-running self-hosted Node server. Bounded + best-effort. Removes the need
    // for a scheduled purge-cleanup cron on any host.
    after(() =>
      runPurgeAuthCleanupSweep(admin, { maxOrgs: 5 }).catch((error) => {
        console.error("[superadmin] opportunistic purge cleanup failed", error);
      }),
    );
    const [
      orgs,
      suspendedOrgs,
      users,
      superadmins,
      subscriptionRows,
      failedPayments,
      supportNotes,
    ] = await Promise.all([
      admin.from("organizations").select("id", { count: "exact", head: true }),
      admin
        .from("organizations")
        .select("id", { count: "exact", head: true })
        .eq("platform_status", "suspended"),
      admin.from("app_users").select("id", { count: "exact", head: true }),
      admin
        .from("app_users")
        .select("id", { count: "exact", head: true })
        .eq("system_role", "superadmin"),
      loadAllPostgrestRows<AnyRecord>((from, to) =>
        admin
          .from("organization_subscriptions")
          .select("*, billing_plans(*)")
          .order("id", { ascending: true })
          .range(from, to),
      ),
      admin
        .from("payment_transactions")
        .select("id", { count: "exact", head: true })
        .in("status", ["failed", "mismatched", "risk_hold"]),
      admin.from("organization_support_notes").select("id", { count: "exact", head: true }),
    ]);
    for (const result of [orgs, suspendedOrgs, users, superadmins, failedPayments, supportNotes]) {
      if (result.error) throw new Error(result.error.message);
    }

    const effectiveCounts = subscriptionRows.reduce(
      (acc: Record<string, number>, row: AnyRecord) => {
        const status = subscriptionAccess(row).effectiveStatus;
        acc[status] = (acc[status] ?? 0) + 1;
        return acc;
      },
      {},
    );

    return NextResponse.json({
      metrics: {
        organizations: orgs.count ?? 0,
        suspendedOrganizations: suspendedOrgs.count ?? 0,
        users: users.count ?? 0,
        superadmins: superadmins.count ?? 0,
        subscriptionsActive: effectiveCounts.active ?? 0,
        subscriptionsGrace: effectiveCounts.grace ?? 0,
        subscriptionsExpired: effectiveCounts.expired ?? 0,
        failedPayments: failedPayments.count ?? 0,
        supportNotes: supportNotes.count ?? 0,
      },
    });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Failed to load superadmin overview.",
      500,
    );
  }
}

export async function handleSuperadminOrganizations(req: NextRequest) {
  const auth = await superadminContext();
  if (!auth.ok) return jsonError(auth.error, auth.status);

  try {
    const admin = db();
    const url = new URL(req.url);
    const search = normalizedText(url.searchParams.get("search"));
    const platformStatus = normalizedText(url.searchParams.get("platformStatus"));
    const billingStatus = normalizedText(url.searchParams.get("billingStatus"));
    const { page, pageSize, from, to } = resolvePaginationRange({
      page: url.searchParams.get("page"),
      pageSize: url.searchParams.get("pageSize"),
      defaultPageSize: 20,
      maxPageSize: 100,
    });
    const hasBillingFilter = Boolean(billingStatus && billingStatus !== "all");

    const organizationQuery = (withCount: boolean) => {
      let query = withCount
        ? admin.from("organizations").select("*", { count: "exact" })
        : admin.from("organizations").select("*");
      query = query.order("created_at", { ascending: false }).order("id", { ascending: true });
      if (search) {
        // Strip PostgREST filter-grouping chars so a comma/paren in the term can't break .or() parsing (or inject filter syntax).
        const safeSearch = search.replace(/[(),]/g, " ").trim();
        if (safeSearch)
          query = query.or(`name.ilike.%${safeSearch}%,billing_email.ilike.%${safeSearch}%`);
      }
      if (platformStatus && platformStatus !== "all")
        query = query.eq("platform_status", platformStatus);
      return query;
    };

    let rows: AnyRecord[];
    let totalItems: number;
    const filteredAt = new Date();
    if (hasBillingFilter) {
      // effectiveStatus depends on period end + plan grace, so it cannot be expressed as
      // a plain table predicate without a migration. Scan deterministic PostgREST ranges,
      // classify each bounded batch, retain only the requested page, and count every match.
      const filtered = await filterPostgrestPage<AnyRecord>({
        fetchPage: (pageFrom, pageTo) => organizationQuery(false).range(pageFrom, pageTo),
        matches: async (pageRows) => {
          const subscriptions = await subscriptionsByOrg(pageRows.map((row: AnyRecord) => row.id));
          return pageRows.map(
            (row: AnyRecord) =>
              subscriptionAccess(subscriptions.get(row.id) ?? null, filteredAt).effectiveStatus ===
              billingStatus,
          );
        },
        from,
        to,
        pageSize: SUPERADMIN_FILTER_SCAN_PAGE_SIZE,
      });
      rows = filtered.rows;
      totalItems = filtered.totalItems;
    } else {
      const { data, error, count } = await organizationQuery(true).range(from, to);
      if (error) throw new Error(error.message);
      rows = data ?? [];
      totalItems = count ?? rows.length;
    }

    const orgIds = rows.map((row: AnyRecord) => row.id);
    const [owners, memberCounts, locationCounts, subscriptionMap] = await Promise.all([
      getOrgOwners(orgIds),
      countByOrg("memberships", orgIds),
      countByOrg("locations", orgIds),
      subscriptionsByOrg(orgIds),
    ]);

    const organizations = rows.map((row: AnyRecord) =>
      serializeOrganization(row, {
        owner: owners.get(row.id),
        memberCount: memberCounts.get(row.id),
        locationCount: locationCounts.get(row.id),
        subscription: subscriptionMap.get(row.id),
        now: filteredAt,
      }),
    );

    return NextResponse.json({
      organizations,
      pagination: {
        page,
        pageSize,
        totalItems,
        totalPages: totalPageCount(totalItems, pageSize),
      },
    });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Failed to load organizations.", 500);
  }
}

export async function handleSuperadminOrganizationDetail(
  _req: NextRequest,
  organizationId: string,
) {
  const auth = await superadminContext();
  if (!auth.ok) return jsonError(auth.error, auth.status);
  if (!isUuid(organizationId)) return jsonError("Invalid organization id.", 400);

  try {
    const { data: organization, error } = await db()
      .from("organizations")
      .select("*")
      .eq("id", organizationId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!organization) return jsonError("Organization not found.", 404);

    const [owners, memberCounts, locationCounts, subscriptionMap, notes, auditRows, payments] =
      await Promise.all([
        getOrgOwners([organizationId]),
        countByOrg("memberships", [organizationId]),
        countByOrg("locations", [organizationId]),
        subscriptionsByOrg([organizationId]),
        db()
          .from("organization_support_notes")
          .select("*")
          .eq("organization_id", organizationId)
          .order("created_at", { ascending: false })
          .limit(20),
        db()
          .from("audit_logs")
          .select("*")
          .eq("organization_id", organizationId)
          .order("created_at", { ascending: false })
          .limit(50),
        db()
          .from("payment_transactions")
          .select("id, tran_id, amount, currency, status, failure_reason, created_at, updated_at")
          .eq("organization_id", organizationId)
          .order("created_at", { ascending: false })
          .limit(20),
      ]);
    if (notes.error) throw new Error(notes.error.message);
    if (auditRows.error) throw new Error(auditRows.error.message);
    if (payments.error) throw new Error(payments.error.message);

    return NextResponse.json({
      organization: serializeOrganization(organization, {
        owner: owners.get(organizationId),
        memberCount: memberCounts.get(organizationId),
        locationCount: locationCounts.get(organizationId),
        subscription: subscriptionMap.get(organizationId),
      }),
      notes: notes.data ?? [],
      payments: payments.data ?? [],
      audit: ((auditRows.data ?? []) as AnyRecord[]).map((row) => ({
        ...row,
        before_payload: scrubAuditPayload(row.target_type, row.before_payload),
        after_payload: scrubAuditPayload(row.target_type, row.after_payload),
      })),
    });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Failed to load organization.", 500);
  }
}

const MEMBERSHIP_STATUSES = new Set(["pending", "active", "rejected", "deactivated"]);
const BLOOD_GROUPS = new Set(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]);
const MEMBERSHIP_SELECT_COLUMNS =
  "id, user_id, organization_id, location_id, employee_id, role, status, is_owner, department, designation, joining_date, address, blood_group, created_at, approved_at, deactivated_at";

function normalizeBloodGroup(value: unknown) {
  const group = normalizedText(value).toUpperCase();
  if (!group) return "";
  return BLOOD_GROUPS.has(group) ? group : null;
}

function isUniqueConstraintError(error: unknown) {
  const record = error as AnyRecord | null;
  const message = typeof record?.message === "string" ? record.message : "";
  return (
    record?.code === "23505" || message.includes("duplicate key value violates unique constraint")
  );
}

function serializeSuperadminMember(
  row: AnyRecord,
  user?: AnyRecord | null,
  location?: AnyRecord | null,
) {
  return {
    id: row.id,
    userId: row.user_id,
    name: user?.full_name ?? "Workspace user",
    email: user?.email ?? "",
    phone: user?.phone ?? "",
    employeeId: row.employee_id ?? "",
    role: row.role,
    status: row.status,
    isOwner: Boolean(row.is_owner),
    department: row.department ?? "",
    designation: row.designation ?? "",
    joiningDate: row.joining_date ?? null,
    address: row.address ?? "",
    bloodGroup: row.blood_group ?? "",
    locationId: row.location_id ?? null,
    locationName: location?.name ?? "",
    createdAt: row.created_at,
    approvedAt: row.approved_at ?? null,
    deactivatedAt: row.deactivated_at ?? null,
  };
}

async function loadSuperadminMemberDetail(organizationId: string, membershipId: string) {
  const { data: membership, error: membershipError } = await db()
    .from("memberships")
    .select(MEMBERSHIP_SELECT_COLUMNS)
    .eq("id", membershipId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (membershipError) throw new Error(membershipError.message);
  if (!membership) return null;

  const [{ data: user, error: userError }, { data: location, error: locationError }] =
    await Promise.all([
      membership.user_id
        ? db()
            .from("app_users")
            .select("id, full_name, email, phone")
            .eq("id", membership.user_id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      membership.location_id
        ? db().from("locations").select("id, name").eq("id", membership.location_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);
  if (userError) throw new Error(userError.message);
  if (locationError) throw new Error(locationError.message);

  return {
    membership,
    user: user ?? null,
    location: location ?? null,
    serialized: serializeSuperadminMember(membership, user, location),
  };
}

export async function handleSuperadminOrganizationMembers(
  req: NextRequest,
  organizationId: string,
) {
  const auth = await superadminContext();
  if (!auth.ok) return jsonError(auth.error, auth.status);
  if (!isUuid(organizationId)) return jsonError("Invalid organization id.", 400);

  try {
    const url = new URL(req.url);
    const search = normalizedText(url.searchParams.get("search"));
    const statusFilter = normalizedText(url.searchParams.get("status"));
    const { page, pageSize, from, to } = resolvePaginationRange({
      page: url.searchParams.get("page"),
      pageSize: url.searchParams.get("pageSize"),
      defaultPageSize: 20,
      maxPageSize: 100,
    });

    if (statusFilter && statusFilter !== "all" && !MEMBERSHIP_STATUSES.has(statusFilter)) {
      return jsonError("Invalid membership status filter.", 400);
    }

    const { data: organization, error: orgError } = await db()
      .from("organizations")
      .select("id, name")
      .eq("id", organizationId)
      .maybeSingle();
    if (orgError) throw new Error(orgError.message);
    if (!organization) return jsonError("Organization not found.", 404);

    const membershipFacts = await loadAllPostgrestRows<AnyRecord>((rangeFrom, rangeTo) =>
      db()
        .from("memberships")
        .select("status, user_id")
        .eq("organization_id", organizationId)
        .order("id", { ascending: true })
        .range(rangeFrom, rangeTo),
    );

    const { totalMembers, byStatus } = summarizeMembershipStatuses(membershipFacts);

    let matchedUserIds: string[] | null = null;
    const safeSearch = search.replace(/[(),]/g, " ").trim();
    if (safeSearch) {
      // Scope name/email matches to this org's members only — avoid scanning global app_users.
      const orgUserIds = distinctUserIds(membershipFacts);

      if (orgUserIds.length > 0) {
        const { data: matchedUsers, error: usersSearchError } = await db()
          .from("app_users")
          .select("id")
          .in("id", orgUserIds)
          .or(`full_name.ilike.%${safeSearch}%,email.ilike.%${safeSearch}%`);
        if (usersSearchError) throw new Error(usersSearchError.message);
        matchedUserIds = (matchedUsers ?? []).map((user: AnyRecord) => user.id);
      } else {
        matchedUserIds = [];
      }
    }

    let query = db()
      .from("memberships")
      .select(MEMBERSHIP_SELECT_COLUMNS, { count: "exact" })
      .eq("organization_id", organizationId)
      .order("is_owner", { ascending: false })
      .order("created_at", { ascending: true })
      .order("id", { ascending: true });

    if (statusFilter && statusFilter !== "all") {
      query = query.eq("status", statusFilter);
    }

    if (safeSearch) {
      const orParts: string[] = [`employee_id.ilike.%${safeSearch}%`];
      if (matchedUserIds && matchedUserIds.length > 0) {
        orParts.push(`user_id.in.(${matchedUserIds.join(",")})`);
      }
      query = query.or(orParts.join(","));
    }

    const { data: membershipRows, error: membershipError, count } = await query.range(from, to);
    if (membershipError) throw new Error(membershipError.message);

    const rows = membershipRows ?? [];
    const userIds = Array.from(new Set(rows.map((row: AnyRecord) => row.user_id).filter(Boolean)));
    const locationIds = Array.from(
      new Set(rows.map((row: AnyRecord) => row.location_id).filter(Boolean)),
    );

    const [{ data: users, error: usersError }, { data: locations, error: locationsError }] =
      await Promise.all([
        userIds.length
          ? db().from("app_users").select("id, full_name, email, phone").in("id", userIds)
          : Promise.resolve({ data: [], error: null }),
        locationIds.length
          ? db().from("locations").select("id, name").in("id", locationIds)
          : Promise.resolve({ data: [], error: null }),
      ]);
    if (usersError) throw new Error(usersError.message);
    if (locationsError) throw new Error(locationsError.message);

    const usersById = new Map((users ?? []).map((user: AnyRecord) => [user.id, user]));
    const locationsById = new Map(
      (locations ?? []).map((location: AnyRecord) => [location.id, location]),
    );
    const totalItems = count ?? rows.length;

    return NextResponse.json({
      organization: { id: organization.id, name: organization.name },
      members: rows.map((row: AnyRecord) =>
        serializeSuperadminMember(
          row,
          usersById.get(row.user_id) ?? null,
          locationsById.get(row.location_id) ?? null,
        ),
      ),
      pagination: {
        page,
        pageSize,
        totalItems,
        totalPages: totalPageCount(totalItems, pageSize),
      },
      summary: { totalMembers, byStatus },
    });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Failed to load organization members.",
      500,
    );
  }
}

export async function handleSuperadminOrganizationMemberDetail(
  _req: NextRequest,
  organizationId: string,
  membershipId: string,
) {
  const auth = await superadminContext();
  if (!auth.ok) return jsonError(auth.error, auth.status);
  if (!isUuid(organizationId)) return jsonError("Invalid organization id.", 400);
  if (!isUuid(membershipId)) return jsonError("Invalid membership id.", 400);

  try {
    const { data: organization, error: orgError } = await db()
      .from("organizations")
      .select("id, name")
      .eq("id", organizationId)
      .maybeSingle();
    if (orgError) throw new Error(orgError.message);
    if (!organization) return jsonError("Organization not found.", 404);

    const detail = await loadSuperadminMemberDetail(organizationId, membershipId);
    if (!detail) return jsonError("Member not found.", 404);

    return NextResponse.json({
      organization: { id: organization.id, name: organization.name },
      member: detail.serialized,
    });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Failed to load organization member.",
      500,
    );
  }
}

export async function handleSuperadminOrganizationMemberUpdate(
  req: NextRequest,
  organizationId: string,
  membershipId: string,
) {
  const auth = await superadminContext();
  if (!auth.ok) return jsonError(auth.error, auth.status);
  if (!isUuid(organizationId)) return jsonError("Invalid organization id.", 400);
  if (!isUuid(membershipId)) return jsonError("Invalid membership id.", 400);

  try {
    const body = await req.json().catch(() => ({}));
    const detail = await loadSuperadminMemberDetail(organizationId, membershipId);
    if (!detail) return jsonError("Member not found.", 404);

    const before = detail.serialized;
    const userPatch: AnyRecord = {};
    const membershipPatch: AnyRecord = {};

    if (body.name !== undefined || body.fullName !== undefined) {
      const fullName = normalizedText(body.name ?? body.fullName);
      if (!fullName) return jsonError("Full name cannot be empty.", 400);
      userPatch.full_name = fullName;
    }
    if (body.phone !== undefined) {
      const phone = normalizedText(body.phone);
      if (!phone) return jsonError("Phone number cannot be empty.", 400);
      userPatch.phone = phone;
    }
    if (body.employeeId !== undefined) {
      membershipPatch.employee_id =
        normalizedText(body.employeeId).toUpperCase().replace(/\s+/g, "") || null;
    }
    if (body.department !== undefined) {
      membershipPatch.department = normalizedText(body.department) || null;
    }
    if (body.designation !== undefined) {
      membershipPatch.designation = normalizedText(body.designation) || null;
    }
    if (body.joiningDate !== undefined) {
      const joiningDate = normalizedText(body.joiningDate);
      if (joiningDate && !isIsoCalendarDate(joiningDate)) {
        return jsonError("Joining date must be a valid YYYY-MM-DD date.", 400);
      }
      membershipPatch.joining_date = joiningDate || null;
    }
    if (body.address !== undefined) {
      membershipPatch.address = normalizedText(body.address) || null;
    }
    if (body.bloodGroup !== undefined || body.blood_group !== undefined) {
      const bloodGroup = normalizeBloodGroup(body.bloodGroup ?? body.blood_group);
      if (bloodGroup === null) return jsonError("Select a valid blood group.", 400);
      membershipPatch.blood_group = bloodGroup || null;
    }

    if (Object.keys(userPatch).length === 0 && Object.keys(membershipPatch).length === 0) {
      return jsonError("No editable fields provided.", 400);
    }

    let user = detail.user;
    let membership = detail.membership;

    if (Object.keys(userPatch).length > 0) {
      if (!membership.user_id) return jsonError("Member has no linked user.", 400);
      const { data: updatedUser, error: userError } = await db()
        .from("app_users")
        .update(userPatch)
        .eq("id", membership.user_id)
        .select("id, full_name, email, phone")
        .single();
      if (userError) {
        // Best-effort rollback is not needed yet — membership untouched.
        throw new Error(userError.message);
      }
      user = updatedUser;
    }

    if (Object.keys(membershipPatch).length > 0) {
      const { data: updatedMembership, error: membershipError } = await db()
        .from("memberships")
        .update(membershipPatch)
        .eq("id", membershipId)
        .eq("organization_id", organizationId)
        .select(MEMBERSHIP_SELECT_COLUMNS)
        .single();
      if (membershipError) {
        const rollbackErrorMessage =
          Object.keys(userPatch).length > 0 && detail.user
            ? ((
                await db()
                  .from("app_users")
                  .update({ full_name: detail.user.full_name, phone: detail.user.phone })
                  .eq("id", membership.user_id)
              ).error?.message ?? null)
            : null;

        if (rollbackErrorMessage !== null) {
          console.error("[superadmin] member profile rollback failed", {
            organizationId,
            membershipId,
            rollbackErrorMessage,
          });
        }

        const failure = resolveMemberUpdateFailure({
          membershipErrorMessage: membershipError.message,
          isUniqueViolation: isUniqueConstraintError(membershipError),
          rollbackErrorMessage,
        });
        return jsonError(failure.message, failure.status);
      }
      membership = updatedMembership;
    }

    clearUserRecordsCache();

    const after = serializeSuperadminMember(membership, user, detail.location);
    await writePlatformAudit({
      actorUserId: auth.context.appUser?.id ?? null,
      organizationId,
      action: "superadmin.member.update",
      targetType: "membership",
      targetId: membershipId,
      reason: "Superadmin updated member profile fields.",
      before,
      after,
    });

    return NextResponse.json({ member: after });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Failed to update organization member.",
      500,
    );
  }
}

export async function handleSuperadminOrganizationAction(req: NextRequest, organizationId: string) {
  const auth = await superadminContext();
  if (!auth.ok) return jsonError(auth.error, auth.status);
  if (!isUuid(organizationId)) return jsonError("Invalid organization id.", 400);

  try {
    const body = await req.json().catch(() => ({}));
    const action = normalizedText(body.action);
    const reason = normalizedText(body.reason);
    if (!reason) return jsonError("A reason is required for superadmin actions.", 400);

    const { data: before, error: beforeError } = await db()
      .from("organizations")
      .select("*")
      .eq("id", organizationId)
      .maybeSingle();
    if (beforeError) throw new Error(beforeError.message);
    if (!before) return jsonError("Organization not found.", 404);

    let patch: AnyRecord;
    if (action === "suspend") {
      patch = {
        platform_status: "suspended",
        suspended_at: new Date().toISOString(),
        suspended_by_user_id: auth.context.appUser?.id ?? null,
        suspended_by_actor_label: auth.context.actorLabel,
        suspension_reason: reason,
        updated_at: new Date().toISOString(),
      };
    } else if (action === "reactivate") {
      patch = {
        platform_status: "active",
        suspended_at: null,
        suspended_by_user_id: null,
        suspended_by_actor_label: null,
        suspension_reason: null,
        updated_at: new Date().toISOString(),
      };
    } else if (action === "update_internal_note") {
      patch = {
        internal_note: normalizedText(body.note) || null,
        internal_tags: Array.isArray(body.tags)
          ? body.tags.map((tag: unknown) => normalizedText(tag)).filter(Boolean)
          : [],
        updated_at: new Date().toISOString(),
      };
    } else {
      return jsonError("Unsupported organization action.", 400);
    }

    const { data: after, error } = await db()
      .from("organizations")
      .update(patch)
      .eq("id", organizationId)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    await writePlatformAudit({
      actorUserId: auth.context.appUser?.id,
      organizationId,
      action: `superadmin.organization.${action}`,
      targetType: "organization",
      targetId: organizationId,
      reason,
      before,
      after,
    });

    return NextResponse.json({ organization: after });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Failed to update organization.",
      500,
    );
  }
}

export async function handleSuperadminSupportNotes(req: NextRequest, organizationId: string) {
  const auth = await superadminContext();
  if (!auth.ok) return jsonError(auth.error, auth.status);
  if (!isUuid(organizationId)) return jsonError("Invalid organization id.", 400);

  try {
    if (req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      const note = normalizedText(body.note);
      if (!note) return jsonError("Support note is required.", 400);
      const tags = Array.isArray(body.tags)
        ? body.tags.map((tag: unknown) => normalizedText(tag)).filter(Boolean)
        : [];
      const { data, error } = await db()
        .from("organization_support_notes")
        .insert({
          organization_id: organizationId,
          note,
          tags,
          created_by_user_id: auth.context.appUser?.id ?? null,
        })
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      await writePlatformAudit({
        actorUserId: auth.context.appUser?.id,
        organizationId,
        action: "superadmin.support_note.created",
        targetType: "organization_support_note",
        targetId: data.id,
        reason: "Support note added.",
        after: data,
      });
      return NextResponse.json({ note: data }, { status: 201 });
    }

    const { data, error } = await db()
      .from("organization_support_notes")
      .select("*")
      .eq("organization_id", organizationId)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw new Error(error.message);
    return NextResponse.json({ notes: data ?? [] });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Failed to process support notes.",
      500,
    );
  }
}

export async function handleSuperadminBillingAction(req: NextRequest) {
  const auth = await superadminContext();
  if (!auth.ok) return jsonError(auth.error, auth.status);

  try {
    const body = await req.json().catch(() => ({}));
    const organizationId = normalizedText(body.organizationId);
    const action = normalizedText(body.action);
    const reason = normalizedText(body.reason);
    if (!isUuid(organizationId)) return jsonError("Valid organization id is required.", 400);
    if (!reason) return jsonError("A reason is required for superadmin billing actions.", 400);

    const { data: organization, error: orgError } = await db()
      .from("organizations")
      .select("*")
      .eq("id", organizationId)
      .maybeSingle();
    if (orgError) throw new Error(orgError.message);
    if (!organization) return jsonError("Organization not found.", 404);

    if (action === "revalidate_risk_hold") {
      const transactionId = normalizedText(body.transactionId);
      if (!isUuid(transactionId)) return jsonError("Valid transaction id is required.", 400);
      const result = await revalidateRiskHeldPayment(organizationId, transactionId);
      if (!result.ok) return jsonError(result.error, result.status);
      await writePlatformAudit({
        actorUserId: auth.context.appUser?.id,
        organizationId,
        action: "superadmin.payment.risk_hold.revalidated",
        targetType: "payment_transaction",
        targetId: transactionId,
        reason,
        after: { status: result.transaction.status },
      });
      return NextResponse.json({ transaction: result.transaction });
    }

    const { data: plan, error: planError } = await db()
      .from("billing_plans")
      .select("*")
      .eq("code", "workspace_monthly")
      .maybeSingle();
    if (planError) throw new Error(planError.message);
    if (!plan) return jsonError("Default billing plan is not configured.", 500);

    const { data: before } = await db()
      .from("organization_subscriptions")
      .select("*")
      .eq("organization_id", organizationId)
      .maybeSingle();
    const now = new Date();
    let payload: AnyRecord;

    if (action === "comp_month") {
      const periodEnd = new Date(now);
      periodEnd.setMonth(periodEnd.getMonth() + 1);
      payload = {
        organization_id: organizationId,
        plan_id: plan.id,
        status: "active",
        current_period_start: now.toISOString(),
        current_period_end: periodEnd.toISOString(),
        latest_transaction_id: null,
        updated_at: now.toISOString(),
      };
    } else if (action === "cancel") {
      payload = {
        organization_id: organizationId,
        plan_id: before?.plan_id ?? plan.id,
        status: "cancelled",
        current_period_start: before?.current_period_start ?? null,
        current_period_end: now.toISOString(),
        latest_transaction_id: before?.latest_transaction_id ?? null,
        updated_at: now.toISOString(),
      };
    } else if (action === "test_reset") {
      payload = {
        organization_id: organizationId,
        plan_id: before?.plan_id ?? plan.id,
        status: "inactive",
        current_period_start: null,
        current_period_end: null,
        latest_transaction_id: null,
        updated_at: now.toISOString(),
      };
    } else {
      return jsonError("Unsupported billing action.", 400);
    }

    const { data: after, error } = await db()
      .from("organization_subscriptions")
      .upsert(payload, { onConflict: "organization_id" })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    await writePlatformAudit({
      actorUserId: auth.context.appUser?.id,
      organizationId,
      action: `superadmin.subscription.${action}`,
      targetType: "organization_subscription",
      targetId: after.id,
      reason,
      before,
      after,
    });
    if (action === "cancel" && before?.status !== "cancelled") {
      const owner = (await getOrgOwners([organizationId])).get(organizationId);
      await trySendSubscriptionCancellationEmail({
        organization,
        subscription: after,
        recipientUser: owner?.user ?? null,
      });
    }

    return NextResponse.json({ subscription: after });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Failed to update subscription.",
      500,
    );
  }
}

async function uniqueInviteCode() {
  const admin = db();
  for (let i = 0; i < 12; i += 1) {
    const code = generateInviteCode();
    const { data, error } = await admin
      .from("locations")
      .select("id")
      .eq("invite_code", code)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return code;
  }
  return generateInviteCode();
}

export async function handleSuperadminProvision(req: NextRequest) {
  const auth = await superadminContext();
  if (!auth.ok) return jsonError(auth.error, auth.status);

  try {
    const body = await req.json().catch(() => ({}));
    const organizationMode = body.organizationMode === "existing" ? "existing" : "new";
    const organizationId = normalizedText(body.organizationId);
    const organizationName = normalizedText(body.organizationName);
    const billingEmail = normalizedText(body.billingEmail).toLowerCase();
    const managerName = normalizedText(body.managerName);
    const managerEmail = normalizedText(body.managerEmail).toLowerCase();
    const managerPassword = typeof body.managerPassword === "string" ? body.managerPassword : "";
    const managerEmployeeId = normalizedText(body.managerEmployeeId).toUpperCase();
    const managerPhone = normalizedText(body.managerPhone);
    const officeName = normalizedText(body.officeName);
    const officeAddress = normalizedText(body.officeAddress);
    const officeTimezone = normalizedText(body.officeTimezone) || "Asia/Dhaka";

    if (!managerName || !managerEmail || !managerPassword || !managerEmployeeId || !managerPhone) {
      return jsonError("Manager name, email, password, employee ID, and phone are required.", 400);
    }
    if (managerPassword.length < 8)
      return jsonError("Manager password must be at least 8 characters.", 400);
    if (!officeName || !officeAddress)
      return jsonError("Office name and address are required.", 400);
    if (organizationMode === "existing") {
      if (!isUuid(organizationId)) return jsonError("Select a valid organization first.", 400);
    } else if (!organizationName || !billingEmail) {
      return jsonError(
        "Organization name and billing email are required when creating a new organization.",
        400,
      );
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(billingEmail)) {
      return jsonError("Enter a valid billing email address.", 400);
    }

    const admin = db();

    // Complete all side-effect-free validation before creating a new organization. A
    // duplicate manager used to return 409 after the organization insert, leaving an
    // orphan that made every retry fail the billing-email uniqueness check.
    const { data: existingAppUser, error: existingAppUserError } = await admin
      .from("app_users")
      .select("id")
      .ilike("email", managerEmail)
      .maybeSingle();
    if (existingAppUserError) throw new Error(existingAppUserError.message);
    if (existingAppUser)
      return jsonError("An account with this manager email already exists.", 409);

    let organization: AnyRecord | null = null;

    if (organizationMode === "existing") {
      const { data, error } = await admin
        .from("organizations")
        .select("*")
        .eq("id", organizationId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return jsonError("Organization not found.", 404);
      organization = data;
    } else {
      const { data: duplicateBilling, error: billingDupError } = await admin
        .from("organizations")
        .select("id")
        .ilike("billing_email", billingEmail)
        .maybeSingle();
      if (billingDupError) throw new Error(billingDupError.message);
      if (duplicateBilling)
        return jsonError("An organization with this billing email already exists.", 409);
    }

    if (organization) {
      const { data: duplicateEmployee, error: employeeDupError } = await admin
        .from("memberships")
        .select("id")
        .eq("organization_id", organization.id)
        .ilike("employee_id", managerEmployeeId)
        .maybeSingle();
      if (employeeDupError) throw new Error(employeeDupError.message);
      if (duplicateEmployee)
        return jsonError("A member with this employee ID already exists in the organization.", 409);
    }

    let authUserId: string | null = null;
    let appUser: AnyRecord | null = null;
    let location: AnyRecord | null = null;
    let membership: AnyRecord | null = null;

    try {
      if (organizationMode === "new") {
        const { data, error } = await admin
          .from("organizations")
          .insert({
            name: organizationName,
            billing_email: billingEmail,
            platform_status: "active",
            created_by_user_id: null,
          })
          .select("*")
          .single();
        if (error) throw new Error(error.message);
        if (!data) throw new Error("Failed to create organization.");
        organization = data;
      }
      if (!organization) throw new Error("Organization not found.");

      const { data: createdAuth, error: createAuthError } = await admin.auth.admin.createUser({
        email: managerEmail,
        password: managerPassword,
        email_confirm: true,
        user_metadata: { full_name: managerName },
      });
      if (createAuthError) throw new Error(createAuthError.message);
      authUserId = createdAuth.user?.id ?? null;
      if (!authUserId) throw new Error("Supabase did not return a manager user id.");

      const { data: profile, error: profileError } = await admin
        .from("app_users")
        .insert({
          auth_user_id: authUserId,
          full_name: managerName,
          email: managerEmail,
          phone: managerPhone,
        })
        .select("*")
        .single();
      if (profileError) throw new Error(profileError.message);
      if (!profile) throw new Error("Failed to create manager profile.");
      appUser = profile;

      const inviteCode = await uniqueInviteCode();
      const { data: locationRow, error: locationError } = await admin
        .from("locations")
        .insert({
          organization_id: organization.id,
          name: officeName,
          address: officeAddress,
          timezone: officeTimezone,
          office_start_time: "09:00",
          office_end_time: "17:30",
          invite_code: inviteCode,
          is_active: true,
        })
        .select("*")
        .single();
      if (locationError) throw new Error(locationError.message);
      if (!locationRow) throw new Error("Failed to create office location.");
      location = locationRow;

      const { data: membershipRow, error: membershipError } = await admin
        .from("memberships")
        .insert({
          user_id: profile.id,
          organization_id: organization.id,
          location_id: locationRow.id,
          role: "manager",
          status: "active",
          is_owner: true,
          employee_id: managerEmployeeId,
          designation: "Organization Owner",
          approved_at: new Date().toISOString(),
        })
        .select("*")
        .single();
      if (membershipError) throw new Error(membershipError.message);
      if (!membershipRow) throw new Error("Failed to create manager membership.");
      membership = membershipRow;

      const { error: activeMembershipError } = await admin
        .from("app_users")
        .update({ active_membership_id: membershipRow.id })
        .eq("id", profile.id);
      if (activeMembershipError) throw new Error(activeMembershipError.message);
      clearUserRecordsCache();
    } catch (error) {
      // Supabase builders are thenable but not Promise instances — don't chain .catch().
      if (authUserId) {
        try {
          await admin.auth.admin.deleteUser(authUserId);
        } catch {
          /* best-effort rollback */
        }
      }
      if (membership?.id) {
        try {
          await admin.from("memberships").delete().eq("id", membership.id);
        } catch {
          /* best-effort rollback */
        }
      }
      if (location?.id) {
        try {
          await admin.from("locations").delete().eq("id", location.id);
        } catch {
          /* best-effort rollback */
        }
      }
      if (appUser?.id) {
        try {
          await admin.from("app_users").delete().eq("id", appUser.id);
        } catch {
          /* best-effort rollback */
        }
      }
      if (organizationMode === "new" && organization?.id) {
        try {
          await admin.from("organizations").delete().eq("id", organization.id);
        } catch {
          /* best-effort rollback */
        }
      }
      clearUserRecordsCache();
      throw error;
    }

    if (!organization || !appUser || !location || !membership) {
      throw new Error("Provisioning completed without required records.");
    }

    await writePlatformAudit({
      actorUserId: auth.context.appUser?.id,
      organizationId: organization.id,
      action: "superadmin.workspace.provisioned",
      targetType: "organization",
      targetId: organization.id,
      reason: `Provisioned manager ${managerEmail} and office ${officeName}`,
      after: {
        organizationId: organization.id,
        locationId: location.id,
        managerUserId: appUser.id,
      },
    });

    const responseBody = {
      organization: {
        id: organization.id,
        name: organization.name,
        billingEmail: organization.billing_email,
        isActive: organization.platform_status !== "suspended",
      },
      manager: {
        id: appUser.id,
        name: managerName,
        email: managerEmail,
        employeeId: managerEmployeeId,
        organizationId: organization.id,
        locationId: location.id,
      },
      location: {
        id: location.id,
        name: location.name,
        address: location.address ?? "",
        timezone: location.timezone,
        inviteCode: location.invite_code,
        isActive: location.is_active,
        organizationId: organization.id,
        managerId: appUser.id,
      },
    };

    return NextResponse.json(responseBody, { status: 201 });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Provisioning failed.", 500);
  }
}

export async function handleSuperadminPurgeConfirm(req: NextRequest, organizationId: string) {
  const auth = await superadminContext();
  if (!auth.ok) return jsonError(auth.error, auth.status);
  if (!isUuid(organizationId)) return jsonError("Invalid organization id.", 400);

  try {
    const { data: org, error } = await db()
      .from("organizations")
      .select("id, name, platform_status")
      .eq("id", organizationId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!org) return jsonError("Organization not found.", 404);
    const purgeStatusError = purgePlatformStatusError(org.platform_status);
    if (purgeStatusError) return jsonError(purgeStatusError, 409);

    const body = await req.json().catch(() => ({}));
    const confirmationSlug = normalizedText(body.confirmationSlug);
    const reason = normalizedText(body.reason);
    if (!reason) return jsonError("A reason is required for purge confirmation.", 400);
    if (confirmationSlug !== org.name) {
      return jsonError("Confirmation slug does not match organization name.", 400);
    }

    const { token: confirmationToken, expiresAt } = createPurgeToken(
      organizationId,
      superadminAccessKey(),
    );

    return NextResponse.json({
      confirmationToken,
      expiresAt,
      organizationName: org.name,
    });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Failed to generate purge confirmation.",
      500,
    );
  }
}

export async function handleSuperadminPurgeExecute(req: NextRequest, organizationId: string) {
  const auth = await superadminContext();
  if (!auth.ok) return jsonError(auth.error, auth.status);
  if (!isUuid(organizationId)) return jsonError("Invalid organization id.", 400);

  let tokenHash: string | null = null;
  let rpcSucceeded = false;

  try {
    const body = await req.json().catch(() => ({}));
    const rawToken = normalizedText(body.confirmationToken);
    const reason = normalizedText(body.reason);
    if (!rawToken) return jsonError("Confirmation token is required.", 400);
    if (!reason) return jsonError("A reason is required for purge execution.", 400);

    const { data: org, error: orgError } = await db()
      .from("organizations")
      .select("id, platform_status")
      .eq("id", organizationId)
      .maybeSingle();
    if (orgError) throw new Error(orgError.message);
    if (!org) return jsonError("Organization not found.", 404);
    const purgeStatusError = purgePlatformStatusError(org.platform_status);
    if (purgeStatusError) return jsonError(purgeStatusError, 409);

    const tokenCheck = validatePurgeToken(rawToken, organizationId, superadminAccessKey());
    if (!tokenCheck.valid) {
      return jsonError(tokenCheck.error!, 400);
    }

    tokenHash = hashPurgeToken(rawToken, superadminAccessKey());

    const { error: insertError } = await db()
      .from("used_purge_tokens")
      .insert({ token_hash: tokenHash, organization_id: organizationId });
    if (insertError) {
      if (insertError.code === "23505") {
        return jsonError("Confirmation token has already been used.", 400);
      }
      return jsonError(insertError.message, 500);
    }

    const platformStatusBefore = org.platform_status ?? "active";

    await writePlatformAudit({
      actorUserId: auth.context.appUser?.id,
      organizationId,
      action: "superadmin.organization.purge.initiated",
      targetType: "organization",
      targetId: organizationId,
      reason,
      before: { platform_status: platformStatusBefore },
      after: { platform_status: "purging" },
    });

    const { data: result, error: rpcError } = await db().rpc("purge_organization", {
      p_org_id: organizationId,
    });

    // The purge deletes memberships/app_users wholesale, so nothing cached survives it.
    clearUserRecordsCache();

    if (rpcError) {
      await db().from("used_purge_tokens").delete().eq("token_hash", tokenHash);
      await writePlatformAudit({
        actorUserId: auth.context.appUser?.id,
        organizationId,
        action: "superadmin.organization.purge.failed",
        targetType: "organization",
        targetId: organizationId,
        reason: rpcError.message,
        before: { platform_status: platformStatusBefore },
        after: { error: rpcError.message },
      });
      return jsonError(`Purge failed: ${rpcError.message}`, 500);
    }

    if (!result?.success) {
      await db().from("used_purge_tokens").delete().eq("token_hash", tokenHash);
      await writePlatformAudit({
        actorUserId: auth.context.appUser?.id,
        organizationId,
        action: "superadmin.organization.purge.failed",
        targetType: "organization",
        targetId: organizationId,
        reason: result?.error ?? "Unknown error",
        before: { platform_status: platformStatusBefore },
        after: { error: result?.error ?? "Unknown error" },
      });
      return jsonError(result?.error ?? "Purge failed.", 500);
    }

    rpcSucceeded = true;

    await writePlatformAudit({
      actorUserId: auth.context.appUser?.id,
      organizationId: null,
      action: "superadmin.organization.purge.completed",
      targetType: "organization",
      targetId: organizationId,
      reason,
      after: result,
    });

    // The org purge already succeeded at this point; a transient failure here must not
    // turn into a 500, since a retry would then 404 against an org that no longer exists.
    let authCleanup: CleanupAuthUsersResult | "deferred";
    let authCleanupError: string | undefined;
    try {
      authCleanup = await cleanupAuthUsers(organizationId, db());
    } catch (cleanupError) {
      authCleanup = "deferred";
      authCleanupError =
        cleanupError instanceof Error ? cleanupError.message : "Auth cleanup failed.";
    }

    return NextResponse.json({
      success: true,
      organizationName: result.organizationName,
      purgedAt: result.purgedAt,
      authCleanup,
      ...(authCleanupError ? { authCleanupError } : {}),
    });
  } catch (error) {
    // After a successful RPC the org is already gone — keep the used token for replay protection.
    if (tokenHash && !rpcSucceeded) {
      // Best-effort: the query builder has no .catch(), so guard with try/catch —
      // otherwise a failed rollback would mask the real error with a TypeError.
      try {
        await db().from("used_purge_tokens").delete().eq("token_hash", tokenHash);
      } catch {
        // best-effort token cleanup; ignore failures
      }
    }
    return jsonError(error instanceof Error ? error.message : "Failed to purge organization.", 500);
  }
}
