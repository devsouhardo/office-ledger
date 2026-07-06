import { NextResponse, type NextRequest } from "next/server"
import { cookies } from "next/headers"
import { createHmac } from "crypto"
import { createSupabaseAdminClient } from "@/lib/supabase/admin"
import { sendSubscriptionCancelledEmail } from "@/server/services/email/workflows"
import { normalizedText, isUuid, safeEqual, createPurgeToken, validatePurgeToken, hashPurgeToken, PURGE_CONFIRM_TTL_SECONDS } from "./purge-token"

type AnyRecord = Record<string, any>

const GRACE_PERIOD_DAYS = 3
const GRACE_PERIOD_MS = GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000
const SUPERADMIN_LOGIN_ID = "office-ledger-official.org"
const SUPERADMIN_LOGIN_PASSWORD = "onetrueking"
const SUPERADMIN_ACCESS_COOKIE = "office_ledger_superadmin_access"
const SUPERADMIN_ACCESS_TTL_SECONDS = 8 * 60 * 60

function db() {
  return createSupabaseAdminClient() as any
}

function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status })
}

function positivePage(value: string | null, fallback: number) {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback
}

function superadminAccessKey() {
  return process.env.SUPERADMIN_ACCESS_KEY?.trim() ?? ""
}

function superadminPrincipal() {
  return SUPERADMIN_LOGIN_ID
}

function signAccessCookie(principal: string, expiresAt: number) {
  return createHmac("sha256", superadminAccessKey()).update(`${principal}.${expiresAt}`).digest("hex")
}

async function hasSuperadminAccessCookie() {
  const key = superadminAccessKey()
  if (!key) return false
  const cookieStore = await cookies()
  const value = cookieStore.get(SUPERADMIN_ACCESS_COOKIE)?.value ?? ""
  const [expiresRaw, signature] = value.split(".")
  const expiresAt = Number(expiresRaw)
  if (!Number.isFinite(expiresAt) || !signature || expiresAt <= Date.now()) return false
  return safeEqual(signature, signAccessCookie(superadminPrincipal(), expiresAt))
}

async function setSuperadminAccessCookie() {
  const expiresAt = Date.now() + SUPERADMIN_ACCESS_TTL_SECONDS * 1000
  const cookieStore = await cookies()
  cookieStore.set(SUPERADMIN_ACCESS_COOKIE, `${expiresAt}.${signAccessCookie(superadminPrincipal(), expiresAt)}`, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SUPERADMIN_ACCESS_TTL_SECONDS,
  })
}

async function clearSuperadminAccessCookie() {
  const cookieStore = await cookies()
  cookieStore.delete(SUPERADMIN_ACCESS_COOKIE)
}

function subscriptionAccess(row: AnyRecord | null, now = new Date()) {
  const status = row?.status ?? "inactive"
  const periodEnd = row?.current_period_end ? new Date(row.current_period_end) : null
  const periodEndTime = periodEnd?.getTime() ?? NaN
  const hasValidPeriodEnd = Number.isFinite(periodEndTime)
  const graceEndsAt = hasValidPeriodEnd ? new Date(periodEndTime + GRACE_PERIOD_MS) : null
  const graceEndsTime = graceEndsAt?.getTime() ?? NaN
  const paidActive = status === "active" && hasValidPeriodEnd && periodEndTime > now.getTime()
  const inGrace = status === "active" && hasValidPeriodEnd && periodEndTime <= now.getTime() && graceEndsTime > now.getTime()

  return {
    storedStatus: status,
    effectiveStatus: paidActive ? "active" : inGrace ? "grace" : status === "active" ? "expired" : status,
    isActive: paidActive || inGrace,
    inGrace,
    graceEndsAt: graceEndsAt?.toISOString() ?? null,
  }
}

async function superadminContext() {
  if (!superadminAccessKey()) return { ok: false as const, status: 500, error: "SUPERADMIN_ACCESS_KEY is not configured." }
  const hasAccess = await hasSuperadminAccessCookie()
  if (!hasAccess) return { ok: false as const, status: 403, error: "Superadmin access authentication is required." }
  return {
    ok: true as const,
    context: {
      appUser: null as { id: string } | null,
      authUser: { id: superadminPrincipal(), email: SUPERADMIN_LOGIN_ID },
    },
  }
}

