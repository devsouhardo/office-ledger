import { NextResponse, type NextRequest } from "next/server"
import { createSupabaseAdminClient } from "@/lib/supabase/admin"
import { requireActiveMembership, requireOwner } from "@/server/services/auth-context"
import type { AppContext } from "@/server/services/auth-context"

type AnyRecord = Record<string, any>

const DEFAULT_PLAN_CODE = "workspace_monthly"
const VALID_GATEWAY_STATUSES = new Set(["VALID", "VALIDATED"])
const GRACE_PERIOD_DAYS = 3
const GRACE_PERIOD_MS = GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000

function db() {
  return createSupabaseAdminClient() as any
}

function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status })
}

function getSiteUrl(req?: Request) {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "")
  if (configured) return configured
  if (req) {
    const url = new URL(req.url)
    return `${url.protocol}//${url.host}`
  }
  return "http://localhost:3000"
}

function getCheckoutLogoUrl(req?: Request) {
  return `${getSiteUrl(req)}/ledgercross-logo.svg`
}

function getSslcommerzEnv() {
  const storeId = process.env.SSLCOMMERZ_STORE_ID
  const storePassword = process.env.SSLCOMMERZ_STORE_PASSWORD
  const env = process.env.SSLCOMMERZ_ENV === "live" ? "live" : "sandbox"
  const baseUrl = (env === "live" ? process.env.SSLCOMMERZ_LIVE_BASE_URL : process.env.SSLCOMMERZ_SANDBOX_BASE_URL) ??
    (env === "live" ? "https://securepay.sslcommerz.com" : "https://sandbox.sslcommerz.com")

  if (!storeId || !storePassword) {
    throw new Error("Missing SSLCommerz store credentials.")
  }

  return { storeId, storePassword, baseUrl: baseUrl.replace(/\/$/, "") }
}

function normalizedText(value: unknown) {
  return typeof value === "string" ? value.trim() : ""
}

function decimalAmount(value: unknown) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? Math.round(parsed * 100) / 100 : 0
}

function amountsMatch(left: unknown, right: unknown) {
  return Math.round(decimalAmount(left) * 100) === Math.round(decimalAmount(right) * 100)
}

function periodEndFor(plan: AnyRecord, start: Date) {
  const next = new Date(start)
  if (plan.interval === "year") next.setFullYear(next.getFullYear() + 1)
  else next.setMonth(next.getMonth() + 1)
  return next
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
    canCheckout: !paidActive,
    inGrace,
    gracePeriodDays: GRACE_PERIOD_DAYS,
    graceEndsAt: graceEndsAt?.toISOString() ?? null,
    currentPeriodEnd: row?.current_period_end ?? null,
  }
}

function serializePlan(row: AnyRecord | null) {
  if (!row) return null
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description ?? "",
    amount: Number(row.amount),
    currency: row.currency,
    interval: row.interval,
  }
}

function serializeSubscription(row: AnyRecord | null, plan?: AnyRecord | null) {
  const access = subscriptionAccess(row)
  if (!row) {
    return {
      status: "inactive",
      effectiveStatus: access.effectiveStatus,
      isActive: access.isActive,
      canCheckout: access.canCheckout,
      inGrace: access.inGrace,
      gracePeriodDays: access.gracePeriodDays,
      graceEndsAt: access.graceEndsAt,
      currentPeriodStart: null,
      currentPeriodEnd: null,
      latestTransactionId: null,
      plan: plan ? serializePlan(plan) : null,
    }
  }

  return {
    id: row.id,
    status: row.status,
    effectiveStatus: access.effectiveStatus,
    isActive: access.isActive,
    canCheckout: access.canCheckout,
    inGrace: access.inGrace,
    gracePeriodDays: access.gracePeriodDays,
    graceEndsAt: access.graceEndsAt,
    currentPeriodStart: row.current_period_start,
    currentPeriodEnd: row.current_period_end,
    latestTransactionId: row.latest_transaction_id,
    plan: plan ? serializePlan(plan) : null,
  }
}

