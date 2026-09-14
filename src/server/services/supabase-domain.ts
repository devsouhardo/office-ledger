import { createHash, createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getBearerToken, getVerifiedAuthUser } from "@/lib/supabase/auth-user";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { AppSession } from "@/lib/use-app-session";
import { isOrganizationBillingActive } from "@/server/services/billing";
import { sendSignupOtpEmail, sendWelcomeEmail } from "@/server/services/email/workflows";
import {
  ensureOfficeNetworkForCheckIn,
  type getOfficeNetworkStatus,
  logCheckInAttempt,
} from "@/server/services/office-network";
import { hitRateLimit } from "@/server/services/rate-limit";
import { maskIp, resolveRequestIp } from "@/server/services/request-ip";
import { clearUserRecordsCache, loadUserRecords } from "@/server/services/user-records";

export type AnyRecord = Record<string, any>;

export type DomainContext = {
  authUser: { id: string; email?: string | null; user_metadata?: AnyRecord | null };
  appUser: AnyRecord | null;
  membership: AnyRecord | null;
  organization: AnyRecord | null;
  location: AnyRecord | null;
  isManager: boolean;
  isOwner: boolean;
  isSuperadmin: boolean;
  role: "employee" | "manager" | "superadmin" | "onboarding";
};

const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
const SIGNUP_OTP_EXPIRES_MINUTES = 3;
const SIGNUP_OTP_RESEND_SECONDS = 60;
const REGISTER_THROTTLE_WINDOW_MS = 15 * 60 * 1000;
const REGISTER_REQUEST_PER_IP = 20;
const REGISTER_REQUEST_PER_EMAIL = 5;
const REGISTER_VERIFY_PER_IP = 40;
const REGISTER_VERIFY_PER_EMAIL = 10;
// Invite lookups are the only routes a logged-in stranger can aim at another tenant, so cap
// how fast one account (or one address) can walk the code space.
const INVITE_LOOKUP_WINDOW_MS = 60_000;
const INVITE_LOOKUP_PER_USER = 10;
const INVITE_LOOKUP_PER_IP = 30;

type RequestLike = Request | NextRequest;

export function db() {
  return createSupabaseAdminClient() as any;
}

export function safeMessage(error: unknown, fallback = "Something went wrong.") {
  return error instanceof Error ? error.message : fallback;
}

export function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

// Log the real error server-side but return a generic message, so raw DB/Supabase
// internals never leak to clients (especially on unauthenticated endpoints).
export function serverError(error: unknown, fallback: string) {
  console.error(`[server] ${fallback}`, error);
  return jsonError(fallback, 500);
}

export function normalizedText(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

const IANA_TIME_ZONES = new Set(Intl.supportedValuesOf("timeZone"));

export function isValidTimeZone(value: string) {
  return IANA_TIME_ZONES.has(value);
}

const FIELD_CAPS: Record<string, number> = { title: 200, name: 120, fullName: 120, phone: 32 };

// Everything else a user types (description/content/reason/note) shares the default cap.
export function tooLongField(body: unknown, defaultMax = 5000): string | null {
  if (!body || typeof body !== "object") return null;
  for (const [key, value] of Object.entries(body as AnyRecord)) {
    if (typeof value !== "string") continue;
    const max = FIELD_CAPS[key] ?? defaultMax;
    if (value.trim().length > max) return `${key} is too long (max ${max} characters).`;
  }
  return null;
}

export function normalizeEmail(value: unknown) {
  return normalizedText(value).toLowerCase();
}

// Pragmatic address check: a single @, non-empty local part, and a dotted domain.
export function isValidEmail(value: unknown) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(value));
}