export async function handleSuperadminAccess(req: NextRequest) {
  if (!superadminAccessKey()) {
    return jsonError("SUPERADMIN_ACCESS_KEY is not configured.", 500)
  }

  if (req.method === "GET") {
    const authenticated = await hasSuperadminAccessCookie()
    return NextResponse.json({ authenticated, ttlSeconds: SUPERADMIN_ACCESS_TTL_SECONDS })
  }

  if (req.method === "DELETE") {
    await clearSuperadminAccessCookie()
    return NextResponse.json({ authenticated: false })
  }

  const body = await req.json().catch(() => ({}))
  const officialMail = normalizedText(body.officialMail)
  const password = normalizedText(body.password)
  const accessKey = normalizedText(body.accessKey)
  if (!safeEqual(officialMail, SUPERADMIN_LOGIN_ID) || !safeEqual(password, SUPERADMIN_LOGIN_PASSWORD)) {
    return jsonError("Invalid superadmin login credentials.", 401)
  }
  if (!accessKey || !safeEqual(accessKey, superadminAccessKey())) {
    return jsonError("Invalid superadmin access key.", 401)
  }

  await setSuperadminAccessCookie()
  return NextResponse.json({ authenticated: true, ttlSeconds: SUPERADMIN_ACCESS_TTL_SECONDS })
}

async function writePlatformAudit(input: {
  actorUserId?: string | null
  organizationId?: string | null
  action: string
  targetType: string
  targetId?: string | null
  reason: string
  before?: AnyRecord | null
  after?: AnyRecord | null
}) {
  await db().from("audit_logs").insert({
    organization_id: input.organizationId ?? null,
    location_id: null,
    actor_membership_id: null,
    actor_user_id: input.actorUserId ?? null,
    action: input.action,
    target_type: input.targetType,
    target_id: isUuid(input.targetId) ? input.targetId : null,
    before_payload: input.before ?? null,
    after_payload: input.after ?? null,
    reason: input.reason,
  })
}

async function getOrgOwners(organizationIds: string[]) {
  if (organizationIds.length === 0) return new Map<string, AnyRecord>()
  const { data: owners, error } = await db()
    .from("memberships")
    .select("*")
    .in("organization_id", organizationIds)
    .eq("is_owner", true)
    .order("created_at", { ascending: true })
  if (error) throw new Error(error.message)

  const userIds = Array.from(new Set((owners ?? []).map((row: AnyRecord) => row.user_id).filter(Boolean)))
  const { data: users, error: usersError } = userIds.length
    ? await db().from("app_users").select("*").in("id", userIds)
    : { data: [], error: null }
  if (usersError) throw new Error(usersError.message)

  const usersById = new Map((users ?? []).map((user: AnyRecord) => [user.id, user]))
  const byOrg = new Map<string, AnyRecord>()
  for (const owner of owners ?? []) {
    if (!byOrg.has(owner.organization_id)) byOrg.set(owner.organization_id, { membership: owner, user: usersById.get(owner.user_id) ?? null })
  }
  return byOrg
}

async function trySendSubscriptionCancellationEmail(input: {
  organization: AnyRecord
  subscription: AnyRecord
  recipientUser?: AnyRecord | null
}) {
  try {
    await sendSubscriptionCancelledEmail(input)
  } catch (error) {
    await db().from("payment_events").insert({
      organization_id: input.organization.id,
      transaction_id: input.subscription.latest_transaction_id ?? null,
      event_type: "email.subscription_cancelled_failed",
      payload: { error: error instanceof Error ? error.message : "Subscription cancellation email failed." },
    })
  }
}

async function countByOrg(table: string, organizationIds: string[]) {
  const result = new Map<string, number>()
  organizationIds.forEach((id) => result.set(id, 0))
  if (organizationIds.length === 0) return result

  const { data, error } = await db().from(table).select("organization_id").in("organization_id", organizationIds)
  if (error) throw new Error(error.message)
  for (const row of data ?? []) result.set(row.organization_id, (result.get(row.organization_id) ?? 0) + 1)
  return result
}

async function subscriptionsByOrg(organizationIds: string[]): Promise<Map<string, AnyRecord>> {
  if (organizationIds.length === 0) return new Map<string, AnyRecord>()
  const { data, error } = await db().from("organization_subscriptions").select("*, billing_plans(*)").in("organization_id", organizationIds)
  if (error) throw new Error(error.message)
  return new Map<string, AnyRecord>((data ?? []).map((row: AnyRecord) => [row.organization_id, row]))
}