function serializeTransaction(row: AnyRecord | null) {
  if (!row) return null
  return {
    id: row.id,
    tranId: row.tran_id,
    amount: Number(row.amount),
    currency: row.currency,
    status: row.status,
    createdAt: row.created_at,
    validatedAt: row.validated_at,
    failureReason: row.failure_reason ?? null,
  }
}

async function readGatewayPayload(req: NextRequest): Promise<AnyRecord> {
  const contentType = req.headers.get("content-type") ?? ""
  if (contentType.includes("application/json")) {
    return await req.json().catch(() => ({}))
  }
  if (contentType.includes("form")) {
    const form = await req.formData().catch(() => null)
    if (!form) return {}
    return Object.fromEntries(Array.from(form.entries()).map(([key, value]) => [key, typeof value === "string" ? value : value.name]))
  }

  const url = new URL(req.url)
  const fromQuery = Object.fromEntries(url.searchParams.entries())
  if (Object.keys(fromQuery).length > 0) return fromQuery
  return {}
}

async function getDefaultPlan() {
  const { data, error } = await db()
    .from("billing_plans")
    .select("*")
    .eq("code", DEFAULT_PLAN_CODE)
    .eq("is_active", true)
    .maybeSingle()

  if (error) throw new Error(error.message)
  if (!data) throw new Error("No active billing plan is configured.")
  return data
}

async function latestTransaction(organizationId: string) {
  const { data, error } = await db()
    .from("payment_transactions")
    .select("*")
    .eq("organization_id", organizationId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error) throw new Error(error.message)
  return data
}

async function getOrganizationSubscription(organizationId: string) {
  const { data, error } = await db()
    .from("organization_subscriptions")
    .select("*")
    .eq("organization_id", organizationId)
    .maybeSingle()

  if (error) throw new Error(error.message)
  return data
}

async function logPaymentEvent(input: { organizationId?: string | null; transactionId?: string | null; eventType: string; payload?: AnyRecord | null }) {
  await db().from("payment_events").insert({
    organization_id: input.organizationId ?? null,
    transaction_id: input.transactionId ?? null,
    event_type: input.eventType,
    payload: input.payload ?? null,
  })
}

async function validateWithSslcommerz(valId: string) {
  const { storeId, storePassword, baseUrl } = getSslcommerzEnv()
  const params = new URLSearchParams({
    val_id: valId,
    store_id: storeId,
    store_passwd: storePassword,
    v: "1",
    format: "json",
  })
  const response = await fetch(`${baseUrl}/validator/api/validationserverAPI.php?${params.toString()}`, { cache: "no-store" })
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) throw new Error("SSLCommerz validation failed.")
  return data as AnyRecord
}

async function activateSubscription(transaction: AnyRecord, plan: AnyRecord) {
  const now = new Date()
  const currentSubscription = await getOrganizationSubscription(transaction.organization_id)
  const currentAccess = subscriptionAccess(currentSubscription, now)
  const currentPeriodEndTime = currentSubscription?.current_period_end ? new Date(currentSubscription.current_period_end).getTime() : NaN
  const startsAt = currentAccess.isActive && Number.isFinite(currentPeriodEndTime) && currentPeriodEndTime > now.getTime()
    ? new Date(currentPeriodEndTime)
    : now
  const periodEnd = periodEndFor(plan, startsAt)

  const payload = {
    organization_id: transaction.organization_id,
    plan_id: plan.id,
    status: "active",
    current_period_start: startsAt.toISOString(),
    current_period_end: periodEnd.toISOString(),
    latest_transaction_id: transaction.id,
    updated_at: now.toISOString(),
  }

  const { error } = await db()
    .from("organization_subscriptions")
    .upsert(payload, { onConflict: "organization_id" })

  if (error) throw new Error(error.message)
}