// "a", "a and b", "a, b, and c"
export function formatList(items: string[]) {
  if (items.length <= 1) return items.join("");
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

function normalizeBloodGroup(value: unknown) {
  const group = normalizedText(value).toUpperCase();
  if (!group) return "";
  return BLOOD_GROUPS.includes(group) ? group : null;
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && uuidRe.test(value);
}

const MAX_RANGE_DAYS = 366;

export function dateRangeError(startDate: string, endDate: string): string | null {
  const start = parseIsoDateKey(startDate);
  const end = parseIsoDateKey(endDate);
  if (!start) return "Start date must be a valid YYYY-MM-DD date.";
  if (!end) return "End date must be a valid YYYY-MM-DD date.";
  if (end < start) return "End date must not be before start date.";
  if (dateDiffDays(startDate, endDate) > MAX_RANGE_DAYS)
    return `Date range cannot exceed ${MAX_RANGE_DAYS} days.`;
  return null;
}

export function todayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function dateKeyInTimeZone(date: Date, timeZone?: string | null) {
  if (!timeZone) return todayKey(date);
  try {
    const parts = new Intl.DateTimeFormat("en", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    const get = (type: string) => parts.find((part) => part.type === type)?.value;
    const year = get("year");
    const month = get("month");
    const day = get("day");
    return year && month && day ? `${year}-${month}-${day}` : todayKey(date);
  } catch {
    return todayKey(date);
  }
}

function timePartsInTimeZone(date: Date, timeZone?: string | null) {
  if (!timeZone) return { hour: date.getHours(), minute: date.getMinutes() };
  try {
    const parts = new Intl.DateTimeFormat("en", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(date);
    const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
    const hour = get("hour");
    const minute = get("minute");
    return {
      hour: Number.isFinite(hour) ? hour : date.getHours(),
      minute: Number.isFinite(minute) ? minute : date.getMinutes(),
    };
  } catch {
    return { hour: date.getHours(), minute: date.getMinutes() };
  }
}

function isUniqueConstraintError(error: unknown, constraint?: string) {
  const record = error as AnyRecord | null;
  const message = typeof record?.message === "string" ? record.message : "";
  const details = typeof record?.details === "string" ? record.details : "";
  return (
    record?.code === "23505" ||
    message.includes("duplicate key value violates unique constraint") ||
    (constraint ? message.includes(constraint) || details.includes(constraint) : false)
  );
}

export function generateInviteCode() {
  // randomInt, not Math.random: an invite code is a bearer credential for joining a
  // workspace, and Math.random's state is recoverable from a handful of prior outputs.
  return Array.from({ length: 6 }, () => INVITE_ALPHABET[randomInt(INVITE_ALPHABET.length)]).join(
    "",
  );
}

function numberValue(value: unknown, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

// Policy numbers persisted to Postgres and later used as loop/comparison bounds
// (e.g. remote_days_per_week drives a day-of-week loop) — clamp so a negative or
// absurdly large value can't silently disable enforcement or blow up a loop.
function clampedNumberValue(value: unknown, fallback: number, min: number, max: number) {
  const parsed = numberValue(value, fallback);
  return Math.min(max, Math.max(min, parsed));
}

function positivePage(value: string | null, fallback: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

// A single leave request cannot be longer than this, or start further than this
// from today. Postgres happily stores whatever it can coerce to a date, and the
// performance RPCs credit every approved leave day, so an unbounded span quietly
// collapses a member's expected working days to zero.
const MAX_LEAVE_SPAN_DAYS = 366;
const MAX_LEAVE_DATE_DRIFT_DAYS = 366;
const ISO_DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Accepts only a real calendar day written as YYYY-MM-DD.
 *
 * The regex alone is not enough — `new Date("2026-02-30T00:00:00Z")` silently
 * rolls forward to March 2 — and without the regex `new Date("01/02/2026T…")` is
 * Invalid, which is how a 364-day leave got stored with a day count of 1.
 */
export function parseIsoDateKey(value: string): Date | null {
  if (!ISO_DATE_KEY.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10) === value ? parsed : null;
}

function daysBetween(start: Date, end: Date) {
  return Math.floor((end.getTime() - start.getTime()) / 86400000) + 1;
}

export function dateDiffDays(startDate: string, endDate: string) {
  const start = parseIsoDateKey(startDate);
  const end = parseIsoDateKey(endDate);
  if (!start || !end || end < start) return 1;
  return daysBetween(start, end);
}

function countWorkingDays(
  start: Date,
  end: Date,
  weekendDays: number[],
  holidayDates: Set<string>,
) {
  let count = 0;
  for (let time = start.getTime(); time <= end.getTime(); time += 86400000) {
    const day = new Date(time);
    if (weekendDays.includes(day.getUTCDay())) continue;
    if (holidayDates.has(day.toISOString().slice(0, 10))) continue;
    count += 1;
  }
  return Math.max(count, 0);
}

function arrayUnique(values: Array<string | null | undefined>) {
  return Array.from(new Set(values.map((value) => normalizedText(value)).filter(Boolean))).sort(
    (a, b) => a.localeCompare(b),
  );
}

function getUrl(req: RequestLike) {
  return new URL(req.url);
}

function isOwner(context: DomainContext) {
  return Boolean(context.isOwner || context.isSuperadmin);
}

export function canManageTarget(context: DomainContext, target: AnyRecord) {
  if (context.isSuperadmin) return true;
  if (!context.membership) return false;
  if (target.organization_id !== context.membership.organization_id) return false;
  if (target.location_id !== context.membership.location_id) return false;
  if (context.isOwner) return true;
  return context.isManager && target.role === "employee" && !target.is_owner;
}

export async function requireContext(
  options: { allowPending?: boolean; skipCache?: boolean } = {},
): Promise<any> {
  try {
    const supabase = await createSupabaseServerClient();
    // The bearer fallback is what lets the mobile app authenticate — it has no
    // cookie jar. Every user-auth route funnels through here, so this one line
    // covers the whole API surface.
    const user = await getVerifiedAuthUser(supabase, await getBearerToken());

    if (!user) return { ok: false, response: jsonError("Please sign in to continue.", 401) };

    const loaded = await loadUserRecords(user.id, Boolean(options.allowPending), undefined, {
      skipCache: options.skipCache,
    });
    if (!loaded.ok) return { ok: false, response: jsonError(loaded.error, 500) };

    const { appUser, membership, organization, location } = loaded.records;

    const isSuperadmin = appUser?.system_role === "superadmin";
    const owner = Boolean(membership?.is_owner);
    const manager = isSuperadmin || membership?.role === "manager";
    const role: DomainContext["role"] = isSuperadmin
      ? "superadmin"
      : membership?.status === "active"
        ? membership.role
        : "onboarding";

    return {
      ok: true,
      context: {
        authUser: user,
        appUser,
        membership,
        organization,
        location,
        isManager: manager,
        isOwner: owner,
        isSuperadmin,
        role,
      },
    };
  } catch (error) {
    return { ok: false, response: jsonError(safeMessage(error, "Authentication failed."), 500) };
  }
}

export async function requireActiveContext() {
  const auth = await requireContext({ allowPending: true });
  if (!auth.ok) return auth;
  if (!auth.context.appUser?.full_name || !auth.context.appUser?.phone)
    return {
      ok: false as const,
      response: jsonError("Complete your profile before continuing.", 403),
    };
  if (auth.context.isSuperadmin) return auth;
  if (auth.context.membership?.status !== "active")
    return {
      ok: false as const,
      response: jsonError(
        "You need an active organization membership to access this feature.",
        403,
      ),
    };
  // Server-side paywall. The client also redirects unpaid owners to /billing, but that gate is
  // browser-only — feature-data routes must not be reachable by direct API calls when the org
  // has no active/grace subscription. Billing, profile, onboarding, and auth routes use other
  // guards, so paying to get unblocked still works. Fail OPEN on a lookup error so a transient
  // billing glitch never locks out a paying customer.
  // ponytail: one subscription lookup per feature request; make requireContext fetch it in its
  // existing parallel org/location batch if this ever shows up in latency.
  const organizationId = auth.context.membership.organization_id;
  if (organizationId) {
    try {
      const active = await isOrganizationBillingActive(organizationId, auth.context.organization);
      if (!active)
        return {
          ok: false as const,
          response: jsonError("An active subscription is required to use this workspace.", 402),
        };
    } catch (error) {
      console.error("[billing-gate] subscription lookup failed; allowing access", error);
    }
  }
  return auth;
}

export async function requireManagerContext() {
  const auth = await requireActiveContext();
  if (!auth.ok) return auth;
  if (!auth.context.isManager)
    return {
      ok: false as const,
      response: jsonError("Only managers can perform this action.", 403),
    };
  return auth;
}

export async function requireOwnerContext() {
  const auth = await requireManagerContext();
  if (!auth.ok) return auth;
  if (!auth.context.isOwner && !auth.context.isSuperadmin)
    return {
      ok: false as const,
      response: jsonError("Only the organization owner can perform this action.", 403),
    };
  return auth;
}

export async function getSessionPayload(
  options: { skipCache?: boolean } = {},
): Promise<AppSession | null> {
  const auth = await requireContext({ allowPending: true, skipCache: options.skipCache });
  if (!auth.ok) return null;

  const { authUser, appUser, membership, isOwner, role } = auth.context;
  const name =
    appUser?.full_name ??
    authUser.user_metadata?.full_name ??
    authUser.email?.split("@")[0] ??
    "Workspace user";

  return {
    user: {
      id: authUser.id,
      appUserId: appUser?.id ?? null,
      name,
      email: appUser?.email ?? authUser.email ?? null,
      phone: appUser?.phone ?? null,
      role,
      effectiveRole: role,
      systemRole: appUser?.system_role ?? null,
      activeMembershipId: membership?.status === "active" ? membership.id : null,
      organizationId: membership?.organization_id ?? null,
      locationId: membership?.location_id ?? null,
      membershipStatus: membership?.status ?? null,
      isSupermanager: isOwner,
    },
  };
}

export function serializeMembership(row: AnyRecord | null, user?: AnyRecord | null) {
  if (!row) return null;
  return {
    id: row.id,
    _id: row.id,
    userId: row.user_id,
    appUserId: row.user_id,
    authUserId: user?.auth_user_id ?? null,
    organizationId: row.organization_id,
    locationId: row.location_id,
    employeeId: row.employee_id ?? "",
    department: row.department ?? "",
    designation: row.designation ?? "",
    address: row.address ?? "",
    bloodGroup: row.blood_group ?? "",
    joiningDate: row.joining_date ?? "",
    employmentType: row.is_owner ? "owner" : "full_time",
    role: row.role,
    status: row.status,
    isOwner: Boolean(row.is_owner),
    isSupermanager: Boolean(row.is_owner),
    name: user?.full_name ?? "Workspace user",
    fullName: user?.full_name ?? "Workspace user",
    email: user?.email ?? "",
    phone: user?.phone ?? "",
    createdAt: row.created_at,
    approvedAt: row.approved_at,
    rejectedAt: row.rejected_at,
    deactivatedAt: row.deactivated_at,
  };
}

// Keep client-sent weekend days inside what the locations check constraint allows
// (subset of 0-6, deduped). Empty array = 7-day workweek, which is valid.
export function sanitizeWeekendDays(value: unknown): number[] | null {
  if (!Array.isArray(value)) return null;
  return [
    ...new Set(value.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)),
  ].sort() as number[];
}

const SCHEDULE_CATEGORIES = new Set(["prayer", "lunch", "focus", "other"]);
const scheduleTimeRe = /^([01]\d|2[0-3]):[0-5]\d$/;

// Sanitize the settings editor's scheduled breaks / prayer times into a clean jsonb array.
// Invalid entries are dropped (not rejected) so one bad row can't fail the whole save.
export function sanitizeScheduledBreaks(value: unknown): AnyRecord[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (s: AnyRecord) =>
        s &&
        typeof s === "object" &&
        scheduleTimeRe.test(normalizedText(s.start)) &&
        scheduleTimeRe.test(normalizedText(s.end)) &&
        SCHEDULE_CATEGORIES.has(normalizedText(s.category)),
    )
    .slice(0, 50)
    .map((s: AnyRecord) => ({
      id: normalizedText(s.id) || generateInviteCode(),
      name:
        normalizedText(s.name).slice(0, 80) ||
        (normalizedText(s.category) === "prayer" ? "Prayer time" : "Break"),
      start: normalizedText(s.start),
      end: normalizedText(s.end),
      category: normalizedText(s.category),
    }));
}

/**
 * Throttles the invite preview/join routes. Keyed by account first -- that is the identity an
 * attacker cannot cheaply rotate -- and additionally by source address when one is resolvable.
 * Returns a 429 response, or null when the caller is under the limit.
 */
function throttleInviteLookup(req: NextRequest, action: string, callerId: string) {
  const keys = [`invite:${action}:user:${callerId}`];
  const { ip, usable } = resolveRequestIp(req);
  if (usable && ip) keys.push(`invite:${action}:ip:${ip}`);

  for (const [index, key] of keys.entries()) {
    const limit = index === 0 ? INVITE_LOOKUP_PER_USER : INVITE_LOOKUP_PER_IP;
    const { allowed, retryAfterSeconds } = hitRateLimit(key, limit, INVITE_LOOKUP_WINDOW_MS);
    if (!allowed)
      return jsonError(
        `Too many invite code attempts. Try again in ${retryAfterSeconds} seconds.`,
        429,
      );
  }
  return null;
}

export function serializeLocation(
  location: AnyRecord | null,
  organization?: AnyRecord | null,
  isOwnerCaller = false,
) {
  if (!location) return null;
  return {
    id: location.id,
    _id: location.id,
    organizationId: location.organization_id,
    name: organization?.name ?? location.name,
    workspaceName: location.name,
    companyName: organization?.name ?? location.name,
    billingEmail: isOwnerCaller ? (organization?.billing_email ?? "") : "",
    address: location.address ?? "",
    timezone: location.timezone ?? "Asia/Dhaka",
    inviteCode: isOwnerCaller ? (location.invite_code ?? "") : "",
    capacity: 0,
    officeStartTime: location.office_start_time ?? "09:00",
    officeEndTime: location.office_end_time ?? "17:00",
    lateThresholdMinutes: location.late_threshold_minutes ?? 15,
    weekendDays: location.weekend_days ?? [5, 6],
    remoteDaysPerWeek: location.remote_days_per_week ?? 0,
    remoteWorkAllowed: Boolean(location.remote_work_allowed),
    requireManagerApproval: Boolean(location.require_remote_approval),
    requireRemoteApproval: Boolean(location.require_remote_approval),
    requireRemoteReason: Boolean(location.require_remote_reason),
    requireLateReason: Boolean(location.require_late_reason),
    officeNetworkCheckinEnabled: Boolean(location.office_network_checkin_enabled),
    paidSickLeavesPerYear: location.paid_sick_leaves_per_year ?? 0,
    paidCasualLeavesPerYear: location.paid_casual_leaves_per_year ?? 0,
    scheduledBreaks: Array.isArray(location.scheduled_breaks) ? location.scheduled_breaks : [],
  };
}

export async function getAppUsersById(ids: string[]): Promise<Map<string, AnyRecord>> {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  const out = new Map<string, AnyRecord>();
  // getMembershipsForLocation can hand this an entire location roster now, chunk
  // so the .in(...) list can't blow up the request URL.
  for (let i = 0; i < unique.length; i += 200) {
    const { data, error } = await db()
      .from("app_users")
      .select("*")
      .in("id", unique.slice(i, i + 200));
    if (error) throw new Error(error.message);
    for (const user of (data ?? []) as AnyRecord[]) out.set(user.id, user);
  }
  return out;
}

export async function getMembershipsForLocation(
  locationId: string | null | undefined,
  statuses = ["active"],
): Promise<AnyRecord[]> {
  // Joined in code, not embedded: memberships and app_users hold foreign keys to
  // each other, so PostgREST can't resolve app_users(*) and 500s. Same shape as
  // handleManagers below.
  const rows = (await getRawMembershipsForLocation(locationId, statuses)) as AnyRecord[];
  const users = await getAppUsersById(rows.map((m: AnyRecord) => m.user_id));
  return rows.map((m: AnyRecord) => serializeMembership(m, users.get(m.user_id)) as AnyRecord);
}

async function getRawMembershipsForLocation(
  locationId: string | null | undefined,
  statuses = ["active"],
) {
  if (!locationId) return [];
  const { data, error } = await db()
    .from("memberships")
    .select("*")
    .eq("location_id", locationId)
    .in("status", statuses)
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  return data ?? [];
}

// A complaint row carries `created_by_membership_id`, which deanonymizes an
// anonymous reporter the moment it lands in an audit payload — owners read those
// payloads raw via /api/audit-log and superadmins via the org detail. Strip it on
// write (here) AND on read (rows written before this guard still carry it). It is
// stripped unconditionally: the actor is already recorded in `actor_membership_id`,
// and a non-anonymous reporter is shown by name on the complaints page anyway.
export function scrubAuditPayload(targetType: string | null | undefined, payload: unknown) {
  if (targetType !== "complaint" || !payload || typeof payload !== "object") return payload;
  const scrubbed = { ...(payload as AnyRecord) };
  delete scrubbed.created_by_membership_id;
  return scrubbed;
}

export async function audit(
  context: DomainContext,
  input: {
    action: string;
    targetType: string;
    targetId?: string | null;
    note?: string | null;
    before?: any;
    after?: any;
  },
) {
  const organizationId = context.membership?.organization_id ?? context.organization?.id ?? null;
  const locationId = context.membership?.location_id ?? context.location?.id ?? null;
  if (!organizationId && !context.appUser?.id) return;

  await db()
    .from("audit_logs")
    .insert({
      organization_id: organizationId,
      location_id: locationId,
      actor_membership_id: context.membership?.id ?? null,
      actor_user_id: context.appUser?.id ?? null,
      action: input.action,
      target_type: input.targetType,
      target_id: isUuid(input.targetId) ? input.targetId : null,
      before_payload: scrubAuditPayload(input.targetType, input.before) ?? null,
      after_payload: scrubAuditPayload(input.targetType, input.after) ?? null,
      reason: normalizedText(input.note) || null,
    });
}

// Recipients are passed unawaited (a promise) so that a failed recipient lookup
// lands in the same try/catch as the insert. A notification is always a follow-up
// to an already-committed write, so neither failure may fail the request — but
// neither may be invisible either, or the queue silently stops moving.
export async function notifyMembers(
  context: DomainContext,
  membershipIds: string[] | Promise<string[]>,
  input: {
    title: string;
    message: string;
    sourceType: string;
    sourceId?: string | null;
    href?: string;
  },
) {
  try {
    // Never notify the actor about their own action — a manager reviewing their
    // own remote check-in, or assigning themselves a task, does not need telling.
    const actor = context.membership?.id;
    const unique = Array.from(
      new Set((await membershipIds).filter((id) => Boolean(id) && id !== actor)),
    );
    if (unique.length === 0) return;

    const rows = unique.map((recipient) => ({
      organization_id: context.membership?.organization_id ?? context.organization?.id,
      location_id: context.membership?.location_id ?? context.location?.id,
      recipient_membership_id: recipient,
      source_type: input.sourceType,
      source_id: isUuid(input.sourceId) ? input.sourceId : null,
      title: input.title,
      message: input.message,
      href: input.href ?? null,
    }));

    const { error } = await db().from("notifications").insert(rows);
    if (error) throw new Error(error.message);
  } catch (error) {
    console.error(
      `[notify] nobody was notified for ${input.sourceType} ${input.sourceId ?? "(no id)"}`,
      error,
    );
  }
}

// Throws on a lookup failure so "the query broke" is distinguishable from
// "this location genuinely has no manager" — notifyMembers logs either way.
export async function managerMembershipIds(
  locationId: string | null | undefined,
  includeOwners = true,
) {
  if (!locationId) return [];
  const { data, error } = await db()
    .from("memberships")
    .select("id,is_owner")
    .eq("location_id", locationId)
    .eq("status", "active")
    .eq("role", "manager");
  if (error) throw new Error(error.message);
  return (data ?? [])
    .filter((m: AnyRecord) => includeOwners || !m.is_owner)
    .map((m: AnyRecord) => m.id);
}

export async function ownerMembershipIds(locationId: string | null | undefined) {
  if (!locationId) return [];
  const { data, error } = await db()
    .from("memberships")
    .select("id")
    .eq("location_id", locationId)
    .eq("status", "active")
    .eq("role", "manager")
    .eq("is_owner", true);
  if (error) throw new Error(error.message);
  return (data ?? []).map((m: AnyRecord) => m.id);
}

async function markSourceNotificationsRead(
  sourceType: string,
  sourceId: string | null | undefined,
  recipientMembershipId?: string | null,
) {
  if (!sourceType || !isUuid(sourceId)) return;
  let query = db()
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("source_type", sourceType)
    .eq("source_id", sourceId)
    .is("read_at", null);
  if (recipientMembershipId) query = query.eq("recipient_membership_id", recipientMembershipId);
  await query;
}

function serializeNotification(row: AnyRecord) {
  return {
    id: row.id,
    title: row.title,
    message: row.message,
    href: row.href,
    sourceType: row.source_type,
    sourceId: row.source_id,
    createdAt: row.created_at,
    status: row.read_at ? "read" : "unread",
  };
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

function signupOtpSecret() {
  const secret =
    process.env.EMAIL_OTP_SECRET?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!secret) throw new Error("EMAIL_OTP_SECRET is required for signup email verification.");
  return secret;
}

function signupOtpHash(email: string, code: string) {
  return createHmac("sha256", signupOtpSecret()).update(`signup:${email}:${code}`).digest("hex");
}

function codesMatch(left: string, right: string) {
  const leftBuffer = Buffer.from(left, "hex");
  const rightBuffer = Buffer.from(right, "hex");
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

function generateSignupOtp() {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

function registrationOtpResponse() {
  return NextResponse.json({
    ok: true,
    otpRequired: true,
    message: "If this email is eligible, a verification code has been sent.",
    expiresInMinutes: SIGNUP_OTP_EXPIRES_MINUTES,
    resendAfterSeconds: SIGNUP_OTP_RESEND_SECONDS,
  });
}

function registrationIdentityKey(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function throttleRegistration(req: Request, action: "request" | "verify", email: string) {
  const resolved = resolveRequestIp(req as NextRequest);
  const ipKey =
    resolved.usable && resolved.ip ? registrationIdentityKey(resolved.ip) : "unresolved";
  const policies = [
    {
      key: `register:${action}:ip:${ipKey}`,
      limit: action === "request" ? REGISTER_REQUEST_PER_IP : REGISTER_VERIFY_PER_IP,
    },
    {
      key: `register:${action}:email:${registrationIdentityKey(email)}`,
      limit: action === "request" ? REGISTER_REQUEST_PER_EMAIL : REGISTER_VERIFY_PER_EMAIL,
    },
  ];

  for (const policy of policies) {
    const result = hitRateLimit(policy.key, policy.limit, REGISTER_THROTTLE_WINDOW_MS);
    if (!result.allowed) {
      return NextResponse.json(
        { error: "Too many registration attempts. Try again later." },
        {
          status: 429,
          headers: {
            "Cache-Control": "no-store",
            "Retry-After": String(Math.max(1, result.retryAfterSeconds)),
          },
        },
      );
    }
  }
  return null;
}

function isAuthAlreadyRegisteredError(error: unknown) {
  const message =
    error instanceof Error
      ? error.message
      : typeof (error as AnyRecord | null)?.message === "string"
        ? (error as AnyRecord).message
        : "";
  return message.toLowerCase().includes("already") && message.toLowerCase().includes("registered");
}

async function findAuthUserByEmail(admin: AnyRecord, email: string) {
  const { data: profile } = await db()
    .from("app_users")
    .select("auth_user_id")
    .eq("email", email)
    .maybeSingle();
  if (profile?.auth_user_id) {
    const { data } = await admin.auth.admin.getUserById(profile.auth_user_id);
    if (data?.user) return data.user;
  }

  // Fallback: a half-finished registration can leave an auth user with no
  // app_users row, so the paginated walk stays as the orphan-case backstop.
  for (let page = 1; page <= 10; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(error.message);
    const user = (data?.users ?? []).find(
      (candidate: AnyRecord) => normalizeEmail(candidate.email) === email,
    );
    if (user) return user;
    if ((data?.users ?? []).length < 1000) return null;
  }
  return null;
}

async function validateRegisterPayload(body: AnyRecord) {
  const email = normalizeEmail(body.email);
  const password = normalizedText(body.password);
  const fullName = normalizedText(body.name ?? body.fullName);
  const phone = normalizedText(body.phone);

  if (!fullName || !email || !phone || password.length < 6) {
    return {
      ok: false as const,
      response: jsonError("Full name, email, phone, and a 6 character password are required."),
    };
  }
  if (!isValidEmail(email))
    return { ok: false as const, response: jsonError("Enter a valid email address.") };

  const { data: existingProfile, error } = await db()
    .from("app_users")
    .select("id")
    .eq("email", email)
    .maybeSingle();

  if (error) return { ok: false as const, response: serverError(error, "Registration failed.") };
  return {
    ok: true as const,
    email,
    password,
    fullName,
    phone,
    existingProfile: Boolean(existingProfile),
  };
}

export async function handleRegisterRequestOtp(req: Request) {
  try {
    const body = await req.json();
    const tooLong = tooLongField(body);
    if (tooLong) return jsonError(tooLong);
    const email = normalizeEmail(body.email);
    const throttled = throttleRegistration(req, "request", email);
    if (throttled) return throttled;
    const payload = await validateRegisterPayload(body);
    if (!payload.ok) return payload.response;
    if (payload.existingProfile) return registrationOtpResponse();

    const admin = db();
    const now = new Date();
    const code = generateSignupOtp();
    const expiresAt = new Date(
      now.getTime() + SIGNUP_OTP_EXPIRES_MINUTES * 60 * 1000,
    ).toISOString();
    const otpRecord = {
      email: payload.email,
      purpose: "signup",
      otp_hash: signupOtpHash(payload.email, code),
      expires_at: expiresAt,
      metadata: { fullName: payload.fullName, phone: payload.phone },
    };
    const insertOtp = () => admin.from("email_otps").insert(otpRecord).select("*").single();

    let { data: otp, error: otpError } = await insertOtp();
    if (otpError?.code === "23505") {
      const { data: recentOtp, error: recentError } = await admin
        .from("email_otps")
        .select("id,created_at")
        .eq("email", payload.email)
        .eq("purpose", "signup")
        .is("consumed_at", null)
        .maybeSingle();

      if (recentError) throw new Error(recentError.message);
      if (!recentOtp) return registrationOtpResponse();

      const resendAfter = now.getTime() - SIGNUP_OTP_RESEND_SECONDS * 1000;
      if (new Date(recentOtp.created_at).getTime() >= resendAfter) return registrationOtpResponse();

      const consumedAt = new Date().toISOString();
      const { data: consumedOtp, error: consumeError } = await admin
        .from("email_otps")
        .update({ consumed_at: consumedAt, updated_at: consumedAt })
        .eq("id", recentOtp.id)
        .is("consumed_at", null)
        .select("id")
        .maybeSingle();

      if (consumeError) throw new Error(consumeError.message);
      if (!consumedOtp) return registrationOtpResponse();

      ({ data: otp, error: otpError } = await insertOtp());
      if (otpError?.code === "23505") return registrationOtpResponse();
    }

    if (otpError) throw new Error(otpError.message);

    try {
      await sendSignupOtpEmail({
        email: payload.email,
        name: payload.fullName,
        code,
        otpId: otp.id,
        expiresInMinutes: SIGNUP_OTP_EXPIRES_MINUTES,
      });
    } catch (error) {
      await admin
        .from("email_otps")
        .update({ consumed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq("id", otp.id);
      throw error;
    }

    return registrationOtpResponse();
  } catch (error) {
    return serverError(error, "Could not send verification code.");
  }
}

export async function handleRegisterVerify(req: Request) {
  try {
    const body = await req.json();
    const tooLong = tooLongField(body);
    if (tooLong) return jsonError(tooLong);
    const email = normalizeEmail(body.email);
    const throttled = throttleRegistration(req, "verify", email);
    if (throttled) return throttled;
    const payload = await validateRegisterPayload(body);
    if (!payload.ok) return payload.response;

    const code = normalizedText(body.otp ?? body.code).replace(/\s/g, "");
    if (!/^\d{6}$/.test(code)) return jsonError("Enter the 6 digit verification code.");
    if (payload.existingProfile)
      return jsonError("Verification code expired. Request a new code.", 400);

    const admin = db();
    const { data: otp, error: otpError } = await admin
      .from("email_otps")
      .select("*")
      .eq("email", payload.email)
      .eq("purpose", "signup")
      .is("consumed_at", null)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (otpError) throw new Error(otpError.message);
    if (!otp) return jsonError("Verification code expired. Request a new code.", 400);

    const { data: claimedOtps, error: claimError } = await admin.rpc("claim_email_otp_attempt", {
      p_otp_id: otp.id,
    });
    if (claimError) throw new Error(claimError.message);
    const claimedOtp = claimedOtps?.[0];
    if (!claimedOtp) return jsonError("Too many verification attempts. Request a new code.", 429);

    const expectedHash = signupOtpHash(payload.email, code);
    const isValidCode = codesMatch(expectedHash, claimedOtp.otp_hash);
    if (!isValidCode) return jsonError("Invalid verification code.", 400);

    const consumedAt = new Date().toISOString();
    await admin
      .from("email_otps")
      .update({ consumed_at: consumedAt, updated_at: consumedAt })
      .eq("id", claimedOtp.id);

    const { data, error } = await admin.auth.admin.createUser({
      email: payload.email,
      password: payload.password,
      email_confirm: true,
      user_metadata: { full_name: payload.fullName },
    });
    let authUser = data.user;

    if (error) {
      if (!isAuthAlreadyRegisteredError(error)) throw new Error(error.message);

      authUser = await findAuthUserByEmail(admin, payload.email);
      if (!authUser?.id) throw new Error(error.message);

      const { data: existingProfile, error: existingProfileError } = await admin
        .from("app_users")
        .select("id")
        .eq("auth_user_id", authUser.id)
        .maybeSingle();

      if (existingProfileError) throw new Error(existingProfileError.message);
      if (existingProfile)
        return jsonError("Registration could not be completed. Sign in or request a new code.");

      // The only way to reach this branch with no app_users row is an existing
      // Google-OAuth-only auth identity — never overwrite its password from here.
      return jsonError("Registration could not be completed. Sign in or request a new code.");
    }

    const userId = authUser?.id;
    if (!userId) throw new Error("Supabase did not return a user id.");

    const { data: appUser, error: profileError } = await admin
      .from("app_users")
      .upsert(
        {
          auth_user_id: userId,
          full_name: payload.fullName,
          email: payload.email,
          phone: payload.phone,
        },
        { onConflict: "auth_user_id" },
      )
      .select("*")
      .single();
    if (profileError) throw new Error(profileError.message);
    clearUserRecordsCache();

    await sendWelcomeEmail({
      userId: appUser.id,
      email: payload.email,
      name: payload.fullName,
    }).catch(() => null);

    return NextResponse.json({ ok: true });
  } catch (error) {
    return serverError(error, "Registration failed.");
  }
}

export const handleRegister = handleRegisterRequestOtp;

export async function handleCompleteProfile(req: Request) {
  const auth = await requireContext({ allowPending: true });
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const tooLong = tooLongField(body);
    if (tooLong) return jsonError(tooLong);
    const fullName = normalizedText(body.fullName ?? body.name);
    const phone = normalizedText(body.phone);
    // Bind the email to the verified auth identity — never let the client claim someone
    // else's address (which would block the real owner and hijack their billing mail).
    const email = normalizeEmail(auth.context.authUser.email ?? auth.context.appUser?.email);

    if (!fullName || !phone || !email)
      return jsonError("Full name, email, and phone are required.");

    const payload: AnyRecord = {
      auth_user_id: auth.context.authUser.id,
      full_name: fullName,
      email,
      phone,
    };

    if (auth.context.appUser?.system_role === "superadmin") payload.system_role = "superadmin";

    const { error } = await db().from("app_users").upsert(payload, { onConflict: "auth_user_id" });
    if (error) throw new Error(error.message);
    clearUserRecordsCache();

    return NextResponse.json({ ok: true });
  } catch (error) {
    return jsonError(safeMessage(error, "Failed to complete profile."), 500);
  }
}

export async function handleSetupOrganization(req: Request) {
  const auth = await requireContext({ allowPending: true });
  if (!auth.ok) return auth.response;
  if (!auth.context.appUser?.id || !auth.context.appUser?.full_name || !auth.context.appUser?.phone)
    return jsonError("Complete your profile before creating an organization.", 403);

  try {
    const body = await req.json();
    const tooLong = tooLongField(body);
    if (tooLong) return jsonError(tooLong);
    const companyName = normalizedText(body.companyName ?? body.name);
    // Fall back to the account email when the form leaves billing email blank (empty string, so `??` won't catch it).
    const billingEmail =
      normalizeEmail(body.billingEmail) ||
      normalizeEmail(auth.context.appUser.email ?? auth.context.authUser.email);
    const address = normalizedText(body.address);

    const missing = [
      !companyName && "company name",
      !billingEmail && "billing email",
      !address && "office address",
    ].filter((field): field is string => Boolean(field));
    if (missing.length)
      return jsonError(
        `Please provide the ${formatList(missing)} before creating the organization.`,
      );
    if (!isValidEmail(billingEmail)) return jsonError("Enter a valid billing email address.");
    if (
      body.timezone !== undefined &&
      normalizedText(body.timezone) &&
      !isValidTimeZone(normalizedText(body.timezone))
    )
      return jsonError("Enter a valid IANA timezone.");

    const admin = db();
    const { data: existingOpen, error: existingError } = await admin
      .from("memberships")
      .select("id,status")
      .eq("user_id", auth.context.appUser.id)
      .in("status", ["pending", "active"])
      .limit(1)
      .maybeSingle();
    if (existingError) throw new Error(existingError.message);
    if (existingOpen) return jsonError("You already have an open membership.", 409);

    const code = await uniqueInviteCode();
    const { data: organization, error: orgError } = await admin
      .from("organizations")
      .insert({
        name: companyName,
        billing_email: billingEmail,
        created_by_user_id: auth.context.appUser.id,
      })
      .select("*")
      .single();
    if (orgError) throw new Error(orgError.message);

    const { data: location, error: locationError } = await admin
      .from("locations")
      .insert({
        organization_id: organization.id,
        name: normalizedText(body.workspaceName) || companyName,
        address,
        timezone: normalizedText(body.timezone) || "Asia/Dhaka",
        office_start_time: normalizedText(body.officeStartTime) || "09:00",
        office_end_time: normalizedText(body.officeEndTime) || "17:00",
        weekend_days: sanitizeWeekendDays(body.weekendDays) ?? [5, 6],
        late_threshold_minutes: clampedNumberValue(body.lateThresholdMinutes, 15, 0, 1440),
        require_late_reason: Boolean(body.requireLateReason ?? true),
        remote_work_allowed: Boolean(body.remoteWorkAllowed ?? body.remoteWorkEnabled ?? false),
        remote_days_per_week: clampedNumberValue(body.remoteDaysPerWeek, 0, 0, 7),
        require_remote_approval: Boolean(body.requireManagerApproval ?? true),
        require_remote_reason: Boolean(body.requireRemoteReason ?? false),
        paid_sick_leaves_per_year: clampedNumberValue(body.paidSickLeavesPerYear, 0, 0, 365),
        paid_casual_leaves_per_year: clampedNumberValue(body.paidCasualLeavesPerYear, 0, 0, 365),
        invite_code: code,
        is_active: true,
      })
      .select("*")
      .single();
    if (locationError) {
      // Don't leave an orphaned organization behind (delete cascades to locations)
      await admin.from("organizations").delete().eq("id", organization.id);
      throw new Error(locationError.message);
    }

    const { data: membership, error: membershipError } = await admin
      .from("memberships")
      .insert({
        user_id: auth.context.appUser.id,
        organization_id: organization.id,
        location_id: location.id,
        role: "manager",
        status: "active",
        is_owner: true,
        approved_at: new Date().toISOString(),
        employee_id: null,
        department: null,
        designation: "Organization Owner",
        joining_date: null,
      })
      .select("*")
      .single();
    if (membershipError) {
      await admin.from("organizations").delete().eq("id", organization.id);
      // Two concurrent setup requests can pass the existing-membership check above; the
      // unique constraint is the backstop — surface it as a clean 409, not a 500.
      if (isUniqueConstraintError(membershipError))
        return jsonError("You already have an open membership.", 409);
      throw new Error(membershipError.message);
    }

    // The organization/location/membership are already durably committed at this point —
    // don't fail the whole request over this convenience field; log and move on.
    const { error: updateError } = await admin
      .from("app_users")
      .update({ active_membership_id: membership.id })
      .eq("id", auth.context.appUser.id);
    if (updateError)
      console.error(`[setup-organization] failed to set active_membership_id`, updateError);
    clearUserRecordsCache();

    const nextContext: DomainContext = {
      ...auth.context,
      appUser: auth.context.appUser,
      membership,
      organization,
      location,
      isManager: true,
      isOwner: true,
      role: "manager",
    };
    await audit(nextContext, {
      action: "organization.created",
      targetType: "organization",
      targetId: organization.id,
      after: organization,
    });

    const workspace = serializeLocation(location, organization, true);
    return NextResponse.json(
      {
        workspace: {
          ...workspace,
          organizationId: organization.id,
          membershipId: membership.id,
          role: "manager",
          status: "active",
        },
      },
      { status: 201 },
    );
  } catch (error) {
    return serverError(error, "Failed to create organization.");
  }
}

export async function handleCurrentMembership() {
  const auth = await requireContext({ allowPending: true });
  if (!auth.ok) return auth.response;
  const user = auth.context.appUser;
  const membershipActive = auth.context.membership?.status === "active";
  return NextResponse.json({
    user: user
      ? {
          id: user.id,
          name: user.full_name ?? "",
          email: user.email ?? "",
          phone: user.phone ?? "",
        }
      : null,
    membership: serializeMembership(auth.context.membership, user),
    organization: auth.context.organization
      ? membershipActive
        ? {
            id: auth.context.organization.id,
            name: auth.context.organization.name,
            billingEmail: auth.context.isOwner ? auth.context.organization.billing_email : "",
          }
        : { id: auth.context.organization.id, name: auth.context.organization.name }
      : null,
    location: auth.context.location
      ? membershipActive
        ? serializeLocation(auth.context.location, auth.context.organization, auth.context.isOwner)
        : { id: auth.context.location.id, name: auth.context.location.name }
      : null,
  });
}

export async function handleWorkspaceCurrent(req: NextRequest) {
  const auth = await requireActiveContext();
  if (!auth.ok) return auth.response;

  // requireActiveContext already loaded both rows; a GET serves them as-is.
  let organization = auth.context.organization;
  let location = auth.context.location;

  try {
    if (req.method === "PATCH") {
      if (!isOwner(auth.context))
        return jsonError("Only organization owners can edit office settings.", 403);
      const body = await req.json();
      const tooLong = tooLongField(body);
      if (tooLong) return jsonError(tooLong);
      const orgPatch: AnyRecord = {};
      const locPatch: AnyRecord = {};

      if (body.companyName ?? body.name)
        orgPatch.name = normalizedText(body.companyName ?? body.name);
      if (body.billingEmail) {
        if (!isValidEmail(body.billingEmail))
          return jsonError("Enter a valid billing email address.");
        orgPatch.billing_email = normalizeEmail(body.billingEmail);
      }
      if (body.address) locPatch.address = normalizedText(body.address);
      if (body.timezone) {
        if (!isValidTimeZone(normalizedText(body.timezone)))
          return jsonError("Enter a valid IANA timezone.");
        locPatch.timezone = normalizedText(body.timezone);
      }
      if (body.officeStartTime) locPatch.office_start_time = normalizedText(body.officeStartTime);
      if (body.officeEndTime) locPatch.office_end_time = normalizedText(body.officeEndTime);
      if (Array.isArray(body.weekendDays))
        locPatch.weekend_days = sanitizeWeekendDays(body.weekendDays);
      if (body.lateThresholdMinutes !== undefined)
        locPatch.late_threshold_minutes = clampedNumberValue(
          body.lateThresholdMinutes,
          15,
          0,
          1440,
        );
      if (body.remoteDaysPerWeek !== undefined)
        locPatch.remote_days_per_week = clampedNumberValue(body.remoteDaysPerWeek, 0, 0, 7);
      if (body.remoteWorkAllowed !== undefined)
        locPatch.remote_work_allowed = Boolean(body.remoteWorkAllowed);
      if (body.requireManagerApproval !== undefined)
        locPatch.require_remote_approval = Boolean(body.requireManagerApproval);
      if (body.requireRemoteReason !== undefined)
        locPatch.require_remote_reason = Boolean(body.requireRemoteReason);
      if (body.requireLateReason !== undefined)
        locPatch.require_late_reason = Boolean(body.requireLateReason);
      if (body.paidSickLeavesPerYear !== undefined)
        locPatch.paid_sick_leaves_per_year = clampedNumberValue(
          body.paidSickLeavesPerYear,
          0,
          0,
          365,
        );
      if (body.paidCasualLeavesPerYear !== undefined)
        locPatch.paid_casual_leaves_per_year = clampedNumberValue(
          body.paidCasualLeavesPerYear,
          0,
          0,
          365,
        );
      if (Array.isArray(body.scheduledBreaks))
        locPatch.scheduled_breaks = sanitizeScheduledBreaks(body.scheduledBreaks);

      const admin = db();
      // The updates return the new rows, so the response never needs a re-read.
      const [orgRes, locRes] = await Promise.all([
        Object.keys(orgPatch).length > 0
          ? admin
              .from("organizations")
              .update(orgPatch)
              .eq("id", auth.context.organization?.id)
              .select("*")
              .single()
          : Promise.resolve({ data: null, error: null }),
        Object.keys(locPatch).length > 0
          ? admin
              .from("locations")
              .update(locPatch)
              .eq("id", auth.context.location?.id)
              .select("*")
              .single()
          : Promise.resolve({ data: null, error: null }),
      ]);
      if (orgRes.error) throw new Error(orgRes.error.message);
      if (locRes.error) throw new Error(locRes.error.message);
      if (orgRes.data) organization = orgRes.data;
      if (locRes.data) location = locRes.data;
      // Every other route reads the org/location off the cached auth context.
      clearUserRecordsCache();

      await audit(auth.context, {
        action: "settings.updated",
        targetType: "location",
        targetId: auth.context.location?.id,
        after: { ...orgPatch, ...locPatch },
      });
    }

    return NextResponse.json({
      workspace: serializeLocation(location, organization, isOwner(auth.context)),
    });
  } catch (error) {
    return jsonError(safeMessage(error, "Failed to load workspace."), 500);
  }
}

export async function handleRefreshInviteCode() {
  const auth = await requireOwnerContext();
  if (!auth.ok) return auth.response;

  try {
    const code = await uniqueInviteCode();
    const { data, error } = await db()
      .from("locations")
      .update({ invite_code: code })
      .eq("id", auth.context.location?.id)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    clearUserRecordsCache();
    await audit(auth.context, {
      action: "invite.regenerated",
      targetType: "location",
      targetId: data.id,
      note: "Invite code regenerated.",
    });
    return NextResponse.json({ inviteCode: data.invite_code });
  } catch (error) {
    return jsonError(safeMessage(error, "Failed to refresh invite code."), 500);
  }
}

export async function handleJoinPreview(req: NextRequest) {
  const auth = await requireContext({ allowPending: true });
  if (!auth.ok) return auth.response;
  const throttled = throttleInviteLookup(req, "preview", auth.context.authUser.id);
  if (throttled) return throttled;

  try {
    const body = await req.json();
    const inviteCode = normalizedText(body.inviteCode).toUpperCase();
    const { data: location, error } = await db()
      .from("locations")
      .select("*")
      .eq("invite_code", inviteCode)
      .eq("is_active", true)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!location) return jsonError("No organization found for that invite code.", 404);

    const { data: organization, error: orgError } = await db()
      .from("organizations")
      .select("*")
      .eq("id", location.organization_id)
      .maybeSingle();
    if (orgError) throw new Error(orgError.message);
    if (!organization) return jsonError("Organization not found.", 404);

    return NextResponse.json({
      // No address: confirming the workspace by name is enough to decide whether to join,
      // and this route is reachable by any signed-in account with no membership.
      preview: {
        organizationName: organization.name,
        workspaceName: location.name,
      },
    });
  } catch (error) {
    return jsonError(safeMessage(error, "Failed to preview invite."), 500);
  }
}

export async function handleJoinWorkspace(req: NextRequest) {
  const auth = await requireContext({ allowPending: true });
  if (!auth.ok) return auth.response;
  if (!auth.context.appUser?.id || !auth.context.appUser?.full_name || !auth.context.appUser?.phone)
    return jsonError("Complete your profile before requesting workspace access.", 403);
  const throttled = throttleInviteLookup(req, "join", auth.context.authUser.id);
  if (throttled) return throttled;

  try {
    const body = await req.json();
    const tooLong = tooLongField(body);
    if (tooLong) return jsonError(tooLong);
    const inviteCode = normalizedText(body.inviteCode).toUpperCase();
    const employeeId = normalizedText(body.employeeId).toUpperCase().replace(/\s+/g, "");
    const department = normalizedText(body.department);
    const designation = normalizedText(body.designation);
    const address = normalizedText(body.address) || null;
    const bloodGroup = normalizeBloodGroup(body.bloodGroup ?? body.blood_group);
    if (bloodGroup === null) return jsonError("Select a valid blood group.");
    if (!inviteCode || !employeeId || !department || !designation)
      return jsonError("Invite code, employee ID, department, and designation are required.");

    const admin = db();
    const { data: existingOpen, error: existingError } = await admin
      .from("memberships")
      .select("id,status")
      .eq("user_id", auth.context.appUser.id)
      .in("status", ["pending", "active"])
      .limit(1)
      .maybeSingle();
    if (existingError) throw new Error(existingError.message);
    if (existingOpen) return jsonError("You already have an open membership request.", 409);

    const { data: location, error: locError } = await admin
      .from("locations")
      .select("*")
      .eq("invite_code", inviteCode)
      .eq("is_active", true)
      .maybeSingle();
    if (locError) throw new Error(locError.message);
    if (!location) return jsonError("No organization found for that invite code.", 404);

    const { data: organization, error: orgError } = await admin
      .from("organizations")
      .select("*")
      .eq("id", location.organization_id)
      .maybeSingle();
    if (orgError) throw new Error(orgError.message);
    if (!organization) return jsonError("Organization not found.", 404);

    const { data: membership, error: membershipError } = await admin
      .from("memberships")
      .insert({
        user_id: auth.context.appUser.id,
        organization_id: organization.id,
        location_id: location.id,
        employee_id: employeeId,
        department,
        designation,
        address,
        blood_group: bloodGroup || null,
        joining_date: normalizedText(body.joiningDate) || null,
        invite_code_used: inviteCode,
        role: "employee",
        status: "pending",
        is_owner: false,
      })
      .select("*")
      .single();
    if (membershipError) {
      if (isUniqueConstraintError(membershipError)) {
        return jsonError(
          "That employee ID or membership request already exists. Check your details and try again.",
          409,
        );
      }
      throw new Error(membershipError.message);
    }
    clearUserRecordsCache();

    await notifyMembers(
      { ...auth.context, membership, organization, location, role: "onboarding" },
      managerMembershipIds(location.id),
      {
        title: "New join request",
        message: `${auth.context.appUser.full_name} requested access.`,
        sourceType: "membership",
        sourceId: membership.id,
        href: "/inbox",
      },
    );

    return NextResponse.json(
      {
        message: "Your join request is waiting for manager approval.",
        workspace: {
          ...serializeLocation(location, organization),
          organizationId: organization.id,
          membershipId: membership.id,
          role: "employee",
          status: "pending",
        },
      },
      { status: 201 },
    );
  } catch (error) {
    return jsonError(safeMessage(error, "Failed to request workspace access."), 500);
  }
}

export async function handleMembershipAction(req: Request, membershipId: string) {
  const auth = await requireManagerContext();
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json().catch(() => ({}));
    const tooLong = tooLongField(body);
    if (tooLong) return jsonError(tooLong);
    const action = normalizedText(body.action || (req.method === "PATCH" ? "update" : ""));
    const admin = db();
    const { data: target, error: targetError } = await admin
      .from("memberships")
      .select("*")
      .eq("id", membershipId)
      .maybeSingle();
    if (targetError) throw new Error(targetError.message);
    if (!target) return jsonError("Membership not found.", 404);
    if (!canManageTarget(auth.context, target))
      return jsonError("You do not have permission to update this member.", 403);
    // Approve/reject are join-request decisions. Without a pending-status guard a manager
    // could reject an active employee (locking them out) or approve a deactivated one.
    if ((action === "approve" || action === "reject") && target.status !== "pending")
      return jsonError("Only pending join requests can be approved or rejected.", 409);

    const patch: AnyRecord = {};
    const now = new Date().toISOString();

    if (action === "approve") {
      patch.status = "active";
      patch.approved_at = now;
      patch.approved_by_membership_id = auth.context.membership?.id ?? null;
    } else if (action === "reject") {
      patch.status = "rejected";
      patch.rejected_at = now;
      patch.rejected_by_membership_id = auth.context.membership?.id ?? null;
      patch.rejection_note =
        normalizedText(body.rejectionNote ?? body.note ?? body.reviewNote) ||
        "Rejected by manager.";
    } else if (action === "deactivate") {
      if (!isOwner(auth.context)) return jsonError("Only owners can deactivate members.", 403);
      if (target.is_owner) {
        const { count } = await admin
          .from("memberships")
          .select("id", { count: "exact", head: true })
          .eq("organization_id", target.organization_id)
          .eq("location_id", target.location_id)
          .eq("status", "active")
          .eq("is_owner", true);
        if ((count ?? 0) <= 1)
          return jsonError("The last active owner cannot be deactivated.", 409);
      }
      patch.status = "deactivated";
      patch.deactivated_at = now;
      patch.deactivated_by_membership_id = auth.context.membership?.id ?? null;
      patch.deactivation_note = normalizedText(body.note) || null;
    } else if (action === "promote") {
      if (!isOwner(auth.context)) return jsonError("Only owners can promote members.", 403);
      patch.role = "manager";
    } else if (action === "demote") {
      if (!isOwner(auth.context)) return jsonError("Only owners can demote managers.", 403);
      if (target.is_owner)
        return jsonError("Revoke owner access before demoting this manager.", 409);
      patch.role = "employee";
    } else if (action === "grant_owner") {
      if (!isOwner(auth.context)) return jsonError("Only owners can grant owner access.", 403);
      patch.role = "manager";
      patch.is_owner = true;
    } else if (action === "revoke_owner") {
      if (!isOwner(auth.context)) return jsonError("Only owners can revoke owner access.", 403);
      const { count } = await admin
        .from("memberships")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", target.organization_id)
        .eq("location_id", target.location_id)
        .eq("status", "active")
        .eq("is_owner", true);
      if ((count ?? 0) <= 1 && target.is_owner)
        return jsonError("The last active owner cannot lose owner access.", 409);
      patch.is_owner = false;
    } else {
      if (body.employeeId !== undefined)
        patch.employee_id =
          normalizedText(body.employeeId).toUpperCase().replace(/\s+/g, "") || null;
      if (body.department !== undefined) patch.department = normalizedText(body.department) || null;
      if (body.designation !== undefined)
        patch.designation = normalizedText(body.designation) || null;
      if (body.address !== undefined) patch.address = normalizedText(body.address) || null;
      if (body.bloodGroup !== undefined || body.blood_group !== undefined) {
        const bloodGroup = normalizeBloodGroup(body.bloodGroup ?? body.blood_group);
        if (bloodGroup === null) return jsonError("Select a valid blood group.");
        patch.blood_group = bloodGroup || null;
      }
      if (body.joiningDate !== undefined)
        patch.joining_date = normalizedText(body.joiningDate) || null;
    }

    // Approve/reject are compare-and-set on the pending status: the guard above can pass for
    // two concurrent requests before either commits, so the update itself must re-check
    // status = "pending" and no-op (409) for the loser rather than blindly overwriting
    // whatever the winner already committed.
    const isPendingDecision = action === "approve" || action === "reject";
    let updateQuery = admin.from("memberships").update(patch).eq("id", membershipId);
    if (isPendingDecision) updateQuery = updateQuery.eq("status", "pending");
    const { data: updated, error: updateError } = await updateQuery.select("*").maybeSingle();
    if (updateError) {
      if (isUniqueConstraintError(updateError)) {
        return jsonError("That employee ID is already assigned in this organization.", 409);
      }
      throw new Error(updateError.message);
    }
    if (!updated)
      return jsonError("Only pending join requests can be approved or rejected.", 409);

    if (updated.status === "active")
      await admin
        .from("app_users")
        .update({ active_membership_id: updated.id })
        .eq("id", updated.user_id);
    if (["rejected", "deactivated"].includes(updated.status))
      await admin
        .from("app_users")
        .update({ active_membership_id: null })
        .eq("id", updated.user_id)
        .eq("active_membership_id", updated.id);
    // Role/status/owner changes land here — the target user's cached context must go.
    clearUserRecordsCache();

    await audit(auth.context, {
      action: `membership.${action || "updated"}`,
      targetType: "membership",
      targetId: updated.id,
      before: target,
      after: updated,
      note: normalizedText(body.reviewNote ?? body.note),
    });
    await markSourceNotificationsRead("membership", updated.id);
    // Tell the member what was decided about them. A rejected/deactivated member is
    // deliberately skipped: every notification read path goes through
    // requireActiveContext, which 403s them, so the row would be write-only — their
    // status is shown on /setup-office instead.
    if (action === "approve")
      await notifyMembers(auth.context, [updated.id], {
        title: "Join request approved",
        message: `You were approved to join ${auth.context.location?.name ?? "the workspace"}.`,
        sourceType: "membership",
        sourceId: updated.id,
        href: "/employee-dashboard",
      });
    else if (["promote", "demote", "grant_owner", "revoke_owner"].includes(action))
      await notifyMembers(auth.context, [updated.id], {
        title: "Your access changed",
        message: `You are now ${updated.is_owner ? "an owner" : updated.role === "manager" ? "a manager" : "an employee"} in this workspace.`,
        sourceType: "membership",
        sourceId: updated.id,
        href: "/my-profile",
      });
    const users = await getAppUsersById([updated.user_id]);
    return NextResponse.json({
      membership: serializeMembership(updated, users.get(updated.user_id)),
    });
  } catch (error) {
    return jsonError(safeMessage(error, "Failed to update member."), 500);
  }
}

function normalizeTaskStatus(value: unknown) {
  const status = normalizedText(value);
  if (["backlog", "todo", "in_progress", "done"].includes(status)) return status;
  if (status === "blocked") return "in_progress";
  return "todo";
}

function normalizeComplaintCategory(value: unknown) {
  const category = normalizedText(value);
  const map: Record<string, string> = {
    office_issue: "office",
    hr_issue: "hr",
    technical_issue: "technical",
    management_issue: "general",
  };
  if (["general", "hr", "technical", "office", "other"].includes(category)) return category;
  return map[category] ?? "general";
}

// Day-statuses returned by get_member_day_status that don't represent an expected
// working day for the member (weekend/holiday/not-yet-joined) — excluded from rosters.
const NON_ROSTER_DAY_STATUSES = new Set(["not_active", "weekend", "holiday"]);

// Maps get_member_day_status's day_status to the tracker's five-bucket status used
// by the daily tracker and employee profile attendance counts.
function trackerStatusFromDayStatus(dayStatus: string): "present" | "late" | "remote" | "on_leave" | "absent" {
  if (["late", "late_pending"].includes(dayStatus)) return "late";
  if (["remote", "remote_pending", "remote_approved"].includes(dayStatus)) return "remote";
  if (dayStatus === "approved_leave") return "on_leave";
  if (["absent", "remote_rejected", "half_day_absent"].includes(dayStatus)) return "absent";
  return "present";
}

const ATTENDANCE_UI_STATUSES = ["present", "remote", "late", "on_leave", "absent"];

function attendanceUiStatus(row: AnyRecord) {
  if (!row) return "absent";
  if (row.remote_approval_status === "pending") return "remote";
  if (row.remote_approval_status === "rejected") return "absent";
  if (row.check_in_mode === "remote") return "remote";
  if (row.late_review_status === "excused") return "present";
  if (row.late_by_minutes > 0 || ["pending", "kept_late"].includes(row.late_review_status))
    return "late";
  return "present";
}

export function serializeAttendance(
  row: AnyRecord,
  user?: AnyRecord | null,
  membership?: AnyRecord | null,
) {
  const status = attendanceUiStatus(row);
  return {
    id: row.id,
    _id: row.id,
    date: row.attendance_date,
    userId: membership?.user_id ?? row.user_id ?? "",
    membershipId: row.membership_id,
    userName: user?.full_name ?? membership?.name ?? "Workspace user",
    status,
    remoteApprovalStatus: row.remote_approval_status ?? "not_required",
    lateExcuseStatus: row.late_review_status ?? "not_required",
    lateReason: row.late_reason ?? undefined,
    checkIn: row.check_in_at,
    checkOut: row.check_out_at,
    note: row.remote_reason ?? row.late_reason ?? undefined,
    managerApproved: !["pending", "rejected"].includes(
      row.remote_approval_status ?? "not_required",
    ),
    isEarlyLeave: false,
    missingCheckoutStatus: row.missing_checkout_status ?? "not_required",
  };
}

function nextDateKey(dateKey: string) {
  const date = parseIsoDateKey(dateKey);
  if (!date) return null;
  date.setUTCDate(date.getUTCDate() + 1);
  return todayKey(date);
}

export function shouldMarkMissingCheckoutPending(
  record: {
    attendance_date?: unknown;
    check_in_at?: unknown;
    check_out_at?: unknown;
    missing_checkout_status?: unknown;
  },
  location: {
    office_start_time?: unknown;
    office_end_time?: unknown;
    timezone?: string | null;
  },
  now = new Date(),
) {
  if (
    !record.check_in_at ||
    record.check_out_at ||
    (record.missing_checkout_status != null && record.missing_checkout_status !== "not_required")
  )
    return false;

  const checkIn = new Date(String(record.check_in_at));
  if (Number.isNaN(checkIn.getTime())) return false;

  const timezone = location.timezone || "UTC";
  const startParts = String(location.office_start_time || "09:00")
    .split(":")
    .map(Number);
  const endParts = String(location.office_end_time || "17:00")
    .split(":")
    .map(Number);
  const startMinutes = startParts[0] * 60 + startParts[1];
  const endMinutes = endParts[0] * 60 + endParts[1];
  if (!Number.isFinite(startMinutes) || !Number.isFinite(endMinutes)) return false;

  const checkInTime = timePartsInTimeZone(checkIn, timezone);
  const checkInMinutes = checkInTime.hour * 60 + checkInTime.minute;
  const checkInDate = dateKeyInTimeZone(checkIn, timezone) || String(record.attendance_date);
  const overnightShift = endMinutes < startMinutes;
  const closingDate =
    overnightShift && checkInMinutes >= startMinutes ? nextDateKey(checkInDate) : checkInDate;
  if (!closingDate) return false;

  const currentDate = dateKeyInTimeZone(now, timezone);
  if (currentDate !== closingDate) return currentDate > closingDate;
  const currentTime = timePartsInTimeZone(now, timezone);
  return currentTime.hour * 60 + currentTime.minute > endMinutes;
}

async function markMissingCheckoutsPending(
  admin: AnyRecord,
  locationId: string | null | undefined,
  location: AnyRecord | null,
  now = new Date(),
) {
  if (!locationId || !location) return;
  const { data, error } = await admin
    .from("attendance_records")
    .select("id, attendance_date, check_in_at, check_out_at, missing_checkout_status")
    .eq("location_id", locationId)
    .is("check_out_at", null)
    .eq("missing_checkout_status", "not_required");
  if (error) throw new Error(error.message);

  const pendingIds = (data ?? [])
    .filter((record: AnyRecord) => shouldMarkMissingCheckoutPending(record, location, now))
    .map((record: AnyRecord) => record.id);
  if (pendingIds.length === 0) return;

  const { error: updateError } = await admin
    .from("attendance_records")
    .update({ missing_checkout_status: "pending" })
    .eq("location_id", locationId)
    .in("id", pendingIds)
    .is("check_out_at", null)
    .eq("missing_checkout_status", "not_required");
  if (updateError) throw new Error(updateError.message);
}

// The work week starts the day after the configured weekend ends, not a hardcoded
// Monday — so a quota bucket lines up with an office's actual weekend (e.g. Fri/Sat)
// instead of Western Mon-Sun.
function weekRangeForDateKey(dateKey: string, weekendDays?: unknown) {
  const sortedWeekend = sanitizeWeekendDays(weekendDays) ?? [];
  const weekStartDay = sortedWeekend.length > 0 ? (Math.max(...sortedWeekend) + 1) % 7 : 1;
  const current = new Date(`${dateKey}T00:00:00Z`);
  const offset = (current.getUTCDay() - weekStartDay + 7) % 7;
  const start = new Date(current);
  start.setUTCDate(current.getUTCDate() - offset);
  const end = new Date(start);
  end.setUTCDate(start.getUTCDate() + 6);
  return { start: todayKey(start), end: todayKey(end) };
}

function calculateLateMinutes(location: AnyRecord | null, now = new Date()) {
  if (!location?.office_start_time) return 0;
  const [hh, mm] = String(location.office_start_time)
    .split(":")
    .map((value) => Number(value));
  const current = timePartsInTimeZone(now, location.timezone);
  const startMinutes = (Number.isFinite(hh) ? hh : 9) * 60 + (Number.isFinite(mm) ? mm : 0);
  const currentMinutes = current.hour * 60 + current.minute;
  const threshold = numberValue(location.late_threshold_minutes, 0);
  const minutes = currentMinutes - startMinutes;
  return minutes > threshold ? minutes : 0;
}

const ATTENDANCE_REVIEW_OUTCOME: Record<string, string> = {
  approve_remote: "remote work approved",
  reject_remote: "remote work rejected",
  excuse_late: "late arrival excused",
  keep_late: "kept as late",
  review_missing_checkout: "missing checkout reviewed",
};

type AttendanceReviewTransition = {
  pendingField: "remote_approval_status" | "late_review_status" | "missing_checkout_status";
  patch: AnyRecord;
};

export function attendanceReviewTransition(
  action: unknown,
  reviewerMembershipId: string | null,
  reviewedAt: string,
  note?: unknown,
): AttendanceReviewTransition | null {
  if (action === "approve_remote")
    return {
      pendingField: "remote_approval_status",
      patch: {
        remote_approval_status: "approved",
        remote_reviewed_by_membership_id: reviewerMembershipId,
        remote_reviewed_at: reviewedAt,
      },
    };
  if (action === "reject_remote")
    return {
      pendingField: "remote_approval_status",
      patch: {
        remote_approval_status: "rejected",
        remote_reviewed_by_membership_id: reviewerMembershipId,
        remote_reviewed_at: reviewedAt,
        remote_rejection_note: normalizedText(note) || "Remote work rejected.",
      },
    };
  if (action === "excuse_late")
    return {
      pendingField: "late_review_status",
      patch: {
        late_review_status: "excused",
        late_reviewed_by_membership_id: reviewerMembershipId,
        late_reviewed_at: reviewedAt,
      },
    };
  if (action === "keep_late")
    return {
      pendingField: "late_review_status",
      patch: {
        late_review_status: "kept_late",
        late_reviewed_by_membership_id: reviewerMembershipId,
        late_reviewed_at: reviewedAt,
      },
    };
  if (action === "review_missing_checkout")
    return {
      pendingField: "missing_checkout_status",
      patch: {
        missing_checkout_status: "reviewed",
        missing_checkout_reviewed_by_membership_id: reviewerMembershipId,
        missing_checkout_reviewed_at: reviewedAt,
      },
    };
  return null;
}

export async function handleAttendance(req: NextRequest) {
  const auth = await requireActiveContext();
  if (!auth.ok) return auth.response;

  const admin = db();
  try {
    if (req.method === "GET") {
      let query = admin
        .from("attendance_records")
        .select("*")
        .eq("location_id", auth.context.membership?.location_id)
        .order("attendance_date", { ascending: false })
        .limit(250);
      if (auth.context.role === "employee")
        query = query.eq("membership_id", auth.context.membership?.id);
      const [{ data, error }, memberships] = await Promise.all([
        query,
        getRawMembershipsForLocation(auth.context.membership?.location_id, [
          "active",
          "deactivated",
        ]),
      ]);
      if (error) throw new Error(error.message);

      const mMap = new Map<string, AnyRecord>(memberships.map((m: AnyRecord) => [m.id, m]));
      const users = await getAppUsersById(memberships.map((m: AnyRecord) => m.user_id));
      return NextResponse.json({
        attendance: (data ?? []).map((row: AnyRecord) =>
          serializeAttendance(
            row,
            users.get(mMap.get(row.membership_id)?.user_id),
            mMap.get(row.membership_id),
          ),
        ),
      });
    }

    if (req.method === "POST") {
      if (auth.context.isOwner)
        return jsonError("Organization owners are exempt from attendance tracking.", 400);
      const body = await req.json();
      const tooLong = tooLongField(body);
      if (tooLong) return jsonError(tooLong);
      const checkInMode = normalizedText(body.checkInType ?? body.check_in_mode).toLowerCase();
      if (!["office", "remote"].includes(checkInMode))
        return jsonError("Choose Office check-in or Remote check-in.");

      const now = new Date();
      const attendanceDate = dateKeyInTimeZone(now, auth.context.location?.timezone);
      const requestIp = resolveRequestIp(req);
      const remoteReason = normalizedText(body.remoteReason ?? body.note);
      const lateReason = normalizedText(body.lateReason ?? body.note);
      let officeNetworkStatus: Awaited<ReturnType<typeof getOfficeNetworkStatus>> | null = null;

      const existingQuery = admin
        .from("attendance_records")
        .select("*")
        .eq("membership_id", auth.context.membership?.id)
        .eq("attendance_date", attendanceDate);

      const { data: existing, error: existingError } = await existingQuery.maybeSingle();
      if (existingError) throw new Error(existingError.message);
      // A rejected remote check-in is not a finished day — rejection means "don't work
      // remote, come in", so an office check-in has to be able to replace it. Without
      // this the day is locked as absent even after the employee shows up on site.
      const convertingRejectedRemote =
        Boolean(existing) &&
        checkInMode === "office" &&
        existing.check_in_mode === "remote" &&
        existing.remote_approval_status === "rejected";
      if (existing && !convertingRejectedRemote) {
        return NextResponse.json({
          attendance: serializeAttendance(existing, auth.context.appUser, auth.context.membership),
          alreadyCheckedIn: true,
        });
      }

      if (checkInMode === "office") {
        const networkCheck = await ensureOfficeNetworkForCheckIn(auth.context, req);
        officeNetworkStatus = networkCheck.status;
        if (!networkCheck.ok) {
          return NextResponse.json(
            {
              error:
                networkCheck.status.message ||
                "You are not connected to an approved office network.",
              code: "OFFICE_NETWORK_REQUIRED",
              remoteWorkAllowed: networkCheck.status.remoteWorkAllowed,
              remoteCheckInAvailable: networkCheck.status.remoteCheckInAvailable,
              currentIpMasked: networkCheck.status.currentIpMasked,
            },
            { status: 403 },
          );
        }
      }

      if (checkInMode === "remote") {
        const remoteAllowed = Boolean(auth.context.location?.remote_work_allowed);
        if (!remoteAllowed) {
          await logCheckInAttempt(
            auth.context,
            req,
            "remote",
            false,
            "REMOTE_CHECKIN_DISABLED",
            "Remote check-in is not enabled for this office.",
          );
          return NextResponse.json(
            {
              error: "Remote check-in is not enabled for this office.",
              code: "REMOTE_CHECKIN_DISABLED",
            },
            { status: 403 },
          );
        }

        if (auth.context.location?.require_remote_reason && !remoteReason) {
          await logCheckInAttempt(
            auth.context,
            req,
            "remote",
            false,
            "REMOTE_REASON_REQUIRED",
            "Remote check-in requires a reason.",
          );
          return NextResponse.json(
            { error: "Remote check-in requires a reason.", code: "REMOTE_REASON_REQUIRED" },
            { status: 400 },
          );
        }

        const weeklyLimit = numberValue(auth.context.location?.remote_days_per_week, 0);
        if (weeklyLimit > 0) {
          const { start, end } = weekRangeForDateKey(
            attendanceDate,
            auth.context.location?.weekend_days,
          );
          const { count, error: countError } = await admin
            .from("attendance_records")
            .select("id", { count: "exact", head: true })
            .eq("membership_id", auth.context.membership?.id)
            .eq("check_in_mode", "remote")
            .neq("remote_approval_status", "rejected")
            .gte("attendance_date", start)
            .lte("attendance_date", end);

          if (countError) throw new Error(countError.message);
          if ((count ?? 0) >= weeklyLimit) {
            await logCheckInAttempt(
              auth.context,
              req,
              "remote",
              false,
              "REMOTE_WEEKLY_LIMIT_REACHED",
              "You have reached this week's remote check-in limit.",
            );
            return NextResponse.json(
              {
                error: "You have reached this week's remote check-in limit.",
                code: "REMOTE_WEEKLY_LIMIT_REACHED",
              },
              { status: 403 },
            );
          }
        }
      }

      const lateByMinutes = calculateLateMinutes(auth.context.location, now);

      if (auth.context.location?.require_late_reason && lateByMinutes > 0 && !lateReason) {
        await logCheckInAttempt(
          auth.context,
          req,
          checkInMode as "office" | "remote",
          false,
          "LATE_REASON_REQUIRED",
          "A reason is required for late check-in.",
        );
        return NextResponse.json(
          { error: "A reason is required for late check-in.", code: "LATE_REASON_REQUIRED" },
          { status: 400 },
        );
      }

      const remoteNeedsApproval =
        checkInMode === "remote" && auth.context.location?.require_remote_approval !== false;
      const lateNeedsReview = lateByMinutes > 0;
      // "not_checked" rather than a made-up "protection_disabled": the column's CHECK
      // constraint (202606100001_office_network_checkin_vercel.sql) only accepts
      // not_checked / approved_office_network / not_approved_office_network /
      // remote_allowed / remote_blocked / owner_exempt, so the old value made every
      // office check-in 500 whenever office-network protection was turned off. The
      // human explanation is already carried by network_verification_message.
      const networkVerificationStatus =
        checkInMode === "office"
          ? officeNetworkStatus?.officeNetworkCheckinEnabled
            ? "approved_office_network"
            : "not_checked"
          : "remote_allowed";
      const networkVerificationMessage =
        checkInMode === "office"
          ? (officeNetworkStatus?.message ??
            "Office network protection is turned off. Office check-in is currently allowed from any internet connection.")
          : "Remote check-in policy allowed.";

      const row = {
        organization_id: auth.context.membership?.organization_id,
        location_id: auth.context.membership?.location_id,
        membership_id: auth.context.membership?.id,
        attendance_date: attendanceDate,
        check_in_mode: checkInMode,
        check_in_at: now.toISOString(),
        late_by_minutes: lateByMinutes,
        late_reason: lateNeedsReview ? lateReason || null : null,
        late_review_status: lateNeedsReview ? "pending" : "not_required",
        remote_reason: checkInMode === "remote" ? remoteReason || null : null,
        remote_approval_status: remoteNeedsApproval ? "pending" : "not_required",
        missing_checkout_status: "not_required",
        check_in_ip: requestIp.usable ? requestIp.ip : null,
        check_in_ip_masked: maskIp(requestIp.ip),
        office_network_id:
          checkInMode === "office" ? (officeNetworkStatus?.matchedNetworkId ?? null) : null,
        network_verification_status: networkVerificationStatus,
        network_verification_message: networkVerificationMessage,
        check_in_user_agent: req.headers.get("user-agent"),
      };

      if (convertingRejectedRemote) {
        // Rewrite the rejected remote row as today's office check-in. `row` already
        // clears the remote reason/approval fields; the reviewer's verdict metadata
        // and any stale checkout have to go too, or the day still resolves as
        // remote_rejected. The status filter is a CAS guard so a manager approving
        // the remote day in the same instant is not silently overwritten.
        const { data: converted, error: convertError } = await admin
          .from("attendance_records")
          .update({
            ...row,
            remote_reviewed_by_membership_id: null,
            remote_reviewed_at: null,
            remote_rejection_note: null,
            check_out_at: null,
          })
          .eq("id", existing.id)
          .eq("remote_approval_status", "rejected")
          .select("*")
          .maybeSingle();
        if (convertError) throw new Error(convertError.message);
        if (!converted)
          return jsonError("This record was just updated by a manager. Reload and try again.", 409);
        return NextResponse.json({
          attendance: serializeAttendance(converted, auth.context.appUser, auth.context.membership),
        });
      }

      const { data, error } = await admin
        .from("attendance_records")
        .insert(row)
        .select("*")
        .single();
      if (error) {
        if (isUniqueConstraintError(error, "attendance_one_record_per_member_date")) {
          const { data: duplicate, error: duplicateError } = await admin
            .from("attendance_records")
            .select("*")
            .eq("membership_id", auth.context.membership?.id)
            .eq("attendance_date", attendanceDate)
            .maybeSingle();
          if (duplicateError) throw new Error(duplicateError.message);
          if (duplicate) {
            return NextResponse.json({
              attendance: serializeAttendance(
                duplicate,
                auth.context.appUser,
                auth.context.membership,
              ),
              alreadyCheckedIn: true,
            });
          }
        }
        throw new Error(error.message);
      }

      if (remoteNeedsApproval || lateNeedsReview) {
        await notifyMembers(
          auth.context,
          managerMembershipIds(auth.context.membership?.location_id),
          {
            title: remoteNeedsApproval
              ? "Remote check-in needs review"
              : "Late check-in needs review",
            message: `${auth.context.appUser?.full_name ?? "A team member"} submitted an attendance exception.`,
            sourceType: remoteNeedsApproval ? "attendance_remote" : "attendance_late",
            sourceId: data.id,
            href: "/inbox",
          },
        );
      }

      return NextResponse.json(
        { attendance: serializeAttendance(data, auth.context.appUser, auth.context.membership) },
        { status: 201 },
      );
    }

    if (req.method === "PATCH") {
      const body = await req.json();
      const tooLong = tooLongField(body);
      if (tooLong) return jsonError(tooLong);
      const attendanceId = normalizedText(body.attendanceId);
      if (!attendanceId) return jsonError("Attendance id is required.");

      const { data: original, error: readError } = await admin
        .from("attendance_records")
        .select("*")
        .eq("id", attendanceId)
        .maybeSingle();
      if (readError) throw new Error(readError.message);
      if (!original) return jsonError("Attendance record not found.", 404);
      // Tenant-scope: the admin client bypasses RLS, so a foreign attendance id must 404
      // rather than be checkout-able / reviewable cross-tenant. Superadmins act platform-wide.
      if (
        !auth.context.isSuperadmin &&
        original.location_id !== auth.context.membership?.location_id
      )
        return jsonError("Attendance record not found.", 404);

      if (body.action === "checkout" || !body.action) {
        if (original.membership_id !== auth.context.membership?.id)
          return jsonError("You can only check out your own attendance.", 403);
        if (original.check_out_at) return jsonError("This attendance record is already checked out.", 409);
        const today = dateKeyInTimeZone(new Date(), auth.context.location?.timezone);
        if (original.attendance_date !== today)
          return jsonError("You can only check out today's attendance record.", 403);
        const { data, error } = await admin
          .from("attendance_records")
          .update({
            check_out_at: new Date().toISOString(),
          })
          .eq("id", attendanceId)
          .is("check_out_at", null)
          .select("*")
          .maybeSingle();
        if (error) throw new Error(error.message);

        let checkedOut = data;
        if (!checkedOut) {
          // Another request won the compare-and-set. Return that committed row
          // so concurrent double-clicks receive the same idempotent outcome.
          const { data: latest, error: latestError } = await admin
            .from("attendance_records")
            .select("*")
            .eq("id", attendanceId)
            .maybeSingle();
          if (latestError) throw new Error(latestError.message);
          if (!latest) return jsonError("Attendance record not found.", 404);
          if (!latest.check_out_at)
            return jsonError("Attendance checkout could not be claimed.", 409);
          checkedOut = latest;
        }
        return NextResponse.json({
          attendance: serializeAttendance(
            checkedOut,
            auth.context.appUser,
            auth.context.membership,
          ),
        });
      }

      if (!auth.context.isManager) return jsonError("Only managers can review attendance.", 403);
      if (original.membership_id === auth.context.membership?.id)
        return jsonError("Cannot review your own attendance.", 403);
      const now = new Date().toISOString();
      const transition = attendanceReviewTransition(
        body.action,
        auth.context.membership?.id ?? null,
        now,
        body.note,
      );
      if (!transition) return jsonError("Unsupported attendance action.", 400);
      if (original[transition.pendingField] !== "pending")
        return jsonError("This attendance exception has already been reviewed.", 409);
      const { data, error } = await admin
        .from("attendance_records")
        .update(transition.patch)
        .eq("id", attendanceId)
        .eq(transition.pendingField, "pending")
        .select("*")
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return jsonError("This attendance exception has already been reviewed.", 409);
      await audit(auth.context, {
        action: `attendance.${body.action}`,
        targetType: "attendance_record",
        targetId: data.id,
        before: original,
        after: data,
        note: normalizedText(body.note),
      });
      const sourceType =
        body.action === "approve_remote" || body.action === "reject_remote"
          ? "attendance_remote"
          : body.action === "excuse_late" || body.action === "keep_late"
            ? "attendance_late"
            : "attendance_missing_checkout";
      await markSourceNotificationsRead(sourceType, data.id);
      await notifyMembers(auth.context, [data.membership_id], {
        title: "Attendance reviewed",
        message: `Your ${data.attendance_date} record was reviewed: ${ATTENDANCE_REVIEW_OUTCOME[body.action] ?? "updated"}.`,
        sourceType,
        sourceId: data.id,
        href: "/attendance",
      });
      const { data: reviewedMembership, error: membershipError } = await admin
        .from("memberships")
        .select("*")
        .eq("id", data.membership_id)
        .maybeSingle();
      if (membershipError) throw new Error(membershipError.message);
      const reviewedUsers = reviewedMembership
        ? await getAppUsersById([reviewedMembership.user_id])
        : new Map<string, AnyRecord>();
      return NextResponse.json({
        attendance: serializeAttendance(
          data,
          reviewedMembership ? reviewedUsers.get(reviewedMembership.user_id) : null,
          reviewedMembership,
        ),
      });
    }

    return jsonError("Unsupported method.", 405);
  } catch (error) {
    return jsonError(safeMessage(error, "Attendance action failed."), 500);
  }
}

export async function serializeLeaveRows(context: DomainContext, scope: string | null) {
  const admin = db();
  let leaveQuery = admin
    .from("leave_requests")
    .select("*")
    .eq("location_id", context.membership?.location_id)
    .order("created_at", { ascending: false })
    .limit(250);
  let halfQuery = admin
    .from("half_day_requests")
    .select("*")
    .eq("location_id", context.membership?.location_id)
    .order("created_at", { ascending: false })
    .limit(250);

  if (scope !== "workspace" || !context.isManager) {
    leaveQuery = leaveQuery.eq("requester_membership_id", context.membership?.id);
    halfQuery = halfQuery.eq("requester_membership_id", context.membership?.id);
  }

  const [{ data: leaves, error: leaveError }, { data: halves, error: halfError }, memberships] =
    await Promise.all([
      leaveQuery,
      halfQuery,
      getMembershipsForLocation(context.membership?.location_id, [
        "active",
        "pending",
        "deactivated",
      ]),
    ]);
  if (leaveError) throw new Error(leaveError.message);
  if (halfError) throw new Error(halfError.message);

  const mMap = new Map<string, AnyRecord>(memberships.map((m: AnyRecord) => [m.id, m]));
  const officeToday = dateKeyInTimeZone(new Date(), context.location?.timezone);

  const full = (leaves ?? []).map((row: AnyRecord) => ({
    id: row.id,
    _id: row.id,
    membershipId: row.requester_membership_id,
    userId: mMap.get(row.requester_membership_id)?.appUserId ?? "",
    userName: mMap.get(row.requester_membership_id)?.name ?? "Workspace user",
    requestKind: "full_day_leave",
    leaveType: row.leave_type,
    startDate: row.start_date,
    endDate: row.end_date,
    requestedDays: Number(row.requested_day_count ?? dateDiffDays(row.start_date, row.end_date)),
    reason: row.reason,
    status: row.status,
    isRetroactive: row.start_date < officeToday,
    reviewNote: row.review_note ?? row.rejection_note ?? row.cancellation_note ?? null,
    createdAt: row.created_at,
  }));

  const half = (halves ?? []).map((row: AnyRecord) => ({
    id: row.id,
    _id: row.id,
    membershipId: row.requester_membership_id,
    userId: mMap.get(row.requester_membership_id)?.appUserId ?? "",
    userName: mMap.get(row.requester_membership_id)?.name ?? "Workspace user",
    requestKind: "half_day_request",
    date: row.request_date,
    halfDayPeriod: row.half,
    requestedDays: 0.5,
    affectsLeaveBalance: false,
    reason: row.reason,
    status: row.status,
    reviewNote: row.review_note ?? row.rejection_note ?? row.cancellation_note ?? null,
    createdAt: row.created_at,
  }));

  return [...full, ...half].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

// Sums approved full-day leave for one membership/year/type. Draws on the same
// leave_requests rows serializeLeaveRows already reads — no new columns needed to
// track consumption, the approved rows themselves are the ledger.
async function approvedLeaveDaysUsed(
  membershipId: string,
  year: number,
  leaveType: "sick" | "casual",
) {
  const { data, error } = await db()
    .from("leave_requests")
    .select("requested_day_count,start_date,end_date")
    .eq("requester_membership_id", membershipId)
    .eq("leave_type", leaveType)
    .eq("status", "approved")
    .gte("start_date", `${year}-01-01`)
    .lte("start_date", `${year}-12-31`);
  if (error) throw new Error(error.message);
  return (data ?? []).reduce(
    (sum: number, row: AnyRecord) =>
      sum + numberValue(row.requested_day_count, dateDiffDays(row.start_date, row.end_date)),
    0,
  );
}

export async function leaveBalanceForContext(context: DomainContext, year: number) {
  const membershipId = context.membership?.id;
  if (!membershipId) return null;
  const sickAllowance = numberValue(context.location?.paid_sick_leaves_per_year, 0);
  const casualAllowance = numberValue(context.location?.paid_casual_leaves_per_year, 0);
  const [sickUsed, casualUsed] = await Promise.all([
    approvedLeaveDaysUsed(membershipId, year, "sick"),
    approvedLeaveDaysUsed(membershipId, year, "casual"),
  ]);
  return {
    year,
    sick: {
      used: sickUsed,
      allowance: sickAllowance,
      remaining: Math.max(0, sickAllowance - sickUsed),
    },
    casual: {
      used: casualUsed,
      allowance: casualAllowance,
      remaining: Math.max(0, casualAllowance - casualUsed),
    },
  };
}

export async function handleLeaveRequests(req: NextRequest) {
  const auth = await requireActiveContext();
  if (!auth.ok) return auth.response;

  try {
    if (req.method === "GET") {
      const rows = await serializeLeaveRows(auth.context, getUrl(req).searchParams.get("scope"));
      const officeToday = parseIsoDateKey(
        dateKeyInTimeZone(new Date(), auth.context.location?.timezone),
      );
      const leaveBalance = auth.context.isManager
        ? null
        : await leaveBalanceForContext(auth.context, (officeToday ?? new Date()).getUTCFullYear());
      return NextResponse.json({ leaveRequests: rows, leaveBalance });
    }

    const body = await req.json();
    const tooLong = tooLongField(body);
    if (tooLong) return jsonError(tooLong);
    // Matches the policy the page already states ("Organization owners and managers
    // do not submit leave requests for themselves") and the form, which only renders
    // for employees. The gate used to stop at isOwner, so a manager could POST a
    // request that no non-owner manager could then review — a 403 dead-end sitting in
    // every inbox and badge until the owner happened to notice.
    if (auth.context.isManager)
      return jsonError("Organization owners and managers do not submit leave requests.", 400);

    const officeToday = parseIsoDateKey(
      dateKeyInTimeZone(new Date(), auth.context.location?.timezone),
    );
    const tooFarFromToday = (date: Date) =>
      Boolean(officeToday) &&
      Math.abs(daysBetween(officeToday as Date, date)) > MAX_LEAVE_DATE_DRIFT_DAYS;

    const kind = normalizedText(
      body.requestKind || (body.halfDayPeriod ? "half_day_request" : "full_day_leave"),
    );
    if (kind === "half_day_request") {
      const requestDate = normalizedText(body.date);
      const half = normalizedText(body.halfDayPeriod);
      if (!requestDate || !["first_half", "second_half"].includes(half))
        return jsonError("Date and half-day period are required.");
      const parsedRequestDate = parseIsoDateKey(requestDate);
      if (!parsedRequestDate)
        return jsonError("Enter the date as a real calendar day in YYYY-MM-DD format.");
      if (tooFarFromToday(parsedRequestDate))
        return jsonError(`Choose a date within ${MAX_LEAVE_DATE_DRIFT_DAYS} days of today.`);

      const { data, error } = await db()
        .from("half_day_requests")
        .insert({
          organization_id: auth.context.membership?.organization_id,
          location_id: auth.context.membership?.location_id,
          requester_membership_id: auth.context.membership?.id,
          request_date: requestDate,
          half,
          reason: normalizedText(body.reason) || "Half-day request",
          status: "pending",
        })
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      await notifyMembers(
        auth.context,
        managerMembershipIds(auth.context.membership?.location_id),
        {
          title: "Half-day request",
          message: `${auth.context.appUser?.full_name ?? "A team member"} requested a half-day.`,
          sourceType: "half_day_request",
          sourceId: data.id,
          href: "/inbox",
        },
      );
      return NextResponse.json(
        {
          leaveRequest: (await serializeLeaveRows(auth.context, null)).find(
            (row) => row.id === data.id,
          ),
        },
        { status: 201 },
      );
    }

    const startDate = normalizedText(body.startDate);
    const endDate = normalizedText(body.endDate || body.startDate);
    const leaveType = normalizedText(body.leaveType || "casual");
    if (!startDate || !endDate || !["sick", "casual"].includes(leaveType))
      return jsonError("Valid leave type, start date, and end date are required.");
    // The range used to be ordered by raw string compare and the day count derived
    // from an unvalidated `new Date(...)`. "01/02/2026".."12/31/2026" passed the
    // compare, Postgres coerced it to a 364-day range, and the Invalid Date made
    // dateDiffDays fall back to 1 — so a manager approved "1 day" of leave that the
    // performance RPCs then credited as most of the year.
    const start = parseIsoDateKey(startDate);
    const end = parseIsoDateKey(endDate);
    if (!start || !end)
      return jsonError("Enter both dates as real calendar days in YYYY-MM-DD format.");
    if (end < start) return jsonError("End date must be on or after the start date.");
    if (tooFarFromToday(start) || tooFarFromToday(end))
      return jsonError(`Choose dates within ${MAX_LEAVE_DATE_DRIFT_DAYS} days of today.`);

    const days = daysBetween(start, end);
    if (days > MAX_LEAVE_SPAN_DAYS)
      return jsonError(`A leave request cannot cover more than ${MAX_LEAVE_SPAN_DAYS} days.`);
    const weekendDays = auth.context.location?.weekend_days ?? [5, 6];
    const { data: holidayRows, error: holidayError } = await db()
      .from("office_holidays")
      .select("holiday_date")
      .eq("location_id", auth.context.membership?.location_id)
      .eq("is_active", true)
      .gte("holiday_date", startDate)
      .lte("holiday_date", endDate);
    if (holidayError) throw new Error(holidayError.message);
    const holidayDates = new Set<string>(
      (holidayRows ?? []).map((r: AnyRecord) => String(r.holiday_date)),
    );
    const requestedDayCount = countWorkingDays(start, end, weekendDays, holidayDates);

    const allowance = numberValue(
      leaveType === "sick"
        ? auth.context.location?.paid_sick_leaves_per_year
        : auth.context.location?.paid_casual_leaves_per_year,
      0,
    );
    const year = start.getUTCFullYear();
    const used = await approvedLeaveDaysUsed(
      auth.context.membership?.id,
      year,
      leaveType as "sick" | "casual",
    );
    if (used + requestedDayCount > allowance) {
      return jsonError(
        `This request exceeds your ${leaveType} leave balance for ${year}: ${used}/${allowance} days already used, ${requestedDayCount} requested.`,
      );
    }
    const { data, error } = await db()
      .from("leave_requests")
      .insert({
        organization_id: auth.context.membership?.organization_id,
        location_id: auth.context.membership?.location_id,
        requester_membership_id: auth.context.membership?.id,
        leave_type: leaveType,
        start_date: startDate,
        end_date: endDate,
        requested_day_count: requestedDayCount,
        reason: normalizedText(body.reason) || "Leave request",
        status: "pending",
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    await notifyMembers(auth.context, managerMembershipIds(auth.context.membership?.location_id), {
      title: "Leave request",
      message: `${auth.context.appUser?.full_name ?? "A team member"} requested leave.`,
      sourceType: "leave_request",
      sourceId: data.id,
      href: "/inbox",
    });
    return NextResponse.json(
      {
        leaveRequest: (await serializeLeaveRows(auth.context, null)).find(
          (row) => row.id === data.id,
        ),
      },
      { status: 201 },
    );
  } catch (error) {
    return jsonError(safeMessage(error, "Failed to process leave request."), 500);
  }
}

export async function handleLeaveRequestAction(req: Request, requestId: string) {
  const auth = await requireManagerContext();
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json().catch(() => ({}));
    const tooLong = tooLongField(body);
    if (tooLong) return jsonError(tooLong);
    const action = normalizedText(body.action);
    if (!isUuid(requestId)) return jsonError("Request not found.", 404);

    const admin = db();
    // The table used to come from a client-supplied `requestKind`, which the
    // leave-requests page never sends — so every half-day review from that page
    // looked the id up in leave_requests, missed, and 404'd. Resolve it from the
    // record instead: an id lives in exactly one of the two tables, so every
    // caller is covered, not just the inbox that happened to send the field.
    const [leaveRow, halfDayRow] = await Promise.all([
      admin.from("leave_requests").select("*").eq("id", requestId).maybeSingle(),
      admin.from("half_day_requests").select("*").eq("id", requestId).maybeSingle(),
    ]);
    if (leaveRow.error) throw new Error(leaveRow.error.message);
    if (halfDayRow.error) throw new Error(halfDayRow.error.message);

    const table = halfDayRow.data ? "half_day_requests" : "leave_requests";
    const original = halfDayRow.data ?? leaveRow.data;
    if (!original) return jsonError("Request not found.", 404);
    // Terminal-state guard: a settled request must not be re-transitioned by a replayed PATCH.
    if ((action === "approve" || action === "reject") && original.status !== "pending")
      return jsonError("This request has already been reviewed.", 409);
    if (action === "cancel" && original.status !== "pending")
      return jsonError("This request is no longer pending.", 409);

    // Both tables name the requester the same way.
    const targetMembershipId = original.requester_membership_id;
    const { data: targetMembership, error: targetError } = await admin
      .from("memberships")
      .select("*")
      .eq("id", targetMembershipId)
      .maybeSingle();
    if (targetError) throw new Error(targetError.message);
    if (!targetMembership || !canManageTarget(auth.context, targetMembership))
      return jsonError("You do not have permission to review this request.", 403);

    const now = new Date().toISOString();
    const patch: AnyRecord = {};

    if (action === "approve") {
      patch.status = "approved";
      patch.reviewed_by_membership_id = auth.context.membership?.id ?? null;
      patch.reviewed_at = now;
      patch.review_note = normalizedText(body.reviewNote) || null;
    } else if (action === "reject") {
      patch.status = "rejected";
      patch.reviewed_by_membership_id = auth.context.membership?.id ?? null;
      patch.reviewed_at = now;
      patch.rejection_note =
        normalizedText(body.rejectionNote ?? body.reviewNote ?? body.note) ||
        "Rejected by manager.";
    } else if (action === "cancel") {
      patch.status = "cancelled";
      patch.cancelled_by_membership_id = auth.context.membership?.id ?? null;
      patch.cancelled_at = now;
      patch.cancellation_note = normalizedText(body.cancellationNote ?? body.note) || null;
    } else {
      return jsonError("Unsupported request action.", 400);
    }

    const { data, error } = await admin
      .from(table)
      .update(patch)
      .eq("id", requestId)
      .eq("status", "pending")
      .select("*")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data)
      return jsonError(
        action === "cancel"
          ? "This request is no longer pending."
          : "This request has already been reviewed.",
        409,
      );
    await audit(auth.context, {
      action: `${table}.${patch.status}`,
      targetType: table,
      targetId: data.id,
      before: original,
      after: data,
      note: normalizedText(body.reviewNote ?? body.note),
    });
    await markSourceNotificationsRead(
      table === "half_day_requests" ? "half_day_request" : "leave_request",
      data.id,
    );
    await notifyMembers(auth.context, [targetMembershipId], {
      title: table === "half_day_requests" ? "Half-day request reviewed" : "Leave request reviewed",
      message:
        patch.status === "approved"
          ? "Your request was approved."
          : patch.status === "rejected"
            ? `Your request was rejected. ${patch.rejection_note}`
            : "Your request was cancelled.",
      sourceType: table === "half_day_requests" ? "half_day_request" : "leave_request",
      sourceId: data.id,
      href: "/leave-requests",
    });
    return NextResponse.json({ leaveRequest: data });
  } catch (error) {
    return jsonError(safeMessage(error, "Failed to review request."), 500);
  }
}

export function serializeTask(
  row: AnyRecord,
  assignee?: AnyRecord | null,
  assigner?: AnyRecord | null,
) {
  return {
    id: row.id,
    _id: row.id,
    taskId: row.id,
    title: row.title,
    description: row.description ?? "",
    status: row.status,
    priority: row.priority,
    deadline: row.deadline,
    assignedToMembershipId: row.assigned_to_membership_id,
    assignedByMembershipId: row.assigned_by_membership_id,
    assignedToName: assignee?.name ?? "Workspace team",
    assignedByName: assigner?.name ?? "Manager",
    archivedAt: row.archived_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// The composer submits a membership id when a member is picked; older/free-text callers
// send `assignedToName`. Resolve to a membership id (unique active-member name match).
// Zero or multiple matches is an error, not a silent unassignment.
async function resolveAssigneeMembershipId(
  locationId: string | null | undefined,
  body: AnyRecord,
  members?: AnyRecord[],
): Promise<{ id: string | null; error?: string }> {
  const explicit = body.assignedToMembershipId ?? body.assignedTo;
  if (isUuid(explicit)) {
    // A membership id is client-supplied and must be re-checked against this location's
    // roster -- otherwise a manager could assign a task to a membership from another org/location.
    const roster = members ?? (await getMembershipsForLocation(locationId, ["active"]));
    const target = roster.find((m: AnyRecord) => m.id === explicit);
    if (!target || target.locationId !== locationId || target.status !== "active")
      return { id: null, error: "Assignee must be an active member of this location." };
    return { id: explicit };
  }
  const name = normalizedText(body.assignedToName);
  if (!name || name.toLowerCase() === "workspace team") return { id: null };
  const roster = members ?? (await getMembershipsForLocation(locationId, ["active"]));
  const matches = roster.filter(
    (m: AnyRecord) =>
      m.status === "active" &&
      String(m.name ?? "")
        .trim()
        .toLowerCase() === name.toLowerCase(),
  );
  if (matches.length === 1) return { id: matches[0].id };
  return {
    id: null,
    error:
      matches.length === 0
        ? `No active member named "${name}" was found.`
        : `Multiple active members are named "${name}". Assign by member id instead.`,
  };
}

export async function handleTasks(req: NextRequest) {
  const auth = await requireActiveContext();
  if (!auth.ok) return auth.response;

  try {
    const admin = db();
    if (req.method === "GET") {
      // The taskboard requests ?status=archived for the history tab
      const archived = getUrl(req).searchParams.get("status") === "archived";
      let query = admin
        .from("tasks")
        .select("*")
        .eq("location_id", auth.context.membership?.location_id)
        .order("created_at", { ascending: false });
      query = archived ? query.not("archived_at", "is", null) : query.is("archived_at", null);
      // Employees see their own tasks plus NULL-assigned ones — that null is the
      // composer's default "Workspace team" (whole-team) state, not "hidden".
      if (!auth.context.isManager)
        query = query.or(
          `assigned_to_membership_id.eq.${auth.context.membership?.id},assigned_to_membership_id.is.null`,
        );
      query = query.limit(250);
      const [{ data, error }, memberships] = await Promise.all([
        query,
        getMembershipsForLocation(auth.context.membership?.location_id, ["active", "deactivated"]),
      ]);
      if (error) throw new Error(error.message);
      const map = new Map<string, AnyRecord>(memberships.map((m: AnyRecord) => [m.id, m]));
      return NextResponse.json({
        tasks: (data ?? []).map((row: AnyRecord) =>
          serializeTask(
            row,
            map.get(row.assigned_to_membership_id),
            map.get(row.assigned_by_membership_id),
          ),
        ),
      });
    }

    if (!auth.context.isManager) return jsonError("Only managers can create tasks.", 403);
    const body = await req.json();
    const tooLong = tooLongField(body);
    if (tooLong) return jsonError(tooLong);
    const title = normalizedText(body.title);
    if (!title) return jsonError("Task title is required.");
    const members = await getMembershipsForLocation(auth.context.membership?.location_id, [
      "active",
      "deactivated",
    ]);
    const assignee = await resolveAssigneeMembershipId(
      auth.context.membership?.location_id,
      body,
      members,
    );
    if (assignee.error) return jsonError(assignee.error, 400);
    const { data, error } = await admin
      .from("tasks")
      .insert({
        organization_id: auth.context.membership?.organization_id,
        location_id: auth.context.membership?.location_id,
        title,
        description: normalizedText(body.description) || null,
        status: normalizeTaskStatus(body.status),
        priority: normalizedText(body.priority) || "medium",
        deadline: normalizedText(body.deadline) || null,
        assigned_to_membership_id: assignee.id,
        assigned_by_membership_id: auth.context.membership?.id,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    await audit(auth.context, {
      action: "task.created",
      targetType: "task",
      targetId: data.id,
      after: data,
    });
    await notifyMembers(auth.context, [data.assigned_to_membership_id], {
      title: "New task assigned to you",
      message: title,
      sourceType: "task",
      sourceId: data.id,
      href: "/taskboard",
    });
    const map = new Map<string, AnyRecord>(members.map((m: AnyRecord) => [m.id, m]));
    return NextResponse.json(
      {
        task: serializeTask(
          data,
          map.get(data.assigned_to_membership_id),
          map.get(data.assigned_by_membership_id),
        ),
      },
      { status: 201 },
    );
  } catch (error) {
    return jsonError(safeMessage(error, "Failed to process task."), 500);
  }
}

export async function handleTaskById(req: Request, taskId: string) {
  const auth = await requireActiveContext();
  if (!auth.ok) return auth.response;

  try {
    const admin = db();
    // Scope the lookup to the caller's tenant so a foreign task id 404s instead of
    // being editable cross-org (the admin client bypasses RLS). Superadmins act
    // platform-wide and have no membership/location, so they skip the scope.
    let taskQuery = admin.from("tasks").select("*").eq("id", taskId);
    if (!auth.context.isSuperadmin)
      taskQuery = taskQuery.eq("location_id", auth.context.membership?.location_id);
    const { data: original, error: readError } = await taskQuery.maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!original) return jsonError("Task not found.", 404);
    if (
      !auth.context.isManager &&
      original.assigned_to_membership_id !== null &&
      original.assigned_to_membership_id !== auth.context.membership?.id
    )
      return jsonError("You cannot update this task.", 403);

    if (req.method === "DELETE") {
      if (!auth.context.isManager) return jsonError("Only managers can archive tasks.", 403);
      const { data, error } = await admin
        .from("tasks")
        .update({
          archived_at: new Date().toISOString(),
          archived_by_membership_id: auth.context.membership?.id,
        })
        .eq("id", taskId)
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      await audit(auth.context, {
        action: "task.archived",
        targetType: "task",
        targetId: data.id,
        before: original,
        after: data,
      });
      return NextResponse.json({ task: serializeTask(data) });
    }

    const body = await req.json();
    const tooLong = tooLongField(body);
    if (tooLong) return jsonError(tooLong);
    const patch: AnyRecord = {};
    if (body.title !== undefined && auth.context.isManager) {
      const title = normalizedText(body.title);
      if (!title) return jsonError("Task title is required.");
      patch.title = title;
    }
    if (body.description !== undefined && auth.context.isManager)
      patch.description = normalizedText(body.description) || null;
    if (body.priority !== undefined && auth.context.isManager)
      patch.priority = normalizedText(body.priority);
    if (body.deadline !== undefined && auth.context.isManager)
      patch.deadline = normalizedText(body.deadline) || null;
    const members = await getMembershipsForLocation(auth.context.membership?.location_id, [
      "active",
      "deactivated",
    ]);
    const explicitId = body.assignedToMembershipId ?? body.assignedTo;
    const currentAssigneeName = members
      .find((m: AnyRecord) => m.id === original.assigned_to_membership_id)
      ?.name?.trim()
      ?.toLowerCase();
    const nameChanged =
      body.assignedToName !== undefined &&
      normalizedText(body.assignedToName).toLowerCase() !== (currentAssigneeName ?? "");
    if (auth.context.isManager && (explicitId !== undefined || nameChanged)) {
      const assignee = await resolveAssigneeMembershipId(
        auth.context.membership?.location_id,
        body,
        members,
      );
      if (assignee.error) return jsonError(assignee.error, 400);
      patch.assigned_to_membership_id = assignee.id;
    }
    if (body.status !== undefined) patch.status = normalizeTaskStatus(body.status);

    const { data, error } = await admin
      .from("tasks")
      .update(patch)
      .eq("id", taskId)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    await audit(auth.context, {
      action: "task.updated",
      targetType: "task",
      targetId: data.id,
      before: original,
      after: data,
    });
    if (data.assigned_to_membership_id !== original.assigned_to_membership_id)
      await notifyMembers(auth.context, [data.assigned_to_membership_id], {
        title: "A task was reassigned to you",
        message: data.title,
        sourceType: "task",
        sourceId: data.id,
        href: "/taskboard",
      });
    const map = new Map<string, AnyRecord>(members.map((m: AnyRecord) => [m.id, m]));
    return NextResponse.json({
      task: serializeTask(
        data,
        map.get(data.assigned_to_membership_id),
        map.get(data.assigned_by_membership_id),
      ),
    });
  } catch (error) {
    return jsonError(safeMessage(error, "Failed to update task."), 500);
  }
}

export function serializeMeeting(row: AnyRecord) {
  return {
    id: row.id,
    _id: row.id,
    meetingId: row.id,
    title: row.title,
    date: row.meeting_date,
    meetingDate: row.meeting_date,
    startTime: row.start_time,
    endTime: row.end_time,
    description: row.description ?? "",
    meetingLink: row.meeting_link ?? "",
    status: row.status,
    cancelledAt: row.cancelled_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function meetingTimeError(
  meetingDate: string,
  startTime: string,
  endTime: string,
): string | null {
  if (!parseIsoDateKey(meetingDate))
    return "Enter the meeting date as a real calendar day in YYYY-MM-DD format.";
  if (!scheduleTimeRe.test(startTime)) return "Enter the start time as a valid 24-hour HH:MM time.";
  if (!scheduleTimeRe.test(endTime)) return "Enter the end time as a valid 24-hour HH:MM time.";
  if (endTime <= startTime) return "End time must be after start time.";
  return null;
}

export async function handleMeetings(req: NextRequest) {
  const auth = await requireActiveContext();
  if (!auth.ok) return auth.response;

  try {
    const admin = db();
    if (req.method === "GET") {
      const { data, error } = await admin
        .from("meetings")
        .select("*")
        .eq("location_id", auth.context.membership?.location_id)
        .order("meeting_date", { ascending: false })
        .limit(250);
      if (error) throw new Error(error.message);
      return NextResponse.json({ meetings: (data ?? []).map(serializeMeeting) });
    }

    if (!auth.context.isManager) return jsonError("Only managers can create meetings.", 403);
    const body = await req.json();
    const tooLong = tooLongField(body);
    if (tooLong) return jsonError(tooLong);
    const title = normalizedText(body.title);
    const meetingDate = normalizedText(body.date ?? body.meetingDate);
    const startTime = normalizedText(body.startTime);
    const endTime = normalizedText(body.endTime);
    if (!title || !meetingDate || !startTime || !endTime)
      return jsonError("Title, date, start time, and end time are required.");
    const timeError = meetingTimeError(meetingDate, startTime, endTime);
    if (timeError) return jsonError(timeError);

    const { data, error } = await admin
      .from("meetings")
      .insert({
        organization_id: auth.context.membership?.organization_id,
        location_id: auth.context.membership?.location_id,
        created_by_membership_id: auth.context.membership?.id,
        title,
        meeting_date: meetingDate,
        start_time: startTime,
        end_time: endTime,
        description: normalizedText(body.description) || null,
        meeting_link: normalizedText(body.meetingLink) || null,
        status: "scheduled",
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    await audit(auth.context, {
      action: "meeting.created",
      targetType: "meeting",
      targetId: data.id,
      after: data,
    });
    return NextResponse.json({ meeting: serializeMeeting(data) }, { status: 201 });
  } catch (error) {
    return jsonError(safeMessage(error, "Failed to process meeting."), 500);
  }
}

export async function handleMeetingById(req: Request, meetingId: string) {
  const auth = await requireManagerContext();
  if (!auth.ok) return auth.response;

  try {
    const admin = db();
    // Tenant-scope the lookup (admin client bypasses RLS); superadmins skip it.
    let meetingQuery = admin.from("meetings").select("*").eq("id", meetingId);
    if (!auth.context.isSuperadmin)
      meetingQuery = meetingQuery.eq("location_id", auth.context.membership?.location_id);
    const { data: original, error: readError } = await meetingQuery.maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!original) return jsonError("Meeting not found.", 404);

    if (req.method === "DELETE") {
      const { data, error } = await admin
        .from("meetings")
        .update({
          status: "cancelled",
          cancelled_at: new Date().toISOString(),
          cancelled_by_membership_id: auth.context.membership?.id,
          cancellation_note: "Cancelled by manager.",
        })
        .eq("id", meetingId)
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      await audit(auth.context, {
        action: "meeting.cancelled",
        targetType: "meeting",
        targetId: data.id,
        before: original,
        after: data,
      });
      return NextResponse.json({ meeting: serializeMeeting(data) });
    }

    const body = await req.json();
    const tooLong = tooLongField(body);
    if (tooLong) return jsonError(tooLong);
    const patch: AnyRecord = {};
    if (body.title !== undefined) {
      const title = normalizedText(body.title);
      if (!title) return jsonError("Meeting title cannot be empty.");
      patch.title = title;
    }
    if (body.date !== undefined || body.meetingDate !== undefined) {
      const meetingDate = normalizedText(body.date ?? body.meetingDate);
      if (!meetingDate) return jsonError("Meeting date cannot be empty.");
      patch.meeting_date = meetingDate;
    }
    if (body.startTime !== undefined) {
      const startTime = normalizedText(body.startTime);
      if (!scheduleTimeRe.test(startTime))
        return jsonError("Enter the start time as a valid 24-hour HH:MM time.");
      patch.start_time = startTime;
    }
    if (body.endTime !== undefined) {
      const endTime = normalizedText(body.endTime);
      if (!scheduleTimeRe.test(endTime))
        return jsonError("Enter the end time as a valid 24-hour HH:MM time.");
      patch.end_time = endTime;
    }
    if (body.description !== undefined)
      patch.description = normalizedText(body.description) || null;
    if (body.meetingLink !== undefined)
      patch.meeting_link = normalizedText(body.meetingLink) || null;
    if (
      body.date !== undefined ||
      body.meetingDate !== undefined ||
      body.startTime !== undefined ||
      body.endTime !== undefined
    ) {
      const timeError = meetingTimeError(
        patch.meeting_date ?? original.meeting_date,
        patch.start_time ?? original.start_time,
        patch.end_time ?? original.end_time,
      );
      if (timeError) return jsonError(timeError);
    }

    const { data, error } = await admin
      .from("meetings")
      .update(patch)
      .eq("id", meetingId)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    await audit(auth.context, {
      action: "meeting.updated",
      targetType: "meeting",
      targetId: data.id,
      before: original,
      after: data,
    });
    return NextResponse.json({ meeting: serializeMeeting(data) });
  } catch (error) {
    return jsonError(safeMessage(error, "Failed to update meeting."), 500);
  }
}

export function serializeAnnouncement(row: AnyRecord) {
  return {
    id: row.id,
    _id: row.id,
    noticeId: row.id,
    title: row.title,
    content: row.content,
    audience: row.audience,
    department: row.department,
    isPinned: row.is_pinned,
    expiresAt: row.expires_at,
    archivedAt: row.archived_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const ANNOUNCEMENT_AUDIENCES = ["all", "employees", "managers", "department"];

export async function handleNotices(req: NextRequest) {
  const auth = await requireActiveContext();
  if (!auth.ok) return auth.response;

  try {
    const admin = db();
    if (req.method === "GET") {
      let query = admin
        .from("announcements")
        .select("*")
        .eq("location_id", auth.context.membership?.location_id)
        .order("created_at", { ascending: false })
        .limit(250);
      if (!auth.context.isManager) query = query.is("archived_at", null);
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      // Enforce department targeting on read: a "department" notice only reaches members of
      // that department (managers see everything). Filter in JS to avoid PostgREST .or() injection.
      let rows = (data ?? []) as AnyRecord[];
      if (!auth.context.isManager) {
        const dept = normalizedText(auth.context.membership?.department).toLowerCase();
        rows = rows.filter((row) => {
          if (row.audience === "managers") return false;
          if (row.audience === "department")
            return Boolean(dept) && normalizedText(row.department).toLowerCase() === dept;
          return true;
        });
      }
      return NextResponse.json({
        notices: rows.map(serializeAnnouncement),
        announcements: rows.map(serializeAnnouncement),
      });
    }

    if (!auth.context.isManager) return jsonError("Only managers can create announcements.", 403);
    const body = await req.json();
    const tooLong = tooLongField(body);
    if (tooLong) return jsonError(tooLong);
    const title = normalizedText(body.title);
    const content = normalizedText(body.content);
    const audience = normalizedText(body.audience) || "all";
    if (!title || !content) return jsonError("Title and content are required.");
    if (!ANNOUNCEMENT_AUDIENCES.includes(audience))
      return jsonError("Enter a valid audience: all, employees, managers, or department.");
    const department = audience === "department" ? normalizedText(body.department) : "";
    if (audience === "department" && !department)
      return jsonError("A department is required when audience is department-specific.");

    const { data, error } = await admin
      .from("announcements")
      .insert({
        organization_id: auth.context.membership?.organization_id,
        location_id: auth.context.membership?.location_id,
        created_by_membership_id: auth.context.membership?.id,
        title,
        content,
        audience,
        department: audience === "department" ? department : null,
        is_pinned: Boolean(body.isPinned),
        expires_at: normalizedText(body.expiresAt) || null,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    await audit(auth.context, {
      action: "announcement.created",
      targetType: "announcement",
      targetId: data.id,
      after: data,
    });
    return NextResponse.json(
      { notice: serializeAnnouncement(data), announcement: serializeAnnouncement(data) },
      { status: 201 },
    );
  } catch (error) {
    return jsonError(safeMessage(error, "Failed to process announcement."), 500);
  }
}

export async function handleNoticeById(req: Request, noticeId: string) {
  const auth = await requireManagerContext();
  if (!auth.ok) return auth.response;

  try {
    const admin = db();
    // Tenant-scope the lookup (admin client bypasses RLS); superadmins skip it.
    let noticeQuery = admin.from("announcements").select("*").eq("id", noticeId);
    if (!auth.context.isSuperadmin)
      noticeQuery = noticeQuery.eq("location_id", auth.context.membership?.location_id);
    const { data: original, error: readError } = await noticeQuery.maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!original) return jsonError("Announcement not found.", 404);

    if (req.method === "DELETE") {
      const { data, error } = await admin
        .from("announcements")
        .update({
          archived_at: new Date().toISOString(),
          archived_by_membership_id: auth.context.membership?.id,
        })
        .eq("id", noticeId)
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      await audit(auth.context, {
        action: "announcement.archived",
        targetType: "announcement",
        targetId: data.id,
        before: original,
        after: data,
      });
      return NextResponse.json({
        notice: serializeAnnouncement(data),
        announcement: serializeAnnouncement(data),
      });
    }

    const body = await req.json();
    const tooLong = tooLongField(body);
    if (tooLong) return jsonError(tooLong);
    const patch: AnyRecord = {};
    if (body.title !== undefined) {
      const title = normalizedText(body.title);
      if (!title) return jsonError("Announcement title cannot be empty.");
      patch.title = title;
    }
    if (body.content !== undefined) {
      const content = normalizedText(body.content);
      if (!content) return jsonError("Announcement content cannot be empty.");
      patch.content = content;
    }
    if (body.audience !== undefined) {
      const audience = normalizedText(body.audience);
      if (!ANNOUNCEMENT_AUDIENCES.includes(audience))
        return jsonError("Enter a valid audience: all, employees, managers, or department.");
      patch.audience = audience;
    }
    if (body.department !== undefined) patch.department = normalizedText(body.department) || null;
    const effectiveAudience = patch.audience ?? original.audience;
    if (effectiveAudience === "department") {
      const effectiveDepartment =
        body.department !== undefined ? patch.department : original.department;
      if (!effectiveDepartment)
        return jsonError("A department is required when audience is department-specific.");
    }
    if (body.isPinned !== undefined) patch.is_pinned = Boolean(body.isPinned);
    if (body.expiresAt !== undefined) patch.expires_at = normalizedText(body.expiresAt) || null;
    if (body.archived === true) {
      patch.archived_at = new Date().toISOString();
      patch.archived_by_membership_id = auth.context.membership?.id;
    }

    const { data, error } = await admin
      .from("announcements")
      .update(patch)
      .eq("id", noticeId)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    await audit(auth.context, {
      action: "announcement.updated",
      targetType: "announcement",
      targetId: data.id,
      before: original,
      after: data,
    });
    return NextResponse.json({
      notice: serializeAnnouncement(data),
      announcement: serializeAnnouncement(data),
    });
  } catch (error) {
    return jsonError(safeMessage(error, "Failed to update announcement."), 500);
  }
}

export const handleAnnouncements = handleNotices;

function complaintUiCategory(value: unknown) {
  const category = normalizedText(value);
  const map: Record<string, string> = {
    office: "office_issue",
    hr: "hr_issue",
    technical: "technical_issue",
    general: "management_issue",
    other: "management_issue",
  };
  return map[category] ?? "management_issue";
}

export function serializeComplaint(row: AnyRecord, reporter?: AnyRecord | null) {
  const reporterName = row.is_anonymous
    ? "Anonymous"
    : (reporter?.name ?? reporter?.full_name ?? "Workspace user");
  return {
    id: row.id,
    _id: row.id,
    complaintId: row.id,
    title: row.title ?? "Untitled issue",
    description: row.description ?? "",
    category: complaintUiCategory(row.category),
    databaseCategory: row.category,
    isAnonymous: Boolean(row.is_anonymous),
    status: row.status ?? "new",
    authorLabel: reporterName,
    reporterName,
    createdAt: row.created_at ?? new Date().toISOString(),
    updatedAt: row.updated_at ?? row.created_at ?? new Date().toISOString(),
    resolutionNote: row.resolution_note ?? null,
  };
}

export async function handleComplaints(req: Request) {
  const auth = await requireActiveContext();
  if (!auth.ok) return auth.response;

  try {
    const admin = db();
    if (req.method === "GET") {
      let query = admin
        .from("complaints")
        .select("*")
        .eq("location_id", auth.context.membership?.location_id)
        .order("created_at", { ascending: false })
        .limit(250);
      if (!auth.context.isManager)
        query = query.eq("created_by_membership_id", auth.context.membership?.id);
      const [{ data, error }, memberships] = await Promise.all([
        query,
        getMembershipsForLocation(auth.context.membership?.location_id, ["active", "deactivated"]),
      ]);
      if (error) throw new Error(error.message);
      const map = new Map<string, AnyRecord>(memberships.map((m: AnyRecord) => [m.id, m]));
      return NextResponse.json({
        complaints: (data ?? []).map((row: AnyRecord) =>
          serializeComplaint(row, map.get(row.created_by_membership_id)),
        ),
      });
    }

    if (req.method === "POST") {
      const body = await req.json();
      const tooLong = tooLongField(body);
      if (tooLong) return jsonError(tooLong);
      const title = normalizedText(body.title);
      const description = normalizedText(body.description);
      if (!title || !description) return jsonError("Title and description are required.");

      const { data, error } = await admin
        .from("complaints")
        .insert({
          organization_id: auth.context.membership?.organization_id,
          location_id: auth.context.membership?.location_id,
          created_by_membership_id: auth.context.membership?.id,
          title,
          description,
          category: normalizeComplaintCategory(body.category),
          is_anonymous: Boolean(body.isAnonymous),
          status: "new",
        })
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      await notifyMembers(
        auth.context,
        managerMembershipIds(auth.context.membership?.location_id),
        {
          title: "New complaint",
          message: "A complaint needs review.",
          sourceType: "complaint",
          sourceId: data.id,
          href: "/inbox",
        },
      );
      return NextResponse.json(
        {
          complaint: serializeComplaint(
            data,
            serializeMembership(auth.context.membership, auth.context.appUser),
          ),
        },
        { status: 201 },
      );
    }

    if (req.method === "PATCH") {
      if (!auth.context.isManager) return jsonError("Only managers can review complaints.", 403);
      const body = await req.json();
      const tooLong = tooLongField(body);
      if (tooLong) return jsonError(tooLong);
      const complaintId = normalizedText(body.complaintId ?? body.id);
      const status = normalizedText(body.status);
      if (!complaintId || !["reviewing", "resolved"].includes(status))
        return jsonError("Complaint id and valid status are required.");
      // Tenant-scope: admin client bypasses RLS, so confirm the complaint belongs to the
      // reviewer's location before mutating (superadmins act platform-wide).
      let scopeQuery = admin.from("complaints").select("id").eq("id", complaintId);
      if (!auth.context.isSuperadmin)
        scopeQuery = scopeQuery.eq("location_id", auth.context.membership?.location_id);
      const { data: scoped, error: scopeError } = await scopeQuery.maybeSingle();
      if (scopeError) throw new Error(scopeError.message);
      if (!scoped) return jsonError("Complaint not found.", 404);
      const patch: AnyRecord = {
        status,
        reviewed_by_membership_id: auth.context.membership?.id,
        reviewed_at: new Date().toISOString(),
      };
      if (status === "resolved") {
        patch.resolved_at = new Date().toISOString();
        patch.resolution_note = normalizedText(body.resolutionNote ?? body.note) || null;
      }
      const { data, error } = await admin
        .from("complaints")
        .update(patch)
        .eq("id", complaintId)
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      await audit(auth.context, {
        action: "complaint.updated",
        targetType: "complaint",
        targetId: data.id,
        after: data,
      });
      if (status === "resolved") {
        await markSourceNotificationsRead("complaint", data.id);
      } else if (auth.context.membership?.id) {
        await markSourceNotificationsRead("complaint", data.id, auth.context.membership.id);
      }
      await notifyMembers(auth.context, [data.created_by_membership_id], {
        title:
          status === "resolved" ? "Your complaint was resolved" : "Your complaint is in review",
        message: data.resolution_note || data.title || "A manager updated your complaint.",
        sourceType: "complaint",
        sourceId: data.id,
        href: "/complaints",
      });
      return NextResponse.json({ complaint: serializeComplaint(data) });
    }

    return jsonError("Unsupported method.", 405);
  } catch (error) {
    return jsonError(safeMessage(error, "Failed to process complaint."), 500);
  }
}

export function serializeHoliday(row: AnyRecord) {
  return {
    id: row.id,
    _id: row.id,
    date: row.holiday_date,
    title: row.title,
    note: row.note ?? "",
    isActive: row.is_active,
    createdAt: row.created_at,
  };
}

export function serializeHolidayRequest(row: AnyRecord) {
  return {
    id: row.id,
    _id: row.id,
    action: row.action,
    status: row.status,
    date: row.requested_date,
    title: row.requested_title,
    note: row.requested_note ?? "",
    holidayId: row.holiday_id,
    createdAt: row.created_at,
  };
}

export async function handleOfficeHolidays(req: NextRequest) {
  const auth = await requireActiveContext();
  if (!auth.ok) return auth.response;

  try {
    const admin = db();
    if (req.method === "GET") {
      const month = getUrl(req).searchParams.get("month");
      let query = admin
        .from("office_holidays")
        .select("*")
        .eq("location_id", auth.context.membership?.location_id)
        .eq("is_active", true);
      if (month !== null) {
        const match = /^(\d{4})-(\d{2})$/.exec(month);
        const monthIndex = match ? Number(match[2]) - 1 : -1;
        if (!match || monthIndex < 0 || monthIndex > 11)
          return jsonError("Enter the month as YYYY-MM.");
        const lastDay = new Date(Date.UTC(Number(match[1]), monthIndex + 1, 0)).getUTCDate();
        query = query
          .gte("holiday_date", `${match[1]}-${match[2]}-01`)
          .lte("holiday_date", `${match[1]}-${match[2]}-${String(lastDay).padStart(2, "0")}`);
      }
      const { data, error } = await query.order("holiday_date", { ascending: true }).limit(250);
      if (error) throw new Error(error.message);
      return NextResponse.json({ holidays: (data ?? []).map(serializeHoliday) });
    }

    if (!auth.context.isManager)
      return jsonError("Only managers can create holiday requests.", 403);
    const body = await req.json();
    const tooLong = tooLongField(body);
    if (tooLong) return jsonError(tooLong);
    const date = normalizedText(body.date ?? body.holidayDate);
    const title = normalizedText(body.title);
    if (!date || !title) return jsonError("Holiday date and title are required.");

    if (isOwner(auth.context)) {
      const { data, error } = await admin
        .from("office_holidays")
        .insert({
          organization_id: auth.context.membership?.organization_id,
          location_id: auth.context.membership?.location_id,
          holiday_date: date,
          title,
          note: normalizedText(body.note) || null,
          created_by_membership_id: auth.context.membership?.id,
          approved_by_membership_id: auth.context.membership?.id,
          approved_at: new Date().toISOString(),
          is_active: true,
        })
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      await audit(auth.context, {
        action: "holiday.created",
        targetType: "office_holiday",
        targetId: data.id,
        after: data,
      });
      return NextResponse.json({ holiday: serializeHoliday(data) }, { status: 201 });
    }

    const { data, error } = await admin
      .from("holiday_change_requests")
      .insert({
        organization_id: auth.context.membership?.organization_id,
        location_id: auth.context.membership?.location_id,
        action: "create",
        requested_date: date,
        requested_title: title,
        requested_note: normalizedText(body.note) || null,
        requested_by_membership_id: auth.context.membership?.id,
        status: "pending",
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    await notifyMembers(auth.context, ownerMembershipIds(auth.context.membership?.location_id), {
      title: "Holiday change request",
      message: "A holiday request needs owner review.",
      sourceType: "holiday_change_request",
      sourceId: data.id,
      href: "/inbox",
    });
    return NextResponse.json({ holidayRequest: serializeHolidayRequest(data) }, { status: 201 });
  } catch (error) {
    return jsonError(safeMessage(error, "Failed to process holiday."), 500);
  }
}

export async function handleHolidayById(req: Request, holidayId: string) {
  const auth = await requireManagerContext();
  if (!auth.ok) return auth.response;

  try {
    const admin = db();
    // Tenant-scope the lookup (admin client bypasses RLS); superadmins skip it.
    let holidayQuery = admin.from("office_holidays").select("*").eq("id", holidayId);
    if (!auth.context.isSuperadmin)
      holidayQuery = holidayQuery.eq("location_id", auth.context.membership?.location_id);
    const { data: original, error: readError } = await holidayQuery.maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!original) return jsonError("Holiday not found.", 404);

    if (isOwner(auth.context)) {
      if (req.method === "DELETE") {
        const { data, error } = await admin
          .from("office_holidays")
          .update({
            is_active: false,
            removed_by_membership_id: auth.context.membership?.id,
            removed_at: new Date().toISOString(),
          })
          .eq("id", holidayId)
          .select("*")
          .single();
        if (error) throw new Error(error.message);
        await audit(auth.context, {
          action: "holiday.removed",
          targetType: "office_holiday",
          targetId: data.id,
          before: original,
          after: data,
        });
        return NextResponse.json({ holiday: serializeHoliday(data) });
      }
      const body = await req.json();
      const tooLong = tooLongField(body);
      if (tooLong) return jsonError(tooLong);
      const patch = {
        holiday_date: normalizedText(body.date ?? body.holidayDate) || original.holiday_date,
        title: normalizedText(body.title) || original.title,
        note: normalizedText(body.note) || null,
      };
      const { data, error } = await admin
        .from("office_holidays")
        .update(patch)
        .eq("id", holidayId)
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      await audit(auth.context, {
        action: "holiday.updated",
        targetType: "office_holiday",
        targetId: data.id,
        before: original,
        after: data,
      });
      return NextResponse.json({ holiday: serializeHoliday(data) });
    }

    const body = req.method === "DELETE" ? {} : await req.json();
    const tooLong = tooLongField(body);
    if (tooLong) return jsonError(tooLong);
    const action = req.method === "DELETE" ? "remove" : "edit";
    const requestPayload: AnyRecord = {
      organization_id: original.organization_id,
      location_id: original.location_id,
      holiday_id: original.id,
      action,
      requested_date: original.holiday_date,
      requested_title: original.title,
      requested_note: original.note,
      requested_by_membership_id: auth.context.membership?.id,
      status: "pending",
    };
    if (action === "edit") {
      requestPayload.requested_date =
        normalizedText(body.date ?? body.holidayDate) || original.holiday_date;
      requestPayload.requested_title = normalizedText(body.title) || original.title;
      requestPayload.requested_note = normalizedText(body.note) || original.note;
    }
    const { data, error } = await admin
      .from("holiday_change_requests")
      .insert(requestPayload)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    await notifyMembers(auth.context, ownerMembershipIds(auth.context.membership?.location_id), {
      title: "Holiday change request",
      message: "A holiday request needs owner review.",
      sourceType: "holiday_change_request",
      sourceId: data.id,
      href: "/inbox",
    });
    return NextResponse.json({ holidayRequest: serializeHolidayRequest(data) }, { status: 201 });
  } catch (error) {
    return jsonError(safeMessage(error, "Failed to update holiday."), 500);
  }
}

export async function handleHolidayRequests() {
  const auth = await requireManagerContext();
  if (!auth.ok) return auth.response;

  try {
    let query = db()
      .from("holiday_change_requests")
      .select("*")
      .eq("location_id", auth.context.membership?.location_id)
      .order("created_at", { ascending: false })
      .limit(250);
    if (!isOwner(auth.context))
      query = query.eq("requested_by_membership_id", auth.context.membership?.id);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return NextResponse.json({ holidayRequests: (data ?? []).map(serializeHolidayRequest) });
  } catch (error) {
    return jsonError(safeMessage(error, "Failed to load holiday requests."), 500);
  }
}

export async function applyApprovedHolidayRequest(
  admin: AnyRecord,
  request: AnyRecord,
  reviewerMembershipId: string | null,
  approvedAt: string,
) {
  let result: AnyRecord;

  if (request.action === "create") {
    result = await admin
      .from("office_holidays")
      .insert({
        organization_id: request.organization_id,
        location_id: request.location_id,
        holiday_date: request.requested_date,
        title: request.requested_title,
        note: request.requested_note,
        created_by_membership_id: request.requested_by_membership_id,
        approved_by_membership_id: reviewerMembershipId,
        approved_at: approvedAt,
        is_active: true,
      })
      .select("id")
      .single();
  } else {
    if (!request.holiday_id) throw new Error("Holiday request has no target holiday.");
    const holidayPatch =
      request.action === "edit"
        ? {
            holiday_date: request.requested_date,
            title: request.requested_title,
            note: request.requested_note,
            approved_by_membership_id: reviewerMembershipId,
            approved_at: approvedAt,
          }
        : request.action === "remove"
          ? {
              is_active: false,
              removed_by_membership_id: reviewerMembershipId,
              removed_at: approvedAt,
            }
          : null;
    if (!holidayPatch) throw new Error("Unsupported holiday request action.");
    result = await admin
      .from("office_holidays")
      .update(holidayPatch)
      .eq("id", request.holiday_id)
      .eq("location_id", request.location_id)
      .select("id")
      .maybeSingle();
  }

  if (result.error) throw new Error(result.error.message);
  if (!result.data) throw new Error("The holiday targeted by this request no longer exists.");
  return result.data;
}

export async function rollbackHolidayRequestApproval(
  admin: AnyRecord,
  requestId: string,
  reviewedAt: string,
) {
  const { data, error } = await admin
    .from("holiday_change_requests")
    .update({
      status: "pending",
      reviewed_by_membership_id: null,
      reviewed_at: null,
      rejection_note: null,
    })
    .eq("id", requestId)
    .eq("status", "approved")
    .eq("reviewed_at", reviewedAt)
    .select("id")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("The holiday request approval could not be rolled back safely.");
}

export async function handleHolidayRequestAction(req: Request, requestId: string) {
  const auth = await requireOwnerContext();
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json().catch(() => ({}));
    const tooLong = tooLongField(body);
    if (tooLong) return jsonError(tooLong);
    const decision = normalizedText(body.action) === "reject" ? "rejected" : "approved";
    const admin = db();
    // Tenant-scope so an owner can only act on their own org's requests (admin
    // client bypasses RLS); superadmins act platform-wide and skip the scope.
    let requestQuery = admin.from("holiday_change_requests").select("*").eq("id", requestId);
    if (!auth.context.isSuperadmin)
      requestQuery = requestQuery.eq("location_id", auth.context.membership?.location_id);
    const { data: request, error: readError } = await requestQuery.maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!request) return jsonError("Holiday request not found.", 404);
    // Fast terminal-state guard (clear error before doing any work).
    if (request.status !== "pending")
      return jsonError("This holiday request has already been reviewed.", 409);

    // Atomically claim the request (CAS on status=pending) BEFORE the side effect, so two
    // concurrent double-click submits can't both insert the holiday — only the winner
    // matches a row here; the loser gets 0 rows and stops.
    const patch: AnyRecord = {
      status: decision,
      reviewed_by_membership_id: auth.context.membership?.id,
      reviewed_at: new Date().toISOString(),
    };
    if (decision === "rejected")
      patch.rejection_note =
        normalizedText(body.rejectionNote ?? body.note) || "Rejected by owner.";
    const { data, error } = await admin
      .from("holiday_change_requests")
      .update(patch)
      .eq("id", requestId)
      .eq("status", "pending")
      .select("*")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return jsonError("This holiday request has already been reviewed.", 409);

    if (decision === "approved") {
      try {
        await applyApprovedHolidayRequest(
          admin,
          request,
          auth.context.membership?.id ?? null,
          data.reviewed_at,
        );
      } catch (mutationError) {
        try {
          await rollbackHolidayRequestApproval(admin, requestId, data.reviewed_at);
        } catch (rollbackError) {
          return serverError(
            new AggregateError(
              [mutationError, rollbackError],
              "Holiday mutation and approval rollback both failed.",
            ),
            "Failed to apply the holiday change and restore the request state.",
          );
        }
        return serverError(
          mutationError,
          "Failed to apply the holiday change. The request was restored to pending.",
        );
      }
    }

    await audit(auth.context, {
      action: `holiday_request.${decision}`,
      targetType: "holiday_change_request",
      targetId: data.id,
      before: request,
      after: data,
    });
    await markSourceNotificationsRead("holiday_change_request", data.id);
    await notifyMembers(auth.context, [data.requested_by_membership_id], {
      title: `Holiday request ${decision}`,
      message: `Your request to ${request.action} "${request.requested_title ?? "a holiday"}" was ${decision}.`,
      sourceType: "holiday_change_request",
      sourceId: data.id,
      href: "/calendar",
    });
    return NextResponse.json({ holidayRequest: serializeHolidayRequest(data) });
  } catch (error) {
    return jsonError(safeMessage(error, "Failed to review holiday request."), 500);
  }
}

function officeNetworkPolicyPinnedNotification(context: DomainContext) {
  if (!isOwner(context)) return null;
  if (!context.location || context.location.office_network_checkin_enabled) return null;
  const now = new Date().toISOString();
  return {
    id: "office-network-protection-off",
    title: "Office network protection is off",
    message:
      "Employees can currently check in from any internet connection. Turn on office network protection to restrict office check-ins to approved office networks.",
    href: "/settings?tab=office-network",
    sourceType: "office_network_policy",
    sourceId: context.location.id ?? null,
    createdAt: now,
    status: "read",
  };
}

export async function handleNotifications(req: Request) {
  const auth = await requireActiveContext();
  if (!auth.ok) return auth.response;

  try {
    const admin = db();
    if (req.method === "PATCH") {
      const body = await req.json().catch(() => ({}));
      if (body.markAllRead === true) {
        const { error } = await admin
          .from("notifications")
          .update({ read_at: new Date().toISOString() })
          .eq("recipient_membership_id", auth.context.membership?.id)
          .is("read_at", null);
        if (error) throw new Error(error.message);
      }
    }
    if (req.method === "GET" && getUrl(req).searchParams.get("summary") === "1") {
      const { count, error } = await admin
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("recipient_membership_id", auth.context.membership?.id)
        .is("read_at", null);
      if (error) throw new Error(error.message);
      return NextResponse.json({ unreadCount: count ?? 0 });
    }
    const [{ data, error }, { count: unreadCount, error: unreadError }] = await Promise.all([
      admin
        .from("notifications")
        .select("*")
        .eq("recipient_membership_id", auth.context.membership?.id)
        .order("created_at", { ascending: false })
        .limit(100),
      admin
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("recipient_membership_id", auth.context.membership?.id)
        .is("read_at", null),
    ]);
    if (error) throw new Error(error.message);
    if (unreadError) throw new Error(unreadError.message);
    const pinned = officeNetworkPolicyPinnedNotification(auth.context);
    const notifications = (data ?? []).map(serializeNotification);
    return NextResponse.json({
      notifications: pinned ? [pinned, ...notifications] : notifications,
      unreadCount: unreadCount ?? 0,
    });
  } catch (error) {
    return jsonError(safeMessage(error, "Failed to load notifications."), 500);
  }
}

export async function handleNotificationById(_req: Request, notificationId: string) {
  const auth = await requireActiveContext();
  if (!auth.ok) return auth.response;

  try {
    const { data, error } = await db()
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("id", notificationId)
      .eq("recipient_membership_id", auth.context.membership?.id)
      .select("*")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return jsonError("Notification not found.", 404);
    return NextResponse.json({ notification: serializeNotification(data) });
  } catch (error) {
    return jsonError(safeMessage(error, "Failed to update notification."), 500);
  }
}

export async function handleInbox() {
  const auth = await requireManagerContext();
  if (!auth.ok) return auth.response;

  try {
    const locationId = auth.context.membership?.location_id;
    const admin = db();
    await markMissingCheckoutsPending(admin, locationId, auth.context.location);
    const holidayPromise = isOwner(auth.context)
      ? admin
          .from("holiday_change_requests")
          .select("*")
          .eq("location_id", locationId)
          .eq("status", "pending")
          .order("created_at", { ascending: false })
          .limit(50)
      : Promise.resolve({ data: [], error: null });

    const [memberships, remote, late, missing, leaves, halves, holidays, complaints] =
      await Promise.all([
        admin
          .from("memberships")
          .select("*")
          .eq("location_id", locationId)
          .eq("status", "pending")
          .order("created_at", { ascending: false })
          .limit(50),
        admin
          .from("attendance_records")
          .select("*")
          .eq("location_id", locationId)
          .eq("remote_approval_status", "pending")
          .order("created_at", { ascending: false })
          .limit(50),
        admin
          .from("attendance_records")
          .select("*")
          .eq("location_id", locationId)
          .eq("late_review_status", "pending")
          .order("created_at", { ascending: false })
          .limit(50),
        admin
          .from("attendance_records")
          .select("*")
          .eq("location_id", locationId)
          .eq("missing_checkout_status", "pending")
          .order("created_at", { ascending: false })
          .limit(50),
        admin
          .from("leave_requests")
          .select("*")
          .eq("location_id", locationId)
          .eq("status", "pending")
          .order("created_at", { ascending: false })
          .limit(50),
        admin
          .from("half_day_requests")
          .select("*")
          .eq("location_id", locationId)
          .eq("status", "pending")
          .order("created_at", { ascending: false })
          .limit(50),
        holidayPromise,
        admin
          .from("complaints")
          .select("*")
          .eq("location_id", locationId)
          .in("status", ["new", "reviewing"])
          .order("created_at", { ascending: false })
          .limit(50),
      ]);

    const queryResults = [memberships, remote, late, missing, leaves, halves, holidays, complaints];
    const failed = queryResults.find((result) => result.error);
    if (failed?.error) throw new Error(failed.error.message);

    // `canManageTarget` only lets a non-owner manager act on an employee, so a
    // manager's own leave/half-day is owner-only to settle. Don't offer an
    // Approve/Reject that is guaranteed to 403. Managers can no longer submit
    // leave at all, so this is about rows created before that gate existed.
    const ownerOnlyRequesters = isOwner(auth.context)
      ? new Set<string>()
      : new Set(await managerMembershipIds(locationId));
    const reviewable = (rows: AnyRecord[] | null) =>
      (rows ?? []).filter((row) => !ownerOnlyRequesters.has(row.requester_membership_id));
    const reviewableLeaves = reviewable(leaves.data);
    const reviewableHalves = reviewable(halves.data);

    const membershipIds = arrayUnique([
      ...(remote.data ?? []).map((r: AnyRecord) => r.membership_id),
      ...(late.data ?? []).map((r: AnyRecord) => r.membership_id),
      ...(missing.data ?? []).map((r: AnyRecord) => r.membership_id),
      ...reviewableLeaves.map((r: AnyRecord) => r.requester_membership_id),
      ...reviewableHalves.map((r: AnyRecord) => r.requester_membership_id),
      ...(holidays.data ?? []).map((r: AnyRecord) => r.requested_by_membership_id),
      ...(complaints.data ?? []).map((r: AnyRecord) => r.created_by_membership_id),
      ...(memberships.data ?? []).map((m: AnyRecord) => m.id),
    ]);
    const rawMembers = membershipIds.length
      ? await admin.from("memberships").select("*").in("id", membershipIds)
      : { data: [], error: null };
    if (rawMembers.error) throw new Error(rawMembers.error.message);
    const users = await getAppUsersById(
      [...(rawMembers.data ?? []), ...(memberships.data ?? [])].map((m: AnyRecord) => m.user_id),
    );
    const memberMap = new Map<string, AnyRecord>(
      (rawMembers.data ?? []).map((m: AnyRecord) => [
        m.id,
        serializeMembership(m, users.get(m.user_id)) as AnyRecord,
      ]),
    );
    for (const m of memberships.data ?? [])
      memberMap.set(m.id, serializeMembership(m, users.get(m.user_id)) as AnyRecord);
    const memberSummary = (membershipId: string | null | undefined) => {
      const member = memberMap.get(membershipId ?? "");
      if (!member) return undefined;
      return {
        name: member.name,
        employeeId: member.employeeId,
        department: member.department,
        designation: member.designation,
        email: member.email,
        address: member.address,
        bloodGroup: member.bloodGroup,
      };
    };

    const items = [
      ...(memberships.data ?? []).map((m: AnyRecord) => ({
        id: m.id,
        sourceType: "membership",
        title: "Join request",
        description: `${users.get(m.user_id)?.full_name ?? "A user"} wants to join as ${m.designation ?? "employee"}.`,
        status: m.status,
        createdAt: m.created_at,
        actions: ["approve", "reject"],
        member: memberSummary(m.id),
      })),
      ...(remote.data ?? []).map((r: AnyRecord) => ({
        id: r.id,
        sourceType: "attendance_remote",
        title: "Remote check-in needs review",
        description: r.remote_reason ?? "Remote attendance needs approval.",
        status: r.remote_approval_status,
        createdAt: r.created_at,
        actions: ["approve_remote", "reject_remote"],
        member: memberSummary(r.membership_id),
      })),
      ...(late.data ?? []).map((r: AnyRecord) => ({
        id: r.id,
        sourceType: "attendance_late",
        title: "Late check-in needs review",
        description: r.late_reason ?? "Late attendance needs review.",
        status: r.late_review_status,
        createdAt: r.created_at,
        actions: ["excuse_late", "keep_late"],
        member: memberSummary(r.membership_id),
      })),
      ...(missing.data ?? []).map((r: AnyRecord) => ({
        id: r.id,
        sourceType: "attendance_missing_checkout",
        title: "Missing checkout needs review",
        description: "Missing checkout needs review.",
        status: r.missing_checkout_status,
        createdAt: r.created_at,
        actions: ["review_missing_checkout"],
        member: memberSummary(r.membership_id),
      })),
      ...reviewableLeaves.map((r: AnyRecord) => ({
        id: r.id,
        sourceType: "leave_request",
        title: "Leave request",
        description: r.reason,
        status: r.status,
        createdAt: r.created_at,
        actions: ["approve", "reject"],
        member: memberSummary(r.requester_membership_id),
      })),
      ...reviewableHalves.map((r: AnyRecord) => ({
        id: r.id,
        sourceType: "half_day_request",
        title: "Half-day request",
        description: r.reason,
        status: r.status,
        createdAt: r.created_at,
        actions: ["approve", "reject"],
        member: memberSummary(r.requester_membership_id),
      })),
      ...(holidays.data ?? []).map((r: AnyRecord) => ({
        id: r.id,
        sourceType: "holiday_change_request",
        title: "Holiday change request",
        description: `${r.action ?? "change"}: ${r.requested_title ?? "Office holiday"}`,
        status: r.status,
        createdAt: r.created_at,
        actions: ["approve", "reject"],
        member: memberSummary(r.requested_by_membership_id),
      })),
      ...(complaints.data ?? []).map((r: AnyRecord) => ({
        id: r.id,
        sourceType: "complaint",
        title: r.title,
        description: r.description,
        status: r.status,
        createdAt: r.created_at,
        actions: ["review", "resolve"],
        member: r.is_anonymous ? undefined : memberSummary(r.created_by_membership_id),
      })),
    ].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

    return NextResponse.json({
      items,
      needsDecision: items.filter((item) =>
        ["membership", "leave_request", "half_day_request", "holiday_change_request"].includes(
          item.sourceType,
        ),
      ),
      needsReview: items.filter((item) => item.sourceType === "complaint"),
      dailyExceptions: items.filter((item) => item.sourceType.startsWith("attendance_")),
    });
  } catch (error) {
    return jsonError(safeMessage(error, "Failed to load inbox."), 500);
  }
}

export async function handleInboxSummary() {
  const auth = await requireManagerContext();
  if (!auth.ok) return auth.response;

  try {
    const locationId = auth.context.membership?.location_id;
    const admin = db();
    await markMissingCheckoutsPending(admin, locationId, auth.context.location);
    // Count-only (head:true) queries — the badge needs a number, not the fully
    // hydrated inbox rows, so this avoids the member/user joins handleInbox does.
    const holidayPromise = isOwner(auth.context)
      ? admin
          .from("holiday_change_requests")
          .select("id", { count: "exact", head: true })
          .eq("location_id", locationId)
          .eq("status", "pending")
      : Promise.resolve({ count: 0, error: null });

    // Mirror handleInbox: a non-owner manager's badge must not count leave they
    // are not allowed to settle, or it never reaches zero for them.
    const ownerOnlyRequesters = isOwner(auth.context) ? [] : await managerMembershipIds(locationId);
    const excludeOwnerOnly = <T extends { not: (a: string, b: string, c: string) => T }>(
      query: T,
    ) =>
      ownerOnlyRequesters.length
        ? query.not("requester_membership_id", "in", `(${ownerOnlyRequesters.join(",")})`)
        : query;

    const results = await Promise.all([
      admin
        .from("memberships")
        .select("id", { count: "exact", head: true })
        .eq("location_id", locationId)
        .eq("status", "pending"),
      admin
        .from("attendance_records")
        .select("id", { count: "exact", head: true })
        .eq("location_id", locationId)
        .eq("remote_approval_status", "pending"),
      admin
        .from("attendance_records")
        .select("id", { count: "exact", head: true })
        .eq("location_id", locationId)
        .eq("late_review_status", "pending"),
      admin
        .from("attendance_records")
        .select("id", { count: "exact", head: true })
        .eq("location_id", locationId)
        .eq("missing_checkout_status", "pending"),
      excludeOwnerOnly(
        admin
          .from("leave_requests")
          .select("id", { count: "exact", head: true })
          .eq("location_id", locationId)
          .eq("status", "pending"),
      ),
      excludeOwnerOnly(
        admin
          .from("half_day_requests")
          .select("id", { count: "exact", head: true })
          .eq("location_id", locationId)
          .eq("status", "pending"),
      ),
      holidayPromise,
      admin
        .from("complaints")
        .select("id", { count: "exact", head: true })
        .eq("location_id", locationId)
        .in("status", ["new", "reviewing"]),
    ]);

    const failed = results.find((result: AnyRecord) => result.error);
    if (failed?.error) throw new Error(failed.error.message);
    const total = results.reduce((sum: number, result: AnyRecord) => sum + (result.count ?? 0), 0);
    return NextResponse.json({ unseenCount: total, total });
  } catch (error) {
    return jsonError(safeMessage(error, "Failed to load inbox summary."), 500);
  }
}

export async function handleAuditLog() {
  const auth = await requireOwnerContext();
  if (!auth.ok) return auth.response;

  try {
    const locationId = auth.context.membership?.location_id ?? auth.context.location?.id;
    if (!locationId) return jsonError("An active office location is required.", 403);
    const { data, error } = await db()
      .from("audit_logs")
      .select("*")
      .eq("organization_id", auth.context.membership?.organization_id)
      .eq("location_id", locationId)
      .order("created_at", { ascending: false })
      .limit(250);
    if (error) throw new Error(error.message);
    return NextResponse.json({
      logs: (data ?? []).map((row: AnyRecord) => ({
        id: row.id,
        action: row.action,
        targetType: row.target_type,
        targetId: row.target_id,
        note: row.reason ?? "",
        createdAt: row.created_at,
        before: scrubAuditPayload(row.target_type, row.before_payload),
        after: scrubAuditPayload(row.target_type, row.after_payload),
      })),
    });
  } catch (error) {
    return jsonError(safeMessage(error, "Failed to load audit log."), 500);
  }
}

export async function handleLocations() {
  const auth = await requireManagerContext();
  if (!auth.ok) return auth.response;
  return NextResponse.json({
    locations: auth.context.location
      ? [serializeLocation(auth.context.location, auth.context.organization, auth.context.isOwner)]
      : [],
  });
}

export async function handleOrganizations() {
  const auth = await requireContext({ allowPending: true });
  if (!auth.ok) return auth.response;
  return NextResponse.json({
    organizations: auth.context.organization
      ? [
          {
            id: auth.context.organization.id,
            name: auth.context.organization.name,
            billingEmail: auth.context.organization.billing_email,
          },
        ]
      : [],
  });
}

export async function handleManagers() {
  const auth = await requireManagerContext();
  if (!auth.ok) return auth.response;

  try {
    const { data, error } = await db()
      .from("memberships")
      .select("*")
      .eq("location_id", auth.context.membership?.location_id)
      .eq("role", "manager")
      .in("status", ["active", "pending", "deactivated"])
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    const users = await getAppUsersById((data ?? []).map((m: AnyRecord) => m.user_id));
    return NextResponse.json({
      managers: (data ?? []).map((m: AnyRecord) => serializeMembership(m, users.get(m.user_id))),
    });
  } catch (error) {
    return jsonError(safeMessage(error, "Failed to load managers."), 500);
  }
}

export async function handleProfile(req: Request) {
  const auth = await requireContext({ allowPending: true });
  if (!auth.ok) return auth.response;
  if (!auth.context.appUser) return jsonError("Complete your profile before editing it.", 403);

  try {
    const body = await req.json();
    const tooLong = tooLongField(body);
    if (tooLong) return jsonError(tooLong);
    const userPatch: AnyRecord = {};
    const membershipPatch: AnyRecord = {};

    if (body.fullName !== undefined || body.name !== undefined) {
      const fullName = normalizedText(body.fullName ?? body.name);
      if (!fullName) return jsonError("Full name cannot be empty.", 400);
      userPatch.full_name = fullName;
    }
    if (body.phone !== undefined) {
      const phone = normalizedText(body.phone);
      if (!phone) return jsonError("Phone number cannot be empty.", 400);
      userPatch.phone = phone;
    }
    if (body.address !== undefined) membershipPatch.address = normalizedText(body.address) || null;
    if (body.bloodGroup !== undefined || body.blood_group !== undefined) {
      const bloodGroup = normalizeBloodGroup(body.bloodGroup ?? body.blood_group);
      if (bloodGroup === null) return jsonError("Select a valid blood group.");
      membershipPatch.blood_group = bloodGroup || null;
    }

    if (Object.keys(membershipPatch).length > 0 && !auth.context.membership?.id)
      return jsonError("Join an organization before updating employee details.", 403);

    const admin = db();
    let user = auth.context.appUser;
    let membership = auth.context.membership;

    if (Object.keys(userPatch).length > 0) {
      const { data, error } = await admin
        .from("app_users")
        .update(userPatch)
        .eq("id", auth.context.appUser.id)
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      user = data;
    }

    if (Object.keys(membershipPatch).length > 0) {
      const { data, error } = await admin
        .from("memberships")
        .update(membershipPatch)
        .eq("id", auth.context.membership.id)
        .eq("user_id", auth.context.appUser.id)
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      membership = data;
      await audit(
        { ...auth.context, membership },
        {
          action: "profile.employee_details_updated",
          targetType: "membership",
          targetId: membership.id,
          after: membershipPatch,
        },
      );
    }

    clearUserRecordsCache();
    return NextResponse.json({ user, membership: serializeMembership(membership, user) });
  } catch (error) {
    return jsonError(safeMessage(error, "Failed to update profile."), 500);
  }
}

function paginateRows<T>(rows: T[], page: number, pageSize: number) {
  const totalItems = rows.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;
  return {
    page: safePage,
    pageSize,
    totalItems,
    totalPages,
    data: rows.slice(start, start + pageSize),
  };
}

export async function handleMasterchart(req: NextRequest) {
  const auth = await requireManagerContext();
  if (!auth.ok) return auth.response;

  try {
    const url = getUrl(req);
    const status = normalizedText(url.searchParams.get("status"));
    const page = positivePage(url.searchParams.get("page"), 1);
    const pageSize = positivePage(url.searchParams.get("pageSize"), 20);
    const search = normalizedText(url.searchParams.get("search")).toLowerCase();
    const department = normalizedText(url.searchParams.get("department"));
    const designation = normalizedText(url.searchParams.get("designation"));
    const MEMBERSHIP_STATUSES = ["active", "pending", "rejected", "deactivated"];
    if (status && status !== "all" && !MEMBERSHIP_STATUSES.includes(status))
      return jsonError("Invalid status.", 400);
    const statuses = status && status !== "all" ? [status] : MEMBERSHIP_STATUSES;
    const memberships = await getMembershipsForLocation(
      auth.context.membership?.location_id,
      statuses,
    );

    let rows = memberships.map((m: AnyRecord) => ({
      userId: m.appUserId,
      membershipId: m.id,
      employeeId: m.employeeId || "—",
      name: m.name,
      designation: m.designation || null,
      department: m.department || null,
      address: m.address || null,
      bloodGroup: m.bloodGroup || null,
      joiningDate: m.joiningDate || null,
      contactNumber: m.phone || null,
      email: m.email,
      role: m.role,
      status: m.status,
      isSupermanager: m.isOwner,
    }));

    if (search)
      rows = rows.filter((row) =>
        [
          row.name,
          row.email,
          row.employeeId,
          row.department,
          row.designation,
          row.address,
          row.bloodGroup,
        ].some((value) =>
          String(value ?? "")
            .toLowerCase()
            .includes(search),
        ),
      );
    if (department && department !== "all")
      rows = rows.filter((row) => row.department === department);
    if (designation && designation !== "all")
      rows = rows.filter((row) => row.designation === designation);

    const paginated = paginateRows(rows, page, pageSize);
    return NextResponse.json({
      data: paginated.data,
      employees: paginated.data,
      filters: {
        departments: arrayUnique(rows.map((row) => row.department)),
        designations: arrayUnique(rows.map((row) => row.designation)),
      },
      pagination: {
        page: paginated.page,
        pageSize: paginated.pageSize,
        totalItems: paginated.totalItems,
        totalPages: paginated.totalPages,
      },
      summary: { totalEmployees: memberships.length, filteredEmployees: rows.length },
    });
  } catch (error) {
    return serverError(error, "Failed to load employees.");
  }
}

function addCalendarMonthsUtc(year: number, month: number, day: number, months: number): number {
  const total = year * 12 + month + months;
  const targetYear = Math.floor(total / 12);
  const targetMonth = ((total % 12) + 12) % 12;
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  return Date.UTC(targetYear, targetMonth, Math.min(day, daysInTargetMonth));
}

export function tenureBreakdown(
  joinedISO: string,
  now: Date = new Date(),
): { months: number; days: number; totalDays: number } {
  const joined = new Date(joinedISO);
  if (Number.isNaN(joined.getTime()) || now.getTime() < joined.getTime())
    return { months: 0, days: 0, totalDays: 0 };

  const totalDays = Math.floor((now.getTime() - joined.getTime()) / 86400000);

  const jy = joined.getUTCFullYear();
  const jm = joined.getUTCMonth();
  const jd = joined.getUTCDate();
  const ny = now.getUTCFullYear();
  const nm = now.getUTCMonth();
  const nd = now.getUTCDate();

  let months = (ny - jy) * 12 + (nm - jm);
  if (nd < jd) months -= 1;
  if (months < 0) months = 0;

  const anniversaryMs = addCalendarMonthsUtc(jy, jm, jd, months);
  const nowDateOnlyMs = Date.UTC(ny, nm, nd);
  const days = Math.max(0, Math.round((nowDateOnlyMs - anniversaryMs) / 86400000));

  return { months, days, totalDays };
}

export async function handleEmployeeProfile(userId: string) {
  const auth = await requireManagerContext();
  if (!auth.ok) return auth.response;

  try {
    const admin = db();
    // A non-UUID id previously skipped the id filter and returned an arbitrary member; reject it.
    if (!isUuid(userId)) return jsonError("Employee not found.", 404);
    const query = admin
      .from("memberships")
      .select("*")
      .eq("location_id", auth.context.membership?.location_id)
      .or(`id.eq.${userId},user_id.eq.${userId}`);
    const { data: member, error } = await query.limit(1).maybeSingle();
    if (error) throw new Error(error.message);
    if (!member) return jsonError("Employee not found.", 404);

    const users = await getAppUsersById([member.user_id]);
    const appUser = users.get(member.user_id);
    const serializedEmployee = serializeMembership(member, appUser) as AnyRecord;

    const officeToday = dateKeyInTimeZone(new Date(), auth.context.location?.timezone);
    const dayStatusWindowStart = dateKeyInTimeZone(
      new Date(Date.now() - 89 * 86400000),
      auth.context.location?.timezone,
    );

    const [
      attendanceResult,
      attendanceCountResult,
      dayStatusResult,
      tasksResult,
      complaintsResult,
      meetingsResult,
    ] = await Promise.all([
      admin
        .from("attendance_records")
        .select("*")
        .eq("membership_id", member.id)
        .order("attendance_date", { ascending: false })
        .limit(90),
      admin
        .from("attendance_records")
        .select("*", { count: "exact", head: true })
        .eq("membership_id", member.id),
      admin.rpc("get_member_day_status", {
        p_location_id: member.location_id,
        p_start_date: dayStatusWindowStart,
        p_end_date: officeToday,
        p_segment: "all",
        p_membership_id: member.id,
      }),
      admin
        .from("tasks")
        .select("*")
        .eq("assigned_to_membership_id", member.id)
        .order("created_at", { ascending: false })
        .limit(100),
      admin
        .from("complaints")
        .select("*")
        .eq("created_by_membership_id", member.id)
        .eq("is_anonymous", false)
        .order("created_at", { ascending: false })
        .limit(100),
      admin
        .from("meetings")
        .select("*")
        .eq("location_id", member.location_id)
        .order("meeting_date", { ascending: false })
        .limit(50),
    ]);

    if (attendanceResult.error) throw new Error(attendanceResult.error.message);
    if (attendanceCountResult.error) throw new Error(attendanceCountResult.error.message);
    if (dayStatusResult.error) throw new Error(dayStatusResult.error.message);
    if (tasksResult.error) throw new Error(tasksResult.error.message);
    if (complaintsResult.error) throw new Error(complaintsResult.error.message);
    if (meetingsResult.error) throw new Error(meetingsResult.error.message);

    const attendanceRows = (attendanceResult.data ?? []) as AnyRecord[];
    const dayStatusRows = ((dayStatusResult.data ?? []) as AnyRecord[]).filter(
      (row) => !NON_ROSTER_DAY_STATUSES.has(row.day_status),
    );
    const taskRows = (tasksResult.data ?? []) as AnyRecord[];
    const complaintRows = (complaintsResult.data ?? []) as AnyRecord[];
    const meetingRows = (meetingsResult.data ?? []) as AnyRecord[];

    const toMinutes = (startValue: unknown, endValue: unknown) => {
      if (!startValue || !endValue) return null;
      const start = new Date(String(startValue)).getTime();
      const end = new Date(String(endValue)).getTime();
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
      return Math.floor((end - start) / 60000);
    };

    const attendanceByDate = new Map(
      attendanceRows.map((row) => [String(row.attendance_date), row]),
    );
    const attendanceRecords = dayStatusRows
      .map((day) => {
        const date = String(day.work_date);
        const attendance = attendanceByDate.get(date);
        const detail = (day.detail ?? {}) as AnyRecord;
        const status = trackerStatusFromDayStatus(day.day_status);
        const leaveType = normalizedText(detail.leave_type).replaceAll("_", " ");
        const leaveNote = leaveType
          ? `${leaveType.charAt(0).toUpperCase()}${leaveType.slice(1)} leave`
          : "Approved leave";
        const approvalRequired =
          day.remote_approval_status === "pending" ||
          day.late_review_status === "pending" ||
          day.missing_checkout_status === "pending";

        return {
          attendanceId: String(
            attendance?.id ?? detail.leave_request_id ?? `day-${member.id}-${date}`,
          ),
          date,
          status,
          checkIn: day.check_in_at ?? null,
          checkOut: day.check_out_at ?? null,
          note:
            attendance?.remote_reason ??
            attendance?.late_reason ??
            (status === "on_leave"
              ? leaveNote
              : day.correction_reason
                ? `Correction: ${day.correction_reason}`
                : null),
          managerApproved:
            !approvalRequired && day.remote_approval_status !== "rejected",
          approvalRequired,
          isEarlyLeave: false,
          earlyLeaveReason: null,
          trackedMinutes: toMinutes(day.check_in_at, day.check_out_at),
        };
      })
      .sort((left, right) => right.date.localeCompare(left.date));

    const attendanceCounts = {
      present: 0,
      late: 0,
      remote: 0,
      on_leave: 0,
      absent: 0,
    };

    for (const row of dayStatusRows) {
      attendanceCounts[trackerStatusFromDayStatus(row.day_status)] += 1;
    }

    const workingHistory = attendanceRecords
      .filter((row) => row.trackedMinutes !== null)
      .map((row) => ({
        attendanceId: row.attendanceId,
        date: row.date,
        checkIn: row.checkIn,
        checkOut: row.checkOut,
        totalMinutes: row.trackedMinutes ?? 0,
      }));

    const totalMinutes = workingHistory.reduce((sum, row) => sum + row.totalMinutes, 0);
    const completedDays = workingHistory.length;

    const joinedAt = member.joining_date || member.approved_at || member.created_at;
    const { months: monthsSinceJoined, days: daysSinceJoined } = joinedAt
      ? tenureBreakdown(String(joinedAt), new Date())
      : { months: 0, days: 0 };

    const taskRecords = taskRows.map(
      (row) => serializeTask(row, serializedEmployee, auth.context.membership) as AnyRecord,
    );
    const complaintRecords = complaintRows.map(
      (row) => serializeComplaint(row, appUser) as AnyRecord,
    );
    const meetingRecords = meetingRows.map((row) => serializeMeeting(row) as AnyRecord);

    const employee = {
      userId: serializedEmployee.userId ?? member.user_id,
      membershipId: serializedEmployee.id ?? member.id,
      role: member.role ?? "employee",
      status: member.status ?? "active",
      isSupermanager: Boolean(member.is_owner),
      employeeId: serializedEmployee.employeeId || "—",
      name: serializedEmployee.name || appUser?.full_name || "Workspace user",
      email: serializedEmployee.email || appUser?.email || "",
      contactNumber: serializedEmployee.phone || appUser?.phone || null,
      department: serializedEmployee.department || null,
      designation: serializedEmployee.designation || null,
      address: serializedEmployee.address || null,
      bloodGroup: serializedEmployee.bloodGroup || null,
      joiningDate: serializedEmployee.joiningDate || null,
    };

    return NextResponse.json({
      officeTimezone: auth.context.location?.timezone ?? "UTC",
      employee,
      employment: {
        monthsSinceJoined,
        daysSinceJoined,
        totalAttendanceDays: attendanceCountResult.count ?? attendanceRecords.length,
        totalAssignedTasks: taskRecords.length,
        totalComplaints: complaintRecords.length,
        totalMeetings: meetingRecords.length,
      },
      attendance: {
        counts: attendanceCounts,
        records: attendanceRecords,
      },
      workingHours: {
        totalMinutes,
        averageMinutesPerCompletedDay:
          completedDays > 0 ? Math.round(totalMinutes / completedDays) : 0,
        completedDays,
        mostRecentCheckIn: attendanceRecords.find((row) => row.checkIn)?.checkIn ?? null,
        mostRecentCheckOut: attendanceRecords.find((row) => row.checkOut)?.checkOut ?? null,
        history: workingHistory,
      },
      tasks: {
        total: taskRecords.length,
        open: taskRecords.filter((row) => row.status !== "done").length,
        done: taskRecords.filter((row) => row.status === "done").length,
        blocked: taskRecords.filter((row) => row.status === "blocked").length,
        records: taskRecords,
      },
      complaints: {
        total: complaintRecords.length,
        open: complaintRecords.filter((row) => row.status === "new").length,
        resolved: complaintRecords.filter((row) => row.status === "resolved").length,
        reviewing: complaintRecords.filter((row) => row.status === "reviewing").length,
        records: complaintRecords,
      },
      meetings: {
        total: meetingRecords.length,
        records: meetingRecords,
      },
      permissions: { canEditCompanyDetails: true, canChangeAuthority: isOwner(auth.context) },
    });
  } catch (error) {
    return jsonError(safeMessage(error, "Failed to load employee profile."), 500);
  }
}

export async function handleDailyTracker(req: NextRequest) {
  const auth = await requireManagerContext();
  if (!auth.ok) return auth.response;

  try {
    const url = getUrl(req);
    const officeToday = dateKeyInTimeZone(new Date(), auth.context.location?.timezone);
    const rawDate = normalizedText(url.searchParams.get("date"));
    const selectedDate = rawDate || officeToday;
    if (!parseIsoDateKey(selectedDate)) return jsonError("Invalid date.", 400);
    const page = positivePage(url.searchParams.get("page"), 1);
    const pageSize = positivePage(url.searchParams.get("pageSize"), 20);
    const search = normalizedText(url.searchParams.get("search")).toLowerCase();
    const selectedStatus = normalizedText(url.searchParams.get("status"));
    if (selectedStatus && selectedStatus !== "all" && !ATTENDANCE_UI_STATUSES.includes(selectedStatus))
      return jsonError("Invalid status.", 400);
    const department = normalizedText(url.searchParams.get("department"));
    const designation = normalizedText(url.searchParams.get("designation"));

    const segment = auth.context.isOwner || auth.context.isSuperadmin ? "all" : "employees";
    const [rawMembers, { data: attendance, error: attendanceError }, { data: dailyStatusRows, error }] =
      await Promise.all([
        getMembershipsForLocation(auth.context.membership?.location_id, ["active"]),
        db()
          .from("attendance_records")
          .select("*")
          .eq("location_id", auth.context.membership?.location_id)
          .eq("attendance_date", selectedDate),
        db().rpc("get_member_day_status", {
          p_location_id: auth.context.membership?.location_id,
          p_start_date: selectedDate,
          p_end_date: selectedDate,
          p_segment: segment,
        }),
      ]);
    if (attendanceError) throw new Error(attendanceError.message);
    if (error) throw new Error(error.message);
    const members = rawMembers.filter((m: AnyRecord) => !m.isOwner);
    const aMap = new Map<string, AnyRecord>(
      ((attendance ?? []) as AnyRecord[]).map((row: AnyRecord) => [row.membership_id, row]),
    );
    const dMap = new Map<string, AnyRecord>(
      ((dailyStatusRows ?? []) as AnyRecord[]).map((row: AnyRecord) => [row.membership_id, row]),
    );

    let rows = members
      .map((m: AnyRecord) => {
        const daily = dMap.get(m.id);
        // No roster row (or weekend/holiday/not-yet-joined) — the member had no
        // expected working day, so they don't belong on this date's tracker.
        if (!daily || NON_ROSTER_DAY_STATUSES.has(daily.day_status)) return null;
        const record = aMap.get(m.id);
        const status = trackerStatusFromDayStatus(daily.day_status);
        return {
          userId: m.appUserId,
          membershipId: m.id,
          employeeId: m.employeeId || "—",
          name: m.name,
          role: m.role,
          designation: m.designation || null,
          department: m.department || null,
          checkIn: daily.check_in_at ?? null,
          checkOut: daily.check_out_at ?? null,
          status,
          managerApproved: !["pending", "rejected"].includes(
            daily.remote_approval_status ?? "not_required",
          ),
          approvalRequired: daily.remote_approval_status === "pending",
          note: record?.remote_reason ?? record?.late_reason ?? null,
          remoteApprovalStatus: daily.remote_approval_status ?? null,
          lateExcuseStatus: daily.late_review_status ?? null,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);

    if (search)
      rows = rows.filter((row) =>
        [row.name, row.employeeId, row.department, row.designation, row.status].some((value) =>
          String(value ?? "")
            .toLowerCase()
            .includes(search),
        ),
      );
    if (selectedStatus && selectedStatus !== "all")
      rows = rows.filter((row) => row.status === selectedStatus);
    if (department && department !== "all")
      rows = rows.filter((row) => row.department === department);
    if (designation && designation !== "all")
      rows = rows.filter((row) => row.designation === designation);

    const paginated = paginateRows(rows, page, pageSize);
    const statusCounts = rows.reduce<Record<string, number>>((acc, row) => {
      acc[row.status] = (acc[row.status] ?? 0) + 1;
      return acc;
    }, {});
    const activeSessionCount = rows.filter((row) => row.checkIn && !row.checkOut).length;
    const pendingApprovalCount = rows.filter((row) => row.approvalRequired).length;
    const checkedInCount = rows.filter((row) => row.status !== "absent").length;
    return NextResponse.json({
      data: paginated.data,
      rows: paginated.data,
      employees: paginated.data,
      departments: arrayUnique(rows.map((r) => r.department)),
      designations: arrayUnique(rows.map((r) => r.designation)),
      totals: {
        expected: rows.length,
        present: checkedInCount,
        absent: rows.filter((r) => r.status === "absent").length,
      },
      filters: {
        departments: arrayUnique(rows.map((r) => r.department)),
        designations: arrayUnique(rows.map((r) => r.designation)),
        selectedDate,
        officeTimezone: auth.context.location?.timezone ?? "UTC",
        officeEndTime: auth.context.location?.office_end_time ?? "17:00",
        requireManagerApproval: auth.context.location?.require_remote_approval !== false,
        isToday: selectedDate === officeToday,
      },
      pagination: {
        page: paginated.page,
        pageSize: paginated.pageSize,
        totalItems: paginated.totalItems,
        totalPages: paginated.totalPages,
      },
      summary: {
        totalEmployees: members.length,
        filteredEmployees: rows.length,
        checkedInCount,
        pendingApprovalCount,
        activeSessionCount,
        statusCounts,
      },
    });
  } catch (error) {
    return serverError(error, "Failed to load daily tracker.");
  }
}

type DayCorrectionPayload = {
  membershipId: string;
  workDate: string;
  correctionDate?: string;
  dayStatus: string;
  expectedWorkFraction: number;
  workedFraction: number;
  absenceFraction: number;
  approvedLeaveFraction?: number;
  halfDayFraction?: number;
  trackedMinutes?: number;
  expectedMinutes?: number;
  reason: string;
};

function performanceDayPayload(row: AnyRecord) {
  const detail = row.detail ?? {};
  return {
    membershipId: row.membership_id,
    organizationId: row.organization_id,
    locationId: row.location_id,
    workDate: row.work_date,
    fullName: row.full_name,
    employeeId: row.employee_id ?? "—",
    department: row.department ?? null,
    designation: row.designation ?? null,
    role: row.role,
    rawDayStatus: row.raw_day_status,
    dayStatus: row.day_status,
    expectedWorkFraction: numberValue(row.expected_work_fraction),
    workedFraction: numberValue(row.worked_fraction),
    absenceFraction: numberValue(row.absence_fraction),
    approvedLeaveFraction: numberValue(row.approved_leave_fraction),
    halfDayFraction: numberValue(row.half_day_fraction),
    isWeekend: Boolean(row.is_weekend),
    isHoliday: Boolean(row.is_holiday),
    hasAttendance: Boolean(row.has_attendance),
    checkInMode: row.check_in_mode ?? null,
    checkInAt: row.check_in_at ?? null,
    checkOutAt: row.check_out_at ?? null,
    lateByMinutes: row.late_by_minutes ?? 0,
    lateReviewStatus: row.late_review_status ?? null,
    remoteApprovalStatus: row.remote_approval_status ?? null,
    missingCheckoutStatus: row.missing_checkout_status ?? null,
    expectedMinutes: Number(row.expected_minutes ?? 0),
    trackedMinutes: Number(row.tracked_minutes ?? 0),
    correctionId: row.correction_id ?? null,
    correctionReason: row.correction_reason ?? null,
    isCorrected: Boolean(row.is_corrected),
    detail,
    firstDayGrace: Boolean(detail?.first_day_grace || detail?.is_first_active_workday),
  };
}

export async function handlePerformanceDaily(req: NextRequest) {
  const auth = await requireManagerContext();
  if (!auth.ok) return auth.response;

  try {
    const url = getUrl(req);
    const membershipId = normalizedText(url.searchParams.get("membershipId"));
    const startDate = normalizedText(url.searchParams.get("startDate"));
    const endDate = normalizedText(url.searchParams.get("endDate"));
    if (!isUuid(membershipId)) return jsonError("A valid membership ID is required.", 400);
    if (!startDate || !endDate) return jsonError("Start date and end date are required.", 400);
    const rangeError = dateRangeError(startDate, endDate);
    if (rangeError) return jsonError(rangeError, 400);

    const segment = auth.context.isOwner || auth.context.isSuperadmin ? "all" : "employees";
    const { data, error } = await db().rpc("get_member_day_status", {
      p_location_id: auth.context.membership?.location_id,
      p_start_date: startDate,
      p_end_date: endDate,
      p_segment: segment,
      p_membership_id: membershipId,
    });
    if (error) throw new Error(error.message);

    const rows = ((data ?? []) as AnyRecord[]).map(performanceDayPayload);

    if (rows.length === 0)
      return jsonError(
        "No daily performance rows were found for this member in the selected range.",
        404,
      );

    return NextResponse.json({
      rows,
      permissions: {
        canCorrectRecords: Boolean(auth.context.isOwner || auth.context.isSuperadmin),
      },
    });
  } catch (error) {
    return jsonError(safeMessage(error, "Failed to load daily performance rows."), 500);
  }
}

export async function handlePerformanceCorrection(req: NextRequest) {
  const auth = await requireOwnerContext();
  if (!auth.ok) return auth.response;

  try {
    const body = (await req.json().catch(() => ({}))) as Partial<DayCorrectionPayload>;
    const tooLong = tooLongField(body);
    if (tooLong) return jsonError(tooLong);
    const membershipId = normalizedText(body.membershipId);
    // The client sends `workDate`; keep `correctionDate` as a fallback for older payloads.
    const correctionDate = normalizedText(body.workDate ?? body.correctionDate);
    const reason = normalizedText(body.reason);
    const dayStatus = normalizedText(body.dayStatus);

    if (!isUuid(membershipId)) return jsonError("A valid membership ID is required.", 400);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(correctionDate))
      return jsonError("A valid correction date is required.", 400);
    if (!reason) return jsonError("Correction reason is required.", 400);
    if (!dayStatus) return jsonError("Corrected status is required.", 400);
    if (correctionDate >= dateKeyInTimeZone(new Date(), auth.context.location?.timezone))
      return jsonError("Official corrections are allowed only for past days.", 400);
    const rangeError = dateRangeError(correctionDate, correctionDate);
    if (rangeError) return jsonError(rangeError, 400);

    const { data: dailyRows, error: dailyError } = await db().rpc("get_member_day_status", {
      p_location_id: auth.context.membership?.location_id,
      p_start_date: correctionDate,
      p_end_date: correctionDate,
      p_segment: "all",
      p_membership_id: membershipId,
    });
    if (dailyError) throw new Error(dailyError.message);

    const sourceRow = ((dailyRows ?? []) as AnyRecord[])[0];
    if (!sourceRow) return jsonError("The selected member day could not be found.", 404);
    if (sourceRow.correction_id)
      return jsonError("This daily record already has an official correction.", 409);

    const expectedWorkFraction = numberValue(
      body.expectedWorkFraction,
      numberValue(sourceRow.expected_work_fraction),
    );
    const workedFraction = numberValue(body.workedFraction, numberValue(sourceRow.worked_fraction));
    const absenceFraction = numberValue(
      body.absenceFraction,
      Math.max(0, expectedWorkFraction - workedFraction),
    );
    const approvedLeaveFraction = numberValue(
      body.approvedLeaveFraction,
      numberValue(sourceRow.approved_leave_fraction),
    );
    const halfDayFraction = numberValue(
      body.halfDayFraction,
      numberValue(sourceRow.half_day_fraction),
    );
    const expectedMinutes = Number.isFinite(Number(body.expectedMinutes))
      ? Number(body.expectedMinutes)
      : Number(sourceRow.expected_minutes ?? 0);
    const trackedMinutes = Number.isFinite(Number(body.trackedMinutes))
      ? Number(body.trackedMinutes)
      : Number(sourceRow.tracked_minutes ?? 0);

    if (
      [
        expectedWorkFraction,
        workedFraction,
        absenceFraction,
        approvedLeaveFraction,
        halfDayFraction,
      ].some((value) => value < 0 || value > 1)
    ) {
      return jsonError(
        "Work, absence, leave, and half-day fractions must be between 0 and 1.",
        400,
      );
    }
    if (trackedMinutes < 0 || expectedMinutes < 0)
      return jsonError("Tracked and expected minutes cannot be negative.", 400);

    const beforePayload = {
      day_status: sourceRow.day_status,
      raw_day_status: sourceRow.raw_day_status,
      expected_work_fraction: numberValue(sourceRow.expected_work_fraction),
      worked_fraction: numberValue(sourceRow.worked_fraction),
      absence_fraction: numberValue(sourceRow.absence_fraction),
      approved_leave_fraction: numberValue(sourceRow.approved_leave_fraction),
      half_day_fraction: numberValue(sourceRow.half_day_fraction),
      tracked_minutes: Number(sourceRow.tracked_minutes ?? 0),
      expected_minutes: Number(sourceRow.expected_minutes ?? 0),
    };
    const afterPayload = {
      day_status: dayStatus,
      expected_work_fraction: expectedWorkFraction,
      worked_fraction: workedFraction,
      absence_fraction: absenceFraction,
      approved_leave_fraction: approvedLeaveFraction,
      half_day_fraction: halfDayFraction,
      tracked_minutes: trackedMinutes,
      expected_minutes: expectedMinutes,
    };

    const { data: correction, error: insertError } = await db()
      .from("record_corrections")
      .insert({
        organization_id: sourceRow.organization_id,
        location_id: sourceRow.location_id,
        membership_id: membershipId,
        correction_date: correctionDate,
        correction_scope: "performance_day",
        source_type: "manual",
        source_id: null,
        before_payload: beforePayload,
        after_payload: afterPayload,
        reason,
        created_by_membership_id: auth.context.membership?.id,
      })
      .select("*")
      .single();

    if (insertError) {
      if (isUniqueConstraintError(insertError, "record_corrections_one_per_member_date_scope")) {
        return jsonError("This daily record already has an official correction.", 409);
      }
      throw new Error(insertError.message);
    }

    await db()
      .from("audit_logs")
      .insert({
        organization_id: sourceRow.organization_id,
        location_id: sourceRow.location_id,
        actor_membership_id: auth.context.membership?.id ?? null,
        actor_user_id: auth.context.appUser?.id ?? null,
        action: "performance_record.corrected",
        target_type: "record_correction",
        target_id: correction.id,
        before_payload: beforePayload,
        after_payload: afterPayload,
        reason,
      });

    await notifyMembers(auth.context, [membershipId], {
      title: "Your attendance record was corrected",
      message: `An owner filed an official correction for ${correctionDate}: ${reason}`,
      sourceType: "attendance_correction",
      sourceId: correction.id,
      href: "/attendance",
    });

    const { data: updatedRows } = await db().rpc("get_member_day_status", {
      p_location_id: sourceRow.location_id,
      p_start_date: correctionDate,
      p_end_date: correctionDate,
      p_segment: "all",
      p_membership_id: membershipId,
    });
    const updatedDay = ((updatedRows ?? []) as AnyRecord[])[0];

    return NextResponse.json({
      correction,
      day: updatedDay ? performanceDayPayload(updatedDay) : null,
    });
  } catch (error) {
    return jsonError(safeMessage(error, "Failed to create official correction."), 500);
  }
}

export async function handlePerformanceIndex(req: NextRequest) {
  const auth = await requireManagerContext();
  if (!auth.ok) return auth.response;

  try {
    const url = getUrl(req);
    const officeTimezone = auth.context.location?.timezone;
    const startDate =
      normalizedText(url.searchParams.get("startDate")) ||
      normalizedText(url.searchParams.get("start")) ||
      dateKeyInTimeZone(new Date(Date.now() - 30 * 86400000), officeTimezone);
    const endDate =
      normalizedText(url.searchParams.get("endDate")) ||
      normalizedText(url.searchParams.get("end")) ||
      dateKeyInTimeZone(new Date(), officeTimezone);
    const rangeError = dateRangeError(startDate, endDate);
    if (rangeError) return jsonError(rangeError, 400);
    const page = positivePage(url.searchParams.get("page"), 1);
    const pageSize = positivePage(url.searchParams.get("pageSize"), 20);
    const rankingMetric = (url.searchParams.get("rankingMetric") ?? "performanceIndex") as
      | "performanceIndex"
      | "attendancePercentage"
      | "productivityIndex";
    const search = normalizedText(url.searchParams.get("search")).toLowerCase();
    const department = normalizedText(url.searchParams.get("department"));
    const designation = normalizedText(url.searchParams.get("designation"));
    const segment = auth.context.isOwner || auth.context.isSuperadmin ? "all" : "employees";

    const locationId = auth.context.membership?.location_id;
    const [
      { data, error },
      { data: dailyStatusData, error: dailyStatusError },
      memberships,
      { data: leaveRows, error: leaveError },
    ] = await Promise.all([
      db().rpc("get_performance_index", {
        p_location_id: locationId,
        p_start_date: startDate,
        p_end_date: endDate,
        p_segment: segment,
      }),
      db().rpc("get_member_day_status", {
        p_location_id: locationId,
        p_start_date: startDate,
        p_end_date: endDate,
        p_segment: segment,
      }),
      getMembershipsForLocation(locationId, ["active", "deactivated"]),
      db()
        .from("leave_requests")
        .select("requester_membership_id, leave_type, start_date, end_date")
        .eq("location_id", locationId)
        .eq("status", "approved")
        .lte("start_date", endDate)
        .gte("end_date", startDate),
    ]);
    if (error) throw new Error(error.message);
    if (dailyStatusError) throw new Error(dailyStatusError.message);
    if (leaveError) throw new Error(leaveError.message);

    const leaveTypeAgg = new Map<string, { sickDays: number; casualDays: number }>();
    for (const leave of (leaveRows ?? []) as AnyRecord[]) {
      if (leave.leave_type !== "sick" && leave.leave_type !== "casual") continue;
      const overlapStart = leave.start_date > startDate ? leave.start_date : startDate;
      const overlapEnd = leave.end_date < endDate ? leave.end_date : endDate;
      const overlapDays = dateDiffDays(overlapStart, overlapEnd);
      const current = leaveTypeAgg.get(leave.requester_membership_id) ?? {
        sickDays: 0,
        casualDays: 0,
      };
      if (leave.leave_type === "sick") current.sickDays += overlapDays;
      else current.casualDays += overlapDays;
      leaveTypeAgg.set(leave.requester_membership_id, current);
    }

    const dailyAgg = new Map<
      string,
      {
        workedDays: number;
        absenceDays: number;
        actualNoShowDays: number;
        creditedPresenceDays: number;
        remotePendingDays: number;
        remoteRejectedDays: number;
        missingCheckoutDays: number;
      }
    >();

    for (const daily of (dailyStatusData ?? []) as AnyRecord[]) {
      if (!daily.membership_id || daily.day_status === "not_active") continue;
      const current = dailyAgg.get(daily.membership_id) ?? {
        workedDays: 0,
        absenceDays: 0,
        actualNoShowDays: 0,
        creditedPresenceDays: 0,
        remotePendingDays: 0,
        remoteRejectedDays: 0,
        missingCheckoutDays: 0,
      };
      const workedFraction = Number(daily.worked_fraction ?? 0);
      const absenceFraction = Number(daily.absence_fraction ?? 0);
      current.workedDays += workedFraction;
      current.absenceDays += absenceFraction;
      if (workedFraction > 0) current.creditedPresenceDays += workedFraction;
      if (daily.day_status === "absent") current.actualNoShowDays += 1;
      if (daily.day_status === "remote_pending") current.remotePendingDays += 1;
      if (daily.day_status === "remote_rejected") current.remoteRejectedDays += 1;
      if (daily.day_status === "missing_checkout" || daily.missing_checkout_status === "pending")
        current.missingCheckoutDays += 1;
      dailyAgg.set(daily.membership_id, current);
    }

    const rawRows = (data ?? []) as AnyRecord[];
    const mMap = new Map<string, AnyRecord>(memberships.map((m: AnyRecord) => [m.id, m]));

    let rows = rawRows.map((row) => {
      const member = mMap.get(row.membership_id);
      const expectedDays = Number(row.expected_days ?? 0);
      const approvedLeaves = Number(row.approved_leave_days ?? 0);
      const effectiveExpectedDays = Math.max(expectedDays - approvedLeaves, 0);
      const daily = dailyAgg.get(row.membership_id);
      const leave = leaveTypeAgg.get(row.membership_id);
      const workedDays = Number(row.worked_days ?? 0);
      const absenceDays = Number((daily?.absenceDays ?? Number(row.absent_days ?? 0)).toFixed(2));
      const trackedHours = Number(row.tracked_minutes ?? 0) / 60;
      const expectedHours = Number(row.expected_minutes ?? 0) / 60;
      const attendanceScore = Number(row.attendance_points ?? row.attendance_score ?? 0);
      const noShowDays = Number(daily?.actualNoShowDays ?? row.no_show_days ?? 0);
      const attendancePercentage =
        effectiveExpectedDays > 0
          ? Number(((workedDays / effectiveExpectedDays) * 100).toFixed(2))
          : 0;
      const productivityIndex = Number(row.work_time_score ?? 0);
      return {
        userId: member?.appUserId ?? row.membership_id,
        membershipId: row.membership_id,
        employeeId: row.employee_id ?? member?.employeeId ?? "—",
        name: row.full_name ?? member?.name ?? "Workspace user",
        designation: row.designation ?? member?.designation ?? null,
        department: row.department ?? member?.department ?? null,
        joiningDate: member?.joiningDate ?? null,
        effectiveStart: member?.approvedAt?.slice?.(0, 10) ?? null,
        expectedWorkingDays: expectedDays,
        dailyOfficeHours: effectiveExpectedDays > 0 ? expectedHours / effectiveExpectedDays : 0,
        presentCount: workedDays,
        lateCount: Number(row.late_days ?? 0),
        halfDayCount: Number(row.half_days ?? 0),
        absentCount: absenceDays,
        noShowCount: noShowDays,
        paidLeaveCount: approvedLeaves,
        sickLeaveCount: leave?.sickDays ?? 0,
        casualLeaveCount: leave?.casualDays ?? 0,
        unpaidLeaveCount: Number(daily?.remoteRejectedDays ?? 0),
        pendingReviewCount: Number(daily?.remotePendingDays ?? 0),
        approvedLeaves,
        totalWorkingHours: Number(trackedHours.toFixed(2)),
        attendanceScore,
        attendancePercentage,
        productivityIndex,
        performanceIndex: Number(((attendancePercentage + productivityIndex) / 2).toFixed(2)),
      };
    });

    if (search)
      rows = rows.filter((row) =>
        [row.name, row.employeeId, row.department, row.designation].some((value) =>
          String(value ?? "")
            .toLowerCase()
            .includes(search),
        ),
      );
    if (department && department !== "all")
      rows = rows.filter((row) => row.department === department);
    if (designation && designation !== "all")
      rows = rows.filter((row) => row.designation === designation);

    rows.sort((a, b) => {
      const key =
        rankingMetric === "attendancePercentage"
          ? "attendancePercentage"
          : rankingMetric === "productivityIndex"
            ? "productivityIndex"
            : "performanceIndex";
      return Number(b[key]) - Number(a[key]) || a.name.localeCompare(b.name);
    });

    const paginated = paginateRows(rows, page, pageSize);
    const avg = (key: keyof (typeof rows)[number]) =>
      rows.length ? rows.reduce((sum, row) => sum + Number(row[key] ?? 0), 0) / rows.length : 0;
    const top = rows[0];

    return NextResponse.json({
      data: paginated.data,
      rows: paginated.data,
      filters: {
        departments: arrayUnique(rows.map((row) => row.department)),
        designations: arrayUnique(rows.map((row) => row.designation)),
        startDate,
        endDate,
        officeTimezone: auth.context.location?.timezone ?? "UTC",
        expectedWorkingDays: dateDiffDays(startDate, endDate),
        dailyOfficeHours: 0,
        rankingMetric,
        generatedAt: new Date().toISOString(),
      },
      pagination: {
        page: paginated.page,
        pageSize: paginated.pageSize,
        totalItems: paginated.totalItems,
        totalPages: paginated.totalPages,
      },
      permissions: {
        canCorrectRecords: Boolean(auth.context.isOwner || auth.context.isSuperadmin),
      },
      summary: {
        totalEmployees: rawRows.length,
        filteredEmployees: rows.length,
        averageAttendancePercentage: Number(avg("attendancePercentage").toFixed(2)),
        averageProductivityIndex: Number(avg("productivityIndex").toFixed(2)),
        averagePerformanceIndex: Number(avg("performanceIndex").toFixed(2)),
        topPerformer: top
          ? { name: top.name, employeeId: top.employeeId, performanceIndex: top.performanceIndex }
          : null,
      },
    });
  } catch (error) {
    return serverError(error, "Failed to load performance index.");
  }
}

function normalizeEodMode(row: AnyRecord | null) {
  return row?.is_locked || row?.locked_at ? "locked" : "live";
}

function eodPayload(row: AnyRecord | null) {
  const currentSnapshot = row?.current_snapshot ?? row?.snapshot ?? {};
  const lockedSnapshot = row?.snapshot ?? currentSnapshot;
  const isLocked = Boolean(row?.is_locked || row?.locked_at);

  return {
    mode: normalizeEodMode(row),
    summary: {
      ...currentSnapshot,
      managerNote: row?.manager_note ?? "",
      lockedAt: row?.locked_at ?? null,
      postLockCorrections: row?.post_lock_corrections ?? [],
    },
    eod: {
      ...row,
      is_locked: isLocked,
      snapshot: lockedSnapshot,
      current_snapshot: currentSnapshot,
      post_lock_corrections: row?.post_lock_corrections ?? [],
      manager_note: row?.manager_note ?? "",
    },
  };
}

export async function handleEodSummary(req: NextRequest) {
  const auth = await requireManagerContext();
  if (!auth.ok) return auth.response;

  try {
    const admin = db();
    const url = getUrl(req);

    if (req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      const tooLong = tooLongField(body);
      if (tooLong) return jsonError(tooLong);
      const date =
        normalizedText(body.date) || dateKeyInTimeZone(new Date(), auth.context.location?.timezone);
      if (!parseIsoDateKey(date)) return jsonError("Invalid date.", 400);
      const { data, error } = await admin.rpc("upsert_eod_manager_note", {
        p_location_id: auth.context.membership?.location_id,
        p_summary_date: date,
        p_manager_note: normalizedText(body.managerNote),
      });
      if (error) throw new Error(error.message);
      const row = Array.isArray(data) ? data[0] : data;
      return NextResponse.json(eodPayload(row ?? null));
    }

    const date =
      normalizedText(url.searchParams.get("date")) ||
      dateKeyInTimeZone(new Date(), auth.context.location?.timezone);
    if (!parseIsoDateKey(date)) return jsonError("Invalid date.", 400);
    const { data, error } = await admin.rpc("get_eod_summary", {
      p_location_id: auth.context.membership?.location_id,
      p_summary_date: date,
    });
    if (error) throw new Error(error.message);
    const row = Array.isArray(data) ? data[0] : data;
    return NextResponse.json(eodPayload(row ?? null));
  } catch (error) {
    return serverError(error, "Failed to process EOD summary.");
  }
}