function serializeOrganization(row: AnyRecord, input: { owner?: AnyRecord | null; subscription?: AnyRecord | null; memberCount?: number; locationCount?: number }) {
  const access = subscriptionAccess(input.subscription ?? null)
  const ownerUser = input.owner?.user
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
    owner: ownerUser ? { id: ownerUser.id, name: ownerUser.full_name, email: ownerUser.email, phone: ownerUser.phone } : null,
    memberCount: input.memberCount ?? 0,
    locationCount: input.locationCount ?? 0,
    subscription: input.subscription ? {
      id: input.subscription.id,
      status: input.subscription.status,
      effectiveStatus: access.effectiveStatus,
      isActive: access.isActive,
      inGrace: access.inGrace,
      currentPeriodStart: input.subscription.current_period_start,
      currentPeriodEnd: input.subscription.current_period_end,
      graceEndsAt: access.graceEndsAt,
      plan: input.subscription.billing_plans ? {
        id: input.subscription.billing_plans.id,
        name: input.subscription.billing_plans.name,
        code: input.subscription.billing_plans.code,
        amount: Number(input.subscription.billing_plans.amount ?? 0),
        currency: input.subscription.billing_plans.currency,
      } : null,
    } : { status: "inactive", effectiveStatus: "inactive", isActive: false, inGrace: false, currentPeriodEnd: null, graceEndsAt: null, plan: null },
  }
}

export async function handleSuperadminOverview() {
  const auth = await superadminContext()
  if (!auth.ok) return jsonError(auth.error, auth.status)

  try {
    const admin = db()
    const [
      orgs,
      users,
      activeSubscriptions,
      failedPayments,
      supportNotes,
    ] = await Promise.all([
      admin.from("organizations").select("id, platform_status, created_at"),
      admin.from("app_users").select("id, system_role, created_at"),
      admin.from("organization_subscriptions").select("*"),
      admin.from("payment_transactions").select("id").in("status", ["failed", "mismatched"]),
      admin.from("organization_support_notes").select("id"),
    ])
    for (const result of [orgs, users, activeSubscriptions, failedPayments, supportNotes]) {
      if (result.error) throw new Error(result.error.message)
    }

    const subscriptionRows = activeSubscriptions.data ?? []
    const effectiveCounts = subscriptionRows.reduce((acc: Record<string, number>, row: AnyRecord) => {
      const status = subscriptionAccess(row).effectiveStatus
      acc[status] = (acc[status] ?? 0) + 1
      return acc
    }, {})

    return NextResponse.json({
      metrics: {
        organizations: orgs.data?.length ?? 0,
        suspendedOrganizations: (orgs.data ?? []).filter((row: AnyRecord) => row.platform_status === "suspended").length,
        users: users.data?.length ?? 0,
        superadmins: (users.data ?? []).filter((row: AnyRecord) => row.system_role === "superadmin").length,
        subscriptionsActive: effectiveCounts.active ?? 0,
        subscriptionsGrace: effectiveCounts.grace ?? 0,
        subscriptionsExpired: effectiveCounts.expired ?? 0,
        failedPayments: failedPayments.data?.length ?? 0,
        supportNotes: supportNotes.data?.length ?? 0,
      },
    })
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Failed to load superadmin overview.", 500)
  }
}

export async function handleSuperadminOrganizations(req: NextRequest) {
  const auth = await superadminContext()
  if (!auth.ok) return jsonError(auth.error, auth.status)

  try {
    const url = new URL(req.url)
    const search = normalizedText(url.searchParams.get("search"))
    const platformStatus = normalizedText(url.searchParams.get("platformStatus"))
    const billingStatus = normalizedText(url.searchParams.get("billingStatus"))
    const page = positivePage(url.searchParams.get("page"), 1)
    const pageSize = Math.min(positivePage(url.searchParams.get("pageSize"), 20), 100)
    const from = (page - 1) * pageSize
    const to = from + pageSize - 1

    let query = db().from("organizations").select("*", { count: "exact" }).order("created_at", { ascending: false })
    if (search) query = query.or(`name.ilike.%${search}%,billing_email.ilike.%${search}%`)
    if (platformStatus && platformStatus !== "all") query = query.eq("platform_status", platformStatus)

    const { data: rawRows, error, count } = await query.range(from, to)
    if (error) throw new Error(error.message)
    const rows = rawRows ?? []
    const orgIds = rows.map((row: AnyRecord) => row.id)
    const [owners, memberCounts, locationCounts, subscriptionMap] = await Promise.all([
      getOrgOwners(orgIds),
      countByOrg("memberships", orgIds),
      countByOrg("locations", orgIds),
      subscriptionsByOrg(orgIds),
    ])

    let organizations = rows.map((row: AnyRecord) => serializeOrganization(row, {
      owner: owners.get(row.id),
      memberCount: memberCounts.get(row.id),
      locationCount: locationCounts.get(row.id),
      subscription: subscriptionMap.get(row.id),
    }))

    if (billingStatus && billingStatus !== "all") {
      organizations = organizations.filter((org: AnyRecord) => org.subscription.effectiveStatus === billingStatus)
    }

    return NextResponse.json({
      organizations,
      pagination: { page, pageSize, totalItems: count ?? organizations.length, totalPages: Math.max(1, Math.ceil((count ?? 0) / pageSize)) },
    })
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Failed to load organizations.", 500)
  }
}