async function finalizeValidatedPayment(payload: AnyRecord, source: "success" | "ipn") {
  const tranId = normalizedText(payload.tran_id)
  const valId = normalizedText(payload.val_id)
  if (!tranId || !valId) return { ok: false as const, error: "Missing SSLCommerz transaction or validation id.", status: 400 }

  const { data: transaction, error: transactionError } = await db()
    .from("payment_transactions")
    .select("*")
    .eq("tran_id", tranId)
    .maybeSingle()

  if (transactionError) throw new Error(transactionError.message)
  if (!transaction) return { ok: false as const, error: "Payment transaction was not found.", status: 404 }

  await logPaymentEvent({ organizationId: transaction.organization_id, transactionId: transaction.id, eventType: `sslcommerz.${source}`, payload })

  if (transaction.status === "valid" || transaction.status === "validated") {
    return { ok: true as const, transaction }
  }

  const validation = await validateWithSslcommerz(valId)
  const gatewayStatus = normalizedText(validation.status || payload.status).toUpperCase()
  const validationTranId = normalizedText(validation.tran_id || payload.tran_id)
  const validationCurrency = normalizedText(validation.currency || payload.currency).toUpperCase()
  const isValid = VALID_GATEWAY_STATUSES.has(gatewayStatus)
  const matches = validationTranId === transaction.tran_id &&
    amountsMatch(validation.amount || validation.store_amount, transaction.amount) &&
    validationCurrency === transaction.currency

  if (!isValid || !matches) {
    const reason = !isValid ? `Invalid gateway status: ${gatewayStatus || "unknown"}` : "Gateway validation did not match local transaction."
    const { error } = await db()
      .from("payment_transactions")
      .update({
        status: "mismatched",
        val_id: valId,
        callback_payload: payload,
        validated_payload: validation,
        failure_reason: reason,
        updated_at: new Date().toISOString(),
      })
      .eq("id", transaction.id)
    if (error) throw new Error(error.message)
    await logPaymentEvent({ organizationId: transaction.organization_id, transactionId: transaction.id, eventType: "sslcommerz.validation_rejected", payload: validation })
    return { ok: false as const, error: reason, status: 400 }
  }

  const { data: plan, error: planError } = await db()
    .from("billing_plans")
    .select("*")
    .eq("id", transaction.plan_id)
    .maybeSingle()

  if (planError) throw new Error(planError.message)
  if (!plan) return { ok: false as const, error: "Payment plan was not found.", status: 404 }

  const now = new Date().toISOString()
  const nextStatus = gatewayStatus === "VALIDATED" ? "validated" : "valid"
  const { data: updated, error: updateError } = await db()
    .from("payment_transactions")
    .update({
      status: nextStatus,
      val_id: valId,
      callback_payload: payload,
      validated_payload: validation,
      failure_reason: null,
      validated_at: now,
      updated_at: now,
    })
    .eq("id", transaction.id)
    .select("*")
    .single()

  if (updateError) throw new Error(updateError.message)
  await activateSubscription(updated, plan)
  await logPaymentEvent({ organizationId: transaction.organization_id, transactionId: transaction.id, eventType: "subscription.activated", payload: { planId: plan.id } })

  return { ok: true as const, transaction: updated }
}

function redirectToBilling(req: NextRequest, params: Record<string, string>) {
  const url = new URL("/billing", getSiteUrl(req))
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value))
  return NextResponse.redirect(url, { status: 303 })
}

function customerProfile(context: AppContext) {
  const appUser = context.appUser
  const organization = context.organization
  const location = context.location
  const name = appUser?.full_name || organization?.name || "Office Ledger Customer"
  const email = organization?.billing_email || appUser?.email || context.authUser.email || "billing@example.com"
  const phone = appUser?.phone || "01700000000"
  const address = location?.address || "Dhaka"

  return {
    cus_name: name,
    cus_email: email,
    cus_add1: address,
    cus_add2: address,
    cus_city: "Dhaka",
    cus_state: "Dhaka",
    cus_postcode: "1000",
    cus_country: "Bangladesh",
    cus_phone: phone,
    cus_fax: phone,
    ship_name: name,
    ship_add1: address,
    ship_add2: address,
    ship_city: "Dhaka",
    ship_state: "Dhaka",
    ship_postcode: "1000",
    ship_country: "Bangladesh",
  }
}