export async function handleSuperadminOrganizationDetail(_req: NextRequest, organizationId: string) {
  const auth = await superadminContext()
  if (!auth.ok) return jsonError(auth.error, auth.status)
  if (!isUuid(organizationId)) return jsonError("Invalid organization id.", 400)

  try {
    const { data: organization, error } = await db().from("organizations").select("*").eq("id", organizationId).maybeSingle()
    if (error) throw new Error(error.message)
    if (!organization) return jsonError("Organization not found.", 404)

    const [owners, memberCounts, locationCounts, subscriptionMap, notes, auditRows] = await Promise.all([
      getOrgOwners([organizationId]),
      countByOrg("memberships", [organizationId]),
      countByOrg("locations", [organizationId]),
      subscriptionsByOrg([organizationId]),
      db().from("organization_support_notes").select("*").eq("organization_id", organizationId).order("created_at", { ascending: false }).limit(20),
      db().from("audit_logs").select("*").eq("organization_id", organizationId).order("created_at", { ascending: false }).limit(50),
    ])
    if (notes.error) throw new Error(notes.error.message)
    if (auditRows.error) throw new Error(auditRows.error.message)

    return NextResponse.json({
      organization: serializeOrganization(organization, {
        owner: owners.get(organizationId),
        memberCount: memberCounts.get(organizationId),
        locationCount: locationCounts.get(organizationId),
        subscription: subscriptionMap.get(organizationId),
      }),
      notes: notes.data ?? [],
      audit: auditRows.data ?? [],
    })
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Failed to load organization.", 500)
  }
}

export async function handleSuperadminOrganizationAction(req: NextRequest, organizationId: string) {
  const auth = await superadminContext()
  if (!auth.ok) return jsonError(auth.error, auth.status)
  if (!isUuid(organizationId)) return jsonError("Invalid organization id.", 400)

  try {
    const body = await req.json().catch(() => ({}))
    const action = normalizedText(body.action)
    const reason = normalizedText(body.reason)
    if (!reason) return jsonError("A reason is required for superadmin actions.", 400)

    const { data: before, error: beforeError } = await db().from("organizations").select("*").eq("id", organizationId).maybeSingle()
    if (beforeError) throw new Error(beforeError.message)
    if (!before) return jsonError("Organization not found.", 404)

    let patch: AnyRecord
    if (action === "suspend") {
      patch = {
        platform_status: "suspended",
        suspended_at: new Date().toISOString(),
        suspended_by_user_id: auth.context.appUser?.id ?? null,
        suspension_reason: reason,
        updated_at: new Date().toISOString(),
      }
    } else if (action === "reactivate") {
      patch = {
        platform_status: "active",
        suspended_at: null,
        suspended_by_user_id: null,
        suspension_reason: null,
        updated_at: new Date().toISOString(),
      }
    } else if (action === "update_internal_note") {
      patch = {
        internal_note: normalizedText(body.note) || null,
        internal_tags: Array.isArray(body.tags) ? body.tags.map((tag: unknown) => normalizedText(tag)).filter(Boolean) : [],
        updated_at: new Date().toISOString(),
      }
    } else {
      return jsonError("Unsupported organization action.", 400)
    }

    const { data: after, error } = await db().from("organizations").update(patch).eq("id", organizationId).select("*").single()
    if (error) throw new Error(error.message)
    await writePlatformAudit({
      actorUserId: auth.context.appUser?.id,
      organizationId,
      action: `superadmin.organization.${action}`,
      targetType: "organization",
      targetId: organizationId,
      reason,
      before,
      after,
    })

    return NextResponse.json({ organization: after })
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Failed to update organization.", 500)
  }
}

export async function handleSuperadminSupportNotes(req: NextRequest, organizationId: string) {
  const auth = await superadminContext()
  if (!auth.ok) return jsonError(auth.error, auth.status)
  if (!isUuid(organizationId)) return jsonError("Invalid organization id.", 400)

  try {
    if (req.method === "POST") {
      const body = await req.json().catch(() => ({}))
      const note = normalizedText(body.note)
      if (!note) return jsonError("Support note is required.", 400)
      const tags = Array.isArray(body.tags) ? body.tags.map((tag: unknown) => normalizedText(tag)).filter(Boolean) : []
      const { data, error } = await db().from("organization_support_notes").insert({
        organization_id: organizationId,
        note,
        tags,
        created_by_user_id: auth.context.appUser?.id ?? null,
      }).select("*").single()
      if (error) throw new Error(error.message)
      await writePlatformAudit({
        actorUserId: auth.context.appUser?.id,
        organizationId,
        action: "superadmin.support_note.created",
        targetType: "organization_support_note",
        targetId: data.id,
        reason: "Support note added.",
        after: data,
      })
      return NextResponse.json({ note: data }, { status: 201 })
    }

    const { data, error } = await db().from("organization_support_notes").select("*").eq("organization_id", organizationId).order("created_at", { ascending: false }).limit(50)
    if (error) throw new Error(error.message)
    return NextResponse.json({ notes: data ?? [] })
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Failed to process support notes.", 500)
  }
}

export async function handleSuperadminBilling(req: NextRequest) {
  const auth = await superadminContext()
  if (!auth.ok) return jsonError(auth.error, auth.status)

  try {
    const url = new URL(req.url)
    const search = normalizedText(url.searchParams.get("search"))
    const status = normalizedText(url.searchParams.get("status"))
    const page = positivePage(url.searchParams.get("page"), 1)
    const pageSize = Math.min(positivePage(url.searchParams.get("pageSize"), 20), 100)
    const from = (page - 1) * pageSize
    const to = from + pageSize - 1

    let query = db().from("organizations").select("*", { count: "exact" }).order("created_at", { ascending: false })
    if (search) query = query.or(`name.ilike.%${search}%,billing_email.ilike.%${search}%`)
    const { data: orgs, error, count } = await query.range(from, to)
    if (error) throw new Error(error.message)

    const orgIds = (orgs ?? []).map((row: AnyRecord) => row.id)
    const subscriptionMap = await subscriptionsByOrg(orgIds)
    let rows = (orgs ?? []).map((org: AnyRecord) => {
      const subscription = subscriptionMap.get(org.id) ?? null
      const access = subscriptionAccess(subscription)
      return {
        organizationId: org.id,
        organizationName: org.name,
        billingEmail: org.billing_email,
        platformStatus: org.platform_status ?? "active",
        subscriptionId: subscription?.id ?? null,
        status: subscription?.status ?? "inactive",
        effectiveStatus: access.effectiveStatus,
        isActive: access.isActive,
        currentPeriodEnd: subscription?.current_period_end ?? null,
        graceEndsAt: access.graceEndsAt,
        planName: subscription?.billing_plans?.name ?? "No plan",
        amount: Number(subscription?.billing_plans?.amount ?? 0),
        currency: subscription?.billing_plans?.currency ?? "BDT",
      }
    })
    if (status && status !== "all") rows = rows.filter((row: AnyRecord) => row.effectiveStatus === status)

    return NextResponse.json({ rows, pagination: { page, pageSize, totalItems: count ?? rows.length, totalPages: Math.max(1, Math.ceil((count ?? 0) / pageSize)) } })
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Failed to load billing operations.", 500)
  }
}