export async function handleBillingSubscription() {
  const auth = await requireOwner()
  if (!auth.ok) return jsonError(auth.error, auth.status)

  const organizationId = auth.context.organization?.id ?? auth.context.membership?.organization_id
  if (!organizationId) return jsonError("Active organization is required.", 400)

  try {
    const plan = await getDefaultPlan()
    const subscription = await getOrganizationSubscription(organizationId)
    const latest = await latestTransaction(organizationId)
    return NextResponse.json({
      plan: serializePlan(plan),
      subscription: serializeSubscription(subscription, plan),
      latestTransaction: serializeTransaction(latest),
      easyCheckoutScript: process.env.NEXT_PUBLIC_SSLCOMMERZ_EASY_CHECKOUT_SCRIPT ?? "https://sandbox.sslcommerz.com/embed.min.js",
    })
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Failed to load billing status.", 500)
  }
}

export async function handleBillingAccess() {
  const auth = await requireActiveMembership()
  if (!auth.ok) return jsonError(auth.error, auth.status)

  if (auth.context.permissions.isSuperadmin) {
    return NextResponse.json({ status: "active", isActive: true, canManageBilling: true })
  }

  const organizationId = auth.context.organization?.id ?? auth.context.membership?.organization_id
  if (!organizationId) return jsonError("Active organization is required.", 400)

  try {
    if ((auth.context.organization as AnyRecord | null)?.platform_status === "suspended") {
      return NextResponse.json({
        status: "suspended",
        effectiveStatus: "suspended",
        isActive: false,
        inGrace: false,
        gracePeriodDays: GRACE_PERIOD_DAYS,
        graceEndsAt: null,
        canManageBilling: Boolean(auth.context.permissions.isOwner),
        currentPeriodEnd: null,
        platformStatus: "suspended",
      })
    }

    const subscription = await getOrganizationSubscription(organizationId)
    const access = subscriptionAccess(subscription)
    const status = subscription?.status ?? "inactive"
    return NextResponse.json({
      status,
      effectiveStatus: access.effectiveStatus,
      isActive: access.isActive,
      inGrace: access.inGrace,
      gracePeriodDays: access.gracePeriodDays,
      graceEndsAt: access.graceEndsAt,
      canManageBilling: Boolean(auth.context.permissions.isOwner),
      currentPeriodEnd: subscription?.current_period_end ?? null,
      platformStatus: (auth.context.organization as AnyRecord | null)?.platform_status ?? "active",
    })
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Failed to load billing access.", 500)
  }
}

export async function handleBillingCheckout(req: NextRequest) {
  const auth = await requireOwner()
  if (!auth.ok) return jsonError(auth.error, auth.status)

  const organizationId = auth.context.organization?.id ?? auth.context.membership?.organization_id
  if (!organizationId || !auth.context.membership?.id) return jsonError("Active owner membership is required.", 400)

  try {
    const plan = await getDefaultPlan()
    const subscription = await getOrganizationSubscription(organizationId)
    const access = subscriptionAccess(subscription)
    if (!access.canCheckout) {
      return jsonError("This workspace subscription is already active.", 409)
    }

    const { storeId, storePassword, baseUrl } = getSslcommerzEnv()
    const tranId = `OL-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`
    const siteUrl = getSiteUrl(req)

    const { data: transaction, error: insertError } = await db()
      .from("payment_transactions")
      .insert({
        organization_id: organizationId,
        plan_id: plan.id,
        initiated_by_membership_id: auth.context.membership.id,
        tran_id: tranId,
        amount: plan.amount,
        currency: plan.currency,
        status: "initiated",
      })
      .select("*")
      .single()

    if (insertError) throw new Error(insertError.message)

    const requestPayload: Record<string, string> = {
      store_id: storeId,
      store_passwd: storePassword,
      total_amount: String(plan.amount),
      currency: plan.currency,
      tran_id: tranId,
      success_url: `${siteUrl}/api/billing/sslcommerz/success`,
      fail_url: `${siteUrl}/api/billing/sslcommerz/fail`,
      cancel_url: `${siteUrl}/api/billing/sslcommerz/cancel`,
      ipn_url: `${siteUrl}/api/billing/sslcommerz/ipn`,
      product_name: plan.name,
      product_category: "Software Subscription",
      product_profile: "non-physical-goods",
      shipping_method: "NO",
      multi_card_name: "",
      value_a: organizationId,
      value_b: plan.id,
      value_c: transaction.id,
      value_d: "office-ledger",
      ...customerProfile(auth.context),
    }

    const response = await fetch(`${baseUrl}/gwprocess/v4/api.php`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(requestPayload),
      cache: "no-store",
    })
    const gateway = await response.json().catch(() => null) as AnyRecord | null
    if (!response.ok || !gateway || gateway.status !== "SUCCESS" || !gateway.GatewayPageURL) {
      const reason = normalizedText(gateway?.failedreason) || "SSLCommerz session creation failed."
      await db().from("payment_transactions").update({
        status: "failed",
        sslcommerz_payload: gateway,
        failure_reason: reason,
        updated_at: new Date().toISOString(),
      }).eq("id", transaction.id)
      await logPaymentEvent({ organizationId, transactionId: transaction.id, eventType: "sslcommerz.session_failed", payload: gateway ?? { status: response.status } })
      return jsonError(reason, 502)
    }

    await db().from("payment_transactions").update({
      status: "pending",
      session_key: gateway.sessionkey ?? null,
      gateway_page_url: gateway.GatewayPageURL,
      sslcommerz_payload: gateway,
      updated_at: new Date().toISOString(),
    }).eq("id", transaction.id)
    await logPaymentEvent({ organizationId, transactionId: transaction.id, eventType: "sslcommerz.session_created", payload: { sessionkey: gateway.sessionkey } })

    return NextResponse.json({ status: "success", data: gateway.GatewayPageURL, logo: getCheckoutLogoUrl(req) })
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Failed to start checkout.", 500)
  }
}

export async function handleBillingSuccess(req: NextRequest) {
  try {
    const payload = await readGatewayPayload(req)
    const result = await finalizeValidatedPayment(payload, "success")
    if (!result.ok) return redirectToBilling(req, { payment: "failed", reason: result.error })
    return redirectToBilling(req, { payment: "success" })
  } catch (error) {
    return redirectToBilling(req, { payment: "failed", reason: error instanceof Error ? error.message : "Payment validation failed." })
  }
}

export async function handleBillingIpn(req: NextRequest) {
  try {
    const payload = await readGatewayPayload(req)
    const result = await finalizeValidatedPayment(payload, "ipn")
    if (!result.ok) return jsonError(result.error, result.status)
    return NextResponse.json({ ok: true })
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Payment validation failed.", 500)
  }
}

export async function handleBillingFailure(req: NextRequest, status: "failed" | "cancelled") {
  const payload = await readGatewayPayload(req)
  const tranId = normalizedText(payload.tran_id)

  if (tranId) {
    const { data: transaction } = await db().from("payment_transactions").select("*").eq("tran_id", tranId).maybeSingle()
    if (transaction) {
      await db().from("payment_transactions").update({
        status,
        callback_payload: payload,
        failure_reason: normalizedText(payload.error) || normalizedText(payload.failedreason) || status,
        updated_at: new Date().toISOString(),
      }).eq("id", transaction.id)
      await logPaymentEvent({ organizationId: transaction.organization_id, transactionId: transaction.id, eventType: `sslcommerz.${status}`, payload })
    }
  }

  return redirectToBilling(req, { payment: status })
}