export async function handleSuperadminBillingAction(req: NextRequest) {
  const auth = await superadminContext()
  if (!auth.ok) return jsonError(auth.error, auth.status)

  try {
    const body = await req.json().catch(() => ({}))
    const organizationId = normalizedText(body.organizationId)
    const action = normalizedText(body.action)
    const reason = normalizedText(body.reason)
    if (!isUuid(organizationId)) return jsonError("Valid organization id is required.", 400)
    if (!reason) return jsonError("A reason is required for superadmin billing actions.", 400)

    const { data: organization, error: orgError } = await db().from("organizations").select("*").eq("id", organizationId).maybeSingle()
    if (orgError) throw new Error(orgError.message)
    if (!organization) return jsonError("Organization not found.", 404)

    const { data: plan, error: planError } = await db().from("billing_plans").select("*").eq("code", "workspace_monthly").maybeSingle()
    if (planError) throw new Error(planError.message)
    if (!plan) return jsonError("Default billing plan is not configured.", 500)

    const { data: before } = await db().from("organization_subscriptions").select("*").eq("organization_id", organizationId).maybeSingle()
    const now = new Date()
    let payload: AnyRecord

    if (action === "comp_month") {
      const periodEnd = new Date(now)
      periodEnd.setMonth(periodEnd.getMonth() + 1)
      payload = {
        organization_id: organizationId,
        plan_id: plan.id,
        status: "active",
        current_period_start: now.toISOString(),
        current_period_end: periodEnd.toISOString(),
        latest_transaction_id: null,
        updated_at: now.toISOString(),
      }
    } else if (action === "cancel") {
      payload = {
        organization_id: organizationId,
        plan_id: before?.plan_id ?? plan.id,
        status: "cancelled",
        current_period_start: before?.current_period_start ?? null,
        current_period_end: now.toISOString(),
        latest_transaction_id: before?.latest_transaction_id ?? null,
        updated_at: now.toISOString(),
      }
    } else if (action === "test_reset") {
      payload = {
        organization_id: organizationId,
        plan_id: before?.plan_id ?? plan.id,
        status: "inactive",
        current_period_start: null,
        current_period_end: null,
        latest_transaction_id: null,
        updated_at: now.toISOString(),
      }
    } else {
      return jsonError("Unsupported billing action.", 400)
    }

    const { data: after, error } = await db().from("organization_subscriptions").upsert(payload, { onConflict: "organization_id" }).select("*").single()
    if (error) throw new Error(error.message)
    await writePlatformAudit({
      actorUserId: auth.context.appUser?.id,
      organizationId,
      action: `superadmin.subscription.${action}`,
      targetType: "organization_subscription",
      targetId: after.id,
      reason,
      before,
      after,
    })
    if (action === "cancel" && before?.status !== "cancelled") {
      const owner = (await getOrgOwners([organizationId])).get(organizationId)
      await trySendSubscriptionCancellationEmail({
        organization,
        subscription: after,
        recipientUser: owner?.user ?? null,
      })
    }

    return NextResponse.json({ subscription: after })
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Failed to update subscription.", 500)
  }
}

export async function handleSuperadminAudit(req: NextRequest) {
  const auth = await superadminContext()
  if (!auth.ok) return jsonError(auth.error, auth.status)

  try {
    const url = new URL(req.url)
    const organizationId = normalizedText(url.searchParams.get("organizationId"))
    const action = normalizedText(url.searchParams.get("action"))
    const page = positivePage(url.searchParams.get("page"), 1)
    const pageSize = Math.min(positivePage(url.searchParams.get("pageSize"), 50), 100)
    const from = (page - 1) * pageSize
    const to = from + pageSize - 1

    let query = db().from("audit_logs").select("*", { count: "exact" }).order("created_at", { ascending: false })
    if (isUuid(organizationId)) query = query.eq("organization_id", organizationId)
    if (action) query = query.ilike("action", `%${action}%`)
    const { data, error, count } = await query.range(from, to)
    if (error) throw new Error(error.message)
    const orgIds = Array.from(new Set((data ?? []).map((row: AnyRecord) => row.organization_id).filter(Boolean)))
    const { data: orgs, error: orgError } = orgIds.length ? await db().from("organizations").select("id, name").in("id", orgIds) : { data: [], error: null }
    if (orgError) throw new Error(orgError.message)
    const orgMap = new Map((orgs ?? []).map((org: AnyRecord) => [org.id, org.name]))

    return NextResponse.json({
      logs: (data ?? []).map((row: AnyRecord) => ({
        id: row.id,
        organizationId: row.organization_id,
        organizationName: orgMap.get(row.organization_id) ?? "Platform",
        action: row.action,
        targetType: row.target_type,
        targetId: row.target_id,
        reason: row.reason,
        createdAt: row.created_at,
      })),
      pagination: { page, pageSize, totalItems: count ?? 0, totalPages: Math.max(1, Math.ceil((count ?? 0) / pageSize)) },
    })
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Failed to load platform audit.", 500)
  }
}

export async function handleSuperadminHealth() {
  const auth = await superadminContext()
  if (!auth.ok) return jsonError(auth.error, auth.status)

  try {
    const [orgs, memberships, subscriptions, failedPayments] = await Promise.all([
      db().from("organizations").select("id, name, platform_status, created_at"),
      db().from("memberships").select("id, organization_id, is_owner, status"),
      db().from("organization_subscriptions").select("*"),
      db().from("payment_transactions").select("*").in("status", ["failed", "mismatched"]).order("created_at", { ascending: false }).limit(20),
    ])
    for (const result of [orgs, memberships, subscriptions, failedPayments]) {
      if (result.error) throw new Error(result.error.message)
    }

    const ownersByOrg = new Set((memberships.data ?? []).filter((row: AnyRecord) => row.is_owner && row.status === "active").map((row: AnyRecord) => row.organization_id))
    const subscriptionsByOrgId = new Map((subscriptions.data ?? []).map((row: AnyRecord) => [row.organization_id, row]))
    const checks = (orgs.data ?? []).flatMap((org: AnyRecord) => {
      const issues = []
      if (!ownersByOrg.has(org.id)) issues.push({ severity: "high", organizationId: org.id, organizationName: org.name, code: "missing_owner", message: "Organization has no active owner." })
      if (!subscriptionsByOrgId.has(org.id)) issues.push({ severity: "medium", organizationId: org.id, organizationName: org.name, code: "missing_subscription", message: "Organization has no subscription row." })
      const access = subscriptionAccess(subscriptionsByOrgId.get(org.id) ?? null)
      if (access.effectiveStatus === "expired") issues.push({ severity: "medium", organizationId: org.id, organizationName: org.name, code: "expired_subscription", message: "Subscription is expired outside grace period." })
      return issues
    })

    return NextResponse.json({ checks, failedPayments: failedPayments.data ?? [] })
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Failed to load system health.", 500)
  }
}

function purgePlatformStatusError(platformStatus: string | null | undefined): string | null {
  if (platformStatus === "purging") return "Organization is already being purged."
  if (platformStatus === "deleted") return "Organization is already deleted."
  return null
}

export async function handleSuperadminPurgeConfirm(req: NextRequest, organizationId: string) {
  const auth = await superadminContext()
  if (!auth.ok) return jsonError(auth.error, auth.status)
  if (!isUuid(organizationId)) return jsonError("Invalid organization id.", 400)

  try {
    const { data: org, error } = await db()
      .from("organizations")
      .select("id, name, platform_status")
      .eq("id", organizationId)
      .maybeSingle()
    if (error) throw new Error(error.message)
    if (!org) return jsonError("Organization not found.", 404)
    const purgeStatusError = purgePlatformStatusError(org.platform_status)
    if (purgeStatusError) return jsonError(purgeStatusError, 409)

    const body = await req.json().catch(() => ({}))
    const confirmationSlug = normalizedText(body.confirmationSlug)
    const reason = normalizedText(body.reason)
    if (!reason) return jsonError("A reason is required for purge confirmation.", 400)
    if (confirmationSlug !== org.name) {
      return jsonError("Confirmation slug does not match organization name.", 400)
    }

    const { token: confirmationToken, expiresAt } = createPurgeToken(organizationId, superadminAccessKey())

    return NextResponse.json({
      confirmationToken,
      expiresAt,
      organizationName: org.name,
    })
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Failed to generate purge confirmation.", 500)
  }
}

export async function handleSuperadminPurgeExecute(req: NextRequest, organizationId: string) {
  const auth = await superadminContext()
  if (!auth.ok) return jsonError(auth.error, auth.status)
  if (!isUuid(organizationId)) return jsonError("Invalid organization id.", 400)

  let tokenHash: string | null = null

  try {
    const body = await req.json().catch(() => ({}))
    const rawToken = normalizedText(body.confirmationToken)
    const reason = normalizedText(body.reason)
    if (!rawToken) return jsonError("Confirmation token is required.", 400)
    if (!reason) return jsonError("A reason is required for purge execution.", 400)

    const { data: org, error: orgError } = await db()
      .from("organizations")
      .select("id, platform_status")
      .eq("id", organizationId)
      .maybeSingle()
    if (orgError) throw new Error(orgError.message)
    if (!org) return jsonError("Organization not found.", 404)
    const purgeStatusError = purgePlatformStatusError(org.platform_status)
    if (purgeStatusError) return jsonError(purgeStatusError, 409)

    const tokenCheck = validatePurgeToken(rawToken, organizationId, superadminAccessKey())
    if (!tokenCheck.valid) {
      return jsonError(tokenCheck.error!, 400)
    }

    tokenHash = hashPurgeToken(rawToken, superadminAccessKey())

    const { error: insertError } = await db()
      .from("used_purge_tokens")
      .insert({ token_hash: tokenHash, organization_id: organizationId })
    if (insertError) {
      if (insertError.code === "23505") {
        return jsonError("Confirmation token has already been used.", 400)
      }
      return jsonError(insertError.message, 500)
    }

    const platformStatusBefore = org.platform_status ?? "active"

    await writePlatformAudit({
      actorUserId: auth.context.appUser?.id,
      organizationId,
      action: "superadmin.organization.purge.initiated",
      targetType: "organization",
      targetId: organizationId,
      reason,
      before: { platform_status: platformStatusBefore },
      after: { platform_status: "purging" },
    })

    const { data: result, error: rpcError } = await db()
      .rpc("purge_organization", { p_org_id: organizationId })

    if (rpcError) {
      await db().from("used_purge_tokens").delete().eq("token_hash", tokenHash)
      await writePlatformAudit({
        actorUserId: auth.context.appUser?.id,
        organizationId,
        action: "superadmin.organization.purge.failed",
        targetType: "organization",
        targetId: organizationId,
        reason: rpcError.message,
        before: { platform_status: platformStatusBefore },
        after: { error: rpcError.message },
      })
      return jsonError(`Purge failed: ${rpcError.message}`, 500)
    }

    if (!result?.success) {
      await db().from("used_purge_tokens").delete().eq("token_hash", tokenHash)
      await writePlatformAudit({
        actorUserId: auth.context.appUser?.id,
        organizationId,
        action: "superadmin.organization.purge.failed",
        targetType: "organization",
        targetId: organizationId,
        reason: result?.error ?? "Unknown error",
        before: { platform_status: platformStatusBefore },
        after: { error: result?.error ?? "Unknown error" },
      })
      return jsonError(result?.error ?? "Purge failed.", 500)
    }

    await writePlatformAudit({
      actorUserId: auth.context.appUser?.id,
      organizationId: null,
      action: "superadmin.organization.purge.completed",
      targetType: "organization",
      targetId: organizationId,
      reason,
      after: result,
    })

    await cleanupAuthUsers(organizationId)

    return NextResponse.json({
      success: true,
      organizationName: result.organizationName,
      purgedAt: result.purgedAt,
    })
  } catch (error) {
    if (tokenHash) {
      await db().from("used_purge_tokens").delete().eq("token_hash", tokenHash).catch(() => null)
    }
    return jsonError(error instanceof Error ? error.message : "Failed to purge organization.", 500)
  }
}

async function cleanupAuthUsers(organizationId: string) {
  const admin = createSupabaseAdminClient() as any

  while (true) {
    const { data: tasks, error } = await admin
      .from("deletion_cleanup_tasks")
      .select("*")
      .eq("organization_id", organizationId)
      .eq("resource_type", "auth_user")
      .eq("status", "pending")
      .limit(10)

    if (error) throw new Error(error.message)
    if (!tasks?.length) break

    for (const task of tasks) {
      try {
        await admin.from("deletion_cleanup_tasks")
          .update({ status: "processing" })
          .eq("id", task.id)

        if (!task.resource_id) {
          await admin.from("deletion_cleanup_tasks")
            .update({
              status: "failed",
              last_error: "Missing auth user id.",
              retry_count: (task.retry_count ?? 0) + 1,
            })
            .eq("id", task.id)
          continue
        }

        const { error: deleteError } = await admin.auth.admin.deleteUser(task.resource_id)
        if (deleteError) {
          const message = deleteError.message.toLowerCase()
          const alreadyDeleted = message.includes("not found") || message.includes("user not found")
          if (!alreadyDeleted) throw new Error(deleteError.message)
        }

        await admin.from("deletion_cleanup_tasks")
          .update({
            status: "completed",
            completed_at: new Date().toISOString(),
          })
          .eq("id", task.id)
      } catch (err) {
        await admin.from("deletion_cleanup_tasks")
          .update({
            status: "failed",
            last_error: err instanceof Error ? err.message : "Unknown error",
            retry_count: (task.retry_count ?? 0) + 1,
          })
          .eq("id", task.id)
      }
    }
  }
}
