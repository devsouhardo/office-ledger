import { after, type NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { AppContext } from "@/server/services/auth-context";
import { requireActiveMembership, requireOwner } from "@/server/services/auth-context";
import {
  sendPaymentReceiptEmail,
  sendSubscriptionReactivatedEmail,
} from "@/server/services/email/workflows";
import { verifyIpnSignature } from "@/server/services/sslcommerz-signature";
import {
  DEFAULT_SUBSCRIPTION_GRACE_PERIOD_SECONDS as DEFAULT_GRACE_PERIOD_SECONDS,
  DEFAULT_SUBSCRIPTION_REMINDER_BEFORE_SECONDS as DEFAULT_REMINDER_BEFORE_SECONDS,
  GRACE_EXPIRED_SUSPENSION_REASON,
} from "@/server/services/subscription-lifecycle";

type AnyRecord = Record<string, any>;

export type BillingAdminClient = { from: (table: string) => any };

// Falls back to the real monthly plan, never the 5-minute test plan, so a fresh prod deploy
// with DEFAULT_BILLING_PLAN_CODE unset can't subscribe a customer to a test plan.
const DEFAULT_PLAN_CODE = process.env.DEFAULT_BILLING_PLAN_CODE?.trim() || "workspace_monthly";
const VALID_GATEWAY_STATUSES = new Set(["VALID", "VALIDATED"]);
const CALLBACK_MUTABLE_TRANSACTION_STATUSES = [
  "initiated",
  "pending",
  "failed",
  "cancelled",
  "mismatched",
  "risk_hold",
];

function db() {
  return createSupabaseAdminClient() as any;
}

function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

function getSiteUrl(req?: Request) {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "");
  if (configured) return configured;
  if (req) {
    const url = new URL(req.url);
    return `${url.protocol}//${url.host}`;
  }
  return "http://localhost:3000";
}

function getCheckoutLogoUrl(req?: Request) {
  return `${getSiteUrl(req)}/ledgercross-logo.svg`;
}

function easyCheckoutScriptUrl() {
  const configured = process.env.NEXT_PUBLIC_SSLCOMMERZ_EASY_CHECKOUT_SCRIPT?.trim();
  if (configured) return configured;
  return process.env.SSLCOMMERZ_ENV === "live"
    ? "https://securepay.sslcommerz.com/embed.min.js"
    : "https://sandbox.sslcommerz.com/embed.min.js";
}

function getSslcommerzEnv() {
  const storeId = process.env.SSLCOMMERZ_STORE_ID;
  const storePassword = process.env.SSLCOMMERZ_STORE_PASSWORD;
  const env = process.env.SSLCOMMERZ_ENV === "live" ? "live" : "sandbox";
  const baseUrl =
    (env === "live"
      ? process.env.SSLCOMMERZ_LIVE_BASE_URL
      : process.env.SSLCOMMERZ_SANDBOX_BASE_URL) ??
    (env === "live" ? "https://securepay.sslcommerz.com" : "https://sandbox.sslcommerz.com");

  if (!storeId || !storePassword) {
    throw new Error("Missing SSLCommerz store credentials.");
  }

  return { storeId, storePassword, baseUrl: baseUrl.replace(/\/$/, "") };
}

function normalizedText(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function decimalAmount(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) / 100 : 0;
}

function amountsMatch(left: unknown, right: unknown) {
  return Math.round(decimalAmount(left) * 100) === Math.round(decimalAmount(right) * 100);
}

function planIntervalUnit(plan?: AnyRecord | null) {
  return plan?.interval_unit ?? plan?.interval ?? "month";
}

function planIntervalCount(plan?: AnyRecord | null) {
  const parsed = Number(plan?.interval_count ?? 1);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 1;
}

function planGraceSeconds(plan?: AnyRecord | null) {
  const parsed = Number(plan?.grace_period_seconds ?? DEFAULT_GRACE_PERIOD_SECONDS);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : DEFAULT_GRACE_PERIOD_SECONDS;
}

function planReminderBeforeSeconds(plan?: AnyRecord | null) {
  const parsed = Number(plan?.reminder_before_seconds ?? DEFAULT_REMINDER_BEFORE_SECONDS);
  return Number.isFinite(parsed) && parsed >= 0
    ? Math.floor(parsed)
    : DEFAULT_REMINDER_BEFORE_SECONDS;
}

export function periodEndFor(plan: AnyRecord, start: Date) {
  const next = new Date(start);
  const count = planIntervalCount(plan);
  const unit = planIntervalUnit(plan);
  if (unit === "minute") next.setTime(next.getTime() + count * 60 * 1000);
  else if (unit === "day") next.setUTCDate(next.getUTCDate() + count);
  else if (unit === "year") next.setUTCFullYear(next.getUTCFullYear() + count);
  else next.setUTCMonth(next.getUTCMonth() + count);
  return next;
}

/**
 * Compare-and-set a callback-owned transaction update without allowing a stale
 * success/IPN request to overwrite a transaction another callback finalized.
 */
export async function updateUnfinalizedPaymentTransaction(
  transactionId: string,
  patch: AnyRecord,
  admin: BillingAdminClient = db(),
) {
  const { data, error } = await admin
    .from("payment_transactions")
    .update(patch)
    .eq("id", transactionId)
    .in("status", CALLBACK_MUTABLE_TRANSACTION_STATUSES)
    .select("*")
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as AnyRecord | null;
}

async function transactionAfterLostCallbackRace(transactionId: string) {
  const { data, error } = await db()
    .from("payment_transactions")
    .select("*")
    .eq("id", transactionId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as AnyRecord | null;
}

function subscriptionAccess(row: AnyRecord | null, now = new Date(), plan?: AnyRecord | null) {
  const status = row?.status ?? "inactive";
  const periodEnd = row?.current_period_end ? new Date(row.current_period_end) : null;
  const periodEndTime = periodEnd?.getTime() ?? NaN;
  const hasValidPeriodEnd = Number.isFinite(periodEndTime);
  const gracePeriodSeconds = planGraceSeconds(plan);
  const graceEndsAt = hasValidPeriodEnd
    ? new Date(periodEndTime + gracePeriodSeconds * 1000)
    : null;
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
    canCheckout: !paidActive,
    inGrace,
    gracePeriodDays: Math.ceil(gracePeriodSeconds / 86400),
    gracePeriodSeconds,
    graceEndsAt: graceEndsAt?.toISOString() ?? null,
    currentPeriodEnd: row?.current_period_end ?? null,
  };
}

function serializePlan(row: AnyRecord | null) {
  if (!row) return null;
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description ?? "",
    amount: Number(row.amount),
    currency: row.currency,
    interval: row.interval,
    intervalCount: planIntervalCount(row),
    intervalUnit: planIntervalUnit(row),
    gracePeriodSeconds: planGraceSeconds(row),
    reminderBeforeSeconds: planReminderBeforeSeconds(row),
  };
}

function serializeSubscription(row: AnyRecord | null, plan?: AnyRecord | null) {
  const access = subscriptionAccess(row, new Date(), plan);
  if (!row) {
    return {
      status: "inactive",
      effectiveStatus: access.effectiveStatus,
      isActive: access.isActive,
      canCheckout: access.canCheckout,
      inGrace: access.inGrace,
      gracePeriodDays: access.gracePeriodDays,
      gracePeriodSeconds: access.gracePeriodSeconds,
      graceEndsAt: access.graceEndsAt,
      currentPeriodStart: null,
      currentPeriodEnd: null,
      latestTransactionId: null,
      plan: plan ? serializePlan(plan) : null,
    };
  }

  return {
    id: row.id,
    status: row.status,
    effectiveStatus: access.effectiveStatus,
    isActive: access.isActive,
    canCheckout: access.canCheckout,
    inGrace: access.inGrace,
    gracePeriodDays: access.gracePeriodDays,
    gracePeriodSeconds: access.gracePeriodSeconds,
    graceEndsAt: access.graceEndsAt,
    currentPeriodStart: row.current_period_start,
    currentPeriodEnd: row.current_period_end,
    latestTransactionId: row.latest_transaction_id,
    plan: plan ? serializePlan(plan) : null,
  };
}

function serializeTransaction(row: AnyRecord | null) {
  if (!row) return null;
  return {
    id: row.id,
    tranId: row.tran_id,
    amount: Number(row.amount),
    currency: row.currency,
    status: row.status,
    createdAt: row.created_at,
    validatedAt: row.validated_at,
    failureReason: row.failure_reason ?? null,
  };
}

async function readGatewayPayload(req: NextRequest): Promise<AnyRecord> {
  const contentType = req.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    return await req.json().catch(() => ({}));
  }
  if (contentType.includes("form")) {
    const form = await req.formData().catch(() => null);
    if (!form) return {};
    return Object.fromEntries(
      Array.from(form.entries()).map(([key, value]) => [
        key,
        typeof value === "string" ? value : value.name,
      ]),
    );
  }

  const url = new URL(req.url);
  const fromQuery = Object.fromEntries(url.searchParams.entries());
  if (Object.keys(fromQuery).length > 0) return fromQuery;
  return {};
}

async function getActivePlans() {
  const { data, error } = await db()
    .from("billing_plans")
    .select("*")
    .eq("is_active", true)
    .order("amount", { ascending: true });

  if (error) throw new Error(error.message);
  return data ?? [];
}

async function getPlanByCode(planCode: unknown) {
  const code = normalizedText(planCode) || DEFAULT_PLAN_CODE;
  const { data, error } = await db()
    .from("billing_plans")
    .select("*")
    .eq("code", code)
    .eq("is_active", true)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) throw new Error("Selected billing plan is not available.");
  return data;
}

async function planForSubscription(
  subscription?: AnyRecord | null,
  admin: BillingAdminClient = db(),
) {
  if (!subscription?.plan_id) return null;
  const { data, error } = await admin
    .from("billing_plans")
    .select("*")
    .eq("id", subscription.plan_id)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data;
}

async function latestTransaction(organizationId: string) {
  const { data, error } = await db()
    .from("payment_transactions")
    .select("*")
    .eq("organization_id", organizationId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data;
}

/**
 * Server-side paywall used by the shared feature-route guard (requireActiveContext). Returns
 * true while the org is paid or within its grace window; a suspended platform_status always
 * blocks. Reuses the exact logic the billing page trusts so the gate can't disagree with what
 * the owner sees on /billing.
 */
export async function isOrganizationBillingActive(
  organizationId: string,
  organization?: AnyRecord | null,
): Promise<boolean> {
  if ((organization as AnyRecord | null)?.platform_status === "suspended") return false;
  const subscription = await getOrganizationSubscription(organizationId);
  const plan = await planForSubscription(subscription);
  return subscriptionAccess(subscription, new Date(), plan).isActive;
}

async function getOrganizationSubscription(
  organizationId: string,
  admin: BillingAdminClient = db(),
) {
  const { data, error } = await admin
    .from("organization_subscriptions")
    .select("*")
    .eq("organization_id", organizationId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data;
}

async function getTransactionPlan(transaction: AnyRecord) {
  if (!transaction.plan_id) return null;
  const { data, error } = await db()
    .from("billing_plans")
    .select("*")
    .eq("id", transaction.plan_id)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data;
}

async function getTransactionRecipientUser(transaction: AnyRecord) {
  if (!transaction.initiated_by_membership_id) return null;
  const { data: membership, error: membershipError } = await db()
    .from("memberships")
    .select("user_id")
    .eq("id", transaction.initiated_by_membership_id)
    .maybeSingle();

  if (membershipError) throw new Error(membershipError.message);
  if (!membership?.user_id) return null;

  const { data: user, error: userError } = await db()
    .from("app_users")
    .select("*")
    .eq("id", membership.user_id)
    .maybeSingle();

  if (userError) throw new Error(userError.message);
  return user;
}

async function sendReceiptForTransaction(transaction: AnyRecord, planOverride?: AnyRecord | null) {
  const [{ data: organization, error: orgError }, plan, subscription, recipientUser] =
    await Promise.all([
      db().from("organizations").select("*").eq("id", transaction.organization_id).maybeSingle(),
      planOverride ? Promise.resolve(planOverride) : getTransactionPlan(transaction),
      getOrganizationSubscription(transaction.organization_id),
      getTransactionRecipientUser(transaction),
    ]);

  if (orgError) throw new Error(orgError.message);
  if (!organization) throw new Error("Payment receipt organization was not found.");
  if (!plan) throw new Error("Payment receipt plan was not found.");

  return sendPaymentReceiptEmail({ organization, plan, transaction, subscription, recipientUser });
}

async function trySendReceiptForTransaction(
  transaction: AnyRecord,
  planOverride?: AnyRecord | null,
) {
  try {
    await sendReceiptForTransaction(transaction, planOverride);
  } catch (error) {
    await logPaymentEvent({
      organizationId: transaction.organization_id,
      transactionId: transaction.id,
      eventType: "email.payment_receipt_failed",
      payload: { error: error instanceof Error ? error.message : "Payment receipt email failed." },
    });
  }
}

async function trySendReactivationForTransaction(transaction: AnyRecord, subscription: AnyRecord) {
  try {
    const [{ data: organization, error: orgError }, recipientUser] = await Promise.all([
      db().from("organizations").select("*").eq("id", transaction.organization_id).maybeSingle(),
      getTransactionRecipientUser(transaction),
    ]);

    if (orgError) throw new Error(orgError.message);
    if (!organization) throw new Error("Subscription reactivation organization was not found.");

    await sendSubscriptionReactivatedEmail({
      organization,
      subscription,
      transaction,
      recipientUser,
    });
  } catch (error) {
    await logPaymentEvent({
      organizationId: transaction.organization_id,
      transactionId: transaction.id,
      eventType: "email.subscription_reactivated_failed",
      payload: {
        error: error instanceof Error ? error.message : "Subscription reactivation email failed.",
      },
    });
  }
}

async function logPaymentEvent(input: {
  organizationId?: string | null;
  transactionId?: string | null;
  eventType: string;
  payload?: AnyRecord | null;
}) {
  await db()
    .from("payment_events")
    .insert({
      organization_id: input.organizationId ?? null,
      transaction_id: input.transactionId ?? null,
      event_type: input.eventType,
      payload: input.payload ?? null,
    });
}

async function validateWithSslcommerz(valId: string) {
  const { storeId, storePassword, baseUrl } = getSslcommerzEnv();
  const params = new URLSearchParams({
    val_id: valId,
    store_id: storeId,
    store_passwd: storePassword,
    v: "1",
    format: "json",
  });
  const response = await fetch(
    `${baseUrl}/validator/api/validationserverAPI.php?${params.toString()}`,
    { cache: "no-store" },
  );
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error("SSLCommerz validation failed.");
  return data as AnyRecord;
}

/**
 * Activates (or renews) an organization's subscription after a validated payment.
 * Exported (and admin-injectable) so tests can exercise it directly without going
 * through the full SSLCommerz network + signature-verification flow in
 * `finalizeValidatedPayment`.
 */
export async function activateSubscription(
  transaction: AnyRecord,
  plan: AnyRecord,
  admin: BillingAdminClient = db(),
) {
  const now = new Date();
  let currentSubscription = await getOrganizationSubscription(transaction.organization_id, admin);
  let wasCancelled = currentSubscription?.status === "cancelled";

  // Issue #137: two payment callbacks landing at once both read the same subscription row
  // and both blind-upserted the identical computed period, doubling the charge while granting
  // only one period. Guard the write with the row's own current_period_end so a concurrent
  // winner is detected (zero rows matched) instead of silently overwritten, and retry from a
  // fresh read rather than either losing the race silently or looping forever.
  const MAX_ACTIVATION_ATTEMPTS = 3;
  let subscription: AnyRecord | null = null;
  for (let attempt = 1; attempt <= MAX_ACTIVATION_ATTEMPTS; attempt++) {
    // Idempotent per transaction: one payment buys one period. The #136 reconcile path can
    // run concurrently with the callback that is still activating this same tran_id, so
    // without this guard the two would each extend the period — one payment, two months.
    if (currentSubscription?.latest_transaction_id === transaction.id) {
      subscription = currentSubscription;
      break;
    }

    const currentPlan = await planForSubscription(currentSubscription, admin);
    const currentAccess = subscriptionAccess(currentSubscription, now, currentPlan);
    const currentPeriodEndTime = currentSubscription?.current_period_end
      ? new Date(currentSubscription.current_period_end).getTime()
      : NaN;
    const startsAt =
      currentAccess.isActive &&
      Number.isFinite(currentPeriodEndTime) &&
      currentPeriodEndTime > now.getTime()
        ? new Date(currentPeriodEndTime)
        : now;
    const periodEnd = periodEndFor(plan, startsAt);

    const payload = {
      organization_id: transaction.organization_id,
      plan_id: plan.id,
      status: "active",
      current_period_start: startsAt.toISOString(),
      current_period_end: periodEnd.toISOString(),
      latest_transaction_id: transaction.id,
      updated_at: now.toISOString(),
    };

    if (!currentSubscription) {
      const { data, error } = await admin
        .from("organization_subscriptions")
        .upsert(payload, { onConflict: "organization_id" })
        .select("*")
        .single();
      if (error) {
        if (error.code !== "23505") throw new Error(error.message);
        // Another activation created the row between our read and this upsert; fall
        // into the retry loop instead of clobbering it with a blind write.
        currentSubscription = await getOrganizationSubscription(transaction.organization_id, admin);
        wasCancelled = currentSubscription?.status === "cancelled";
        continue;
      }
      subscription = data;
      break;
    }

    let update = admin
      .from("organization_subscriptions")
      .update(payload)
      .eq("organization_id", transaction.organization_id);
    update = currentSubscription.current_period_end
      ? update.eq("current_period_end", currentSubscription.current_period_end)
      : update.is("current_period_end", null);
    const { data, error } = await update.select("*").maybeSingle();
    if (error) throw new Error(error.message);
    if (data) {
      subscription = data;
      break;
    }

    // Zero rows matched: another activation won the race and moved the row since we
    // read it. Re-read fresh and recompute the period from that row, not the stale one.
    currentSubscription = await getOrganizationSubscription(transaction.organization_id, admin);
    wasCancelled = currentSubscription?.status === "cancelled";
  }

  if (!subscription) {
    throw new Error("activateSubscription: exhausted retries racing a concurrent activation.");
  }

  // Fix 5.2 (issue #138): a billing suspension must not survive a successful payment.
  // isOrganizationBillingActive short-circuits on platform_status === "suspended" before ever
  // checking the subscription, so without this the customer stays permanently locked out
  // despite a valid payment. Scoped to suspensions the billing cron itself wrote:
  // .eq("platform_status", "suspended") keeps purging/deleted orgs untouched, and matching
  // the cron's reason keeps a superadmin suspension (abuse, fraud) from being cleared by
  // the suspended customer simply paying.
  const { error: reactivateError } = await admin
    .from("organizations")
    .update({
      platform_status: "active",
      suspended_at: null,
      suspended_by_user_id: null,
      suspension_reason: null,
      updated_at: now.toISOString(),
    })
    .eq("id", transaction.organization_id)
    .eq("platform_status", "suspended")
    .eq("suspension_reason", GRACE_EXPIRED_SUSPENSION_REASON);

  if (reactivateError) throw new Error(reactivateError.message);

  return {
    subscription,
    wasCancelled,
  };
}

async function reconcileActivationForValidatedTransaction(transaction: AnyRecord) {
  // Issue #136: a prior callback already flipped this transaction to valid/validated, but
  // activateSubscription can have thrown right after that CAS committed (DB timeout, 503,
  // upsert error) — money captured, no subscription row, requireActiveContext 402s the org
  // forever because the retry used to dead-end here. Reconcile instead of treating "already
  // valid" as proof activation happened.
  const subscription = await getOrganizationSubscription(transaction.organization_id);
  if (subscription?.latest_transaction_id === transaction.id) {
    return { ok: true as const, transaction };
  }

  const { data: plan, error: planError } = await db()
    .from("billing_plans")
    .select("*")
    .eq("id", transaction.plan_id)
    .maybeSingle();
  if (planError) throw new Error(planError.message);
  if (!plan) return { ok: false as const, error: "Payment plan was not found.", status: 404 };

  await activateSubscription(transaction, plan);
  await logPaymentEvent({
    organizationId: transaction.organization_id,
    transactionId: transaction.id,
    eventType: "subscription.activation_reconciled",
    payload: { planId: plan.id },
  });
  return { ok: true as const, transaction };
}

async function finalizeValidatedPayment(payload: AnyRecord, source: "success" | "ipn" | "review") {
  const tranId = normalizedText(payload.tran_id);
  const valId = normalizedText(payload.val_id);
  if (!tranId || !valId)
    return {
      ok: false as const,
      error: "Missing SSLCommerz transaction or validation id.",
      status: 400,
    };

  const { data: transaction, error: transactionError } = await db()
    .from("payment_transactions")
    .select("*")
    .eq("tran_id", tranId)
    .maybeSingle();

  if (transactionError) throw new Error(transactionError.message);
  if (!transaction)
    return { ok: false as const, error: "Payment transaction was not found.", status: 404 };

  await logPaymentEvent({
    organizationId: transaction.organization_id,
    transactionId: transaction.id,
    eventType: `sslcommerz.${source}`,
    payload,
  });

  // Reject forged callbacks: the signed hash must match when present. The Order
  // Validation API below is the authoritative check, but this blocks spoofed IPNs
  // outright (SSLCommerz best practice).
  const { storePassword } = getSslcommerzEnv();
  if (!normalizedText(payload.verify_sign) || !verifyIpnSignature(payload, storePassword)) {
    await logPaymentEvent({
      organizationId: transaction.organization_id,
      transactionId: transaction.id,
      eventType: "sslcommerz.signature_mismatch",
      payload: { verify_key: payload.verify_key ?? null },
    });
    return { ok: false as const, error: "Payment signature verification failed.", status: 400 };
  }

  if (transaction.status === "valid" || transaction.status === "validated") {
    // Already finalized by a prior callback (SSLCommerz delivers success + IPN for
    // the same tran_id). Issue #136: that doesn't prove activation succeeded, so
    // reconcile rather than dead-ending — the receipt still sends exactly once.
    return await reconcileActivationForValidatedTransaction(transaction);
  }

  const validation = await validateWithSslcommerz(valId);
  const gatewayStatus = normalizedText(validation.status || payload.status).toUpperCase();
  const validationTranId = normalizedText(validation.tran_id || payload.tran_id);
  const validationCurrency = normalizedText(validation.currency || payload.currency).toUpperCase();
  const isValid = VALID_GATEWAY_STATUSES.has(gatewayStatus);
  const matches =
    validationTranId === transaction.tran_id &&
    amountsMatch(validation.amount || validation.store_amount, transaction.amount) &&
    validationCurrency === transaction.currency;

  if (!isValid || !matches) {
    const reason = !isValid
      ? `Invalid gateway status: ${gatewayStatus || "unknown"}`
      : "Gateway validation did not match local transaction.";
    const updated = await updateUnfinalizedPaymentTransaction(transaction.id, {
      status: "mismatched",
      val_id: valId,
      callback_payload: payload,
      validated_payload: validation,
      failure_reason: reason,
      updated_at: new Date().toISOString(),
    });
    if (!updated) {
      const latest = await transactionAfterLostCallbackRace(transaction.id);
      if (latest && (latest.status === "valid" || latest.status === "validated")) {
        return await reconcileActivationForValidatedTransaction(latest);
      }
      return { ok: false as const, error: reason, status: 400 };
    }
    await logPaymentEvent({
      organizationId: transaction.organization_id,
      transactionId: transaction.id,
      eventType: "sslcommerz.validation_rejected",
      payload: validation,
    });
    return { ok: false as const, error: reason, status: 400 };
  }

  // SSLCommerz fraud scoring: a valid-but-risky (risk_level = 1) payment must be
  // held for manual review instead of auto-activating (SSLCommerz best practice).
  if (normalizedText(validation.risk_level) === "1") {
    const held = await updateUnfinalizedPaymentTransaction(transaction.id, {
      status: "risk_hold",
      val_id: valId,
      callback_payload: payload,
      validated_payload: validation,
      failure_reason: `Held for manual review (risk: ${normalizedText(validation.risk_title) || "flagged"}).`,
      updated_at: new Date().toISOString(),
    });
    if (!held) {
      const latest = await transactionAfterLostCallbackRace(transaction.id);
      if (latest && (latest.status === "valid" || latest.status === "validated")) {
        return await reconcileActivationForValidatedTransaction(latest);
      }
      return {
        ok: false as const,
        error:
          "Payment received and is being verified. Access will be enabled after a quick review.",
        status: source === "success" ? 202 : 409,
      };
    }
    await logPaymentEvent({
      organizationId: transaction.organization_id,
      transactionId: transaction.id,
      eventType: "sslcommerz.risk_hold",
      payload: validation,
    });
    return {
      ok: false as const,
      error: "Payment received and is being verified. Access will be enabled after a quick review.",
      status: source === "success" ? 202 : 409,
    };
  }

  const { data: plan, error: planError } = await db()
    .from("billing_plans")
    .select("*")
    .eq("id", transaction.plan_id)
    .maybeSingle();

  if (planError) throw new Error(planError.message);
  if (!plan) return { ok: false as const, error: "Payment plan was not found.", status: 404 };

  const now = new Date().toISOString();
  const nextStatus = gatewayStatus === "VALIDATED" ? "validated" : "valid";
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
    // Atomic compare-and-set: only the first callback to reach here flips the
    // status out of a non-finalized state. A concurrent success + IPN pair for the
    // same tran_id can both validate, but only one wins this update — the loser
    // matches zero rows and must NOT activate again (prevents double billing). Issue
    // #136: the loser still needs to reconcile, since the winner's own activation
    // may itself have thrown.
    .in("status", CALLBACK_MUTABLE_TRANSACTION_STATUSES)
    .select("*")
    .maybeSingle();

  if (updateError) throw new Error(updateError.message);
  if (!updated) return await reconcileActivationForValidatedTransaction(transaction);
  const activation = await activateSubscription(updated, plan);
  await logPaymentEvent({
    organizationId: transaction.organization_id,
    transactionId: transaction.id,
    eventType: "subscription.activated",
    payload: { planId: plan.id },
  });
  if (activation.wasCancelled) {
    after(() =>
      trySendReactivationForTransaction(updated, activation.subscription).catch(() => {}),
    );
  }
  after(() => trySendReceiptForTransaction(updated, plan).catch(() => {}));

  return { ok: true as const, transaction: updated };
}

export async function revalidateRiskHeldPayment(
  organizationId: string,
  transactionId: string,
) {
  const { data: transaction, error } = await db()
    .from("payment_transactions")
    .select("*")
    .eq("id", transactionId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!transaction)
    return { ok: false as const, error: "Payment transaction was not found.", status: 404 };
  if (transaction.status !== "risk_hold")
    return { ok: false as const, error: "Payment is not awaiting risk review.", status: 409 };

  const callbackPayload = transaction.callback_payload as AnyRecord | null;
  const valId = normalizedText(transaction.val_id || callbackPayload?.val_id);
  if (!callbackPayload || !valId)
    return { ok: false as const, error: "Held payment has no validation payload.", status: 409 };

  return finalizeValidatedPayment({ ...callbackPayload, val_id: valId }, "review");
}

function redirectToBilling(req: NextRequest, params: Record<string, string>) {
  const url = new URL("/billing", getSiteUrl(req));
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return NextResponse.redirect(url, { status: 303 });
}

function customerProfile(context: AppContext) {
  const appUser = context.appUser;
  const organization = context.organization;
  const location = context.location;
  const name = appUser?.full_name || organization?.name || "Office Ledger Customer";
  const email =
    organization?.billing_email ||
    appUser?.email ||
    context.authUser.email ||
    "billing@example.com";
  const phone = appUser?.phone || "01700000000";
  const address = location?.address || "Dhaka";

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
  };
}

export async function handleBillingSubscription() {
  const auth = await requireOwner();
  if (!auth.ok) return jsonError(auth.error, auth.status);

  const organizationId = auth.context.organization?.id ?? auth.context.membership?.organization_id;
  if (!organizationId) return jsonError("Active organization is required.", 400);

  try {
    const plans = await getActivePlans();
    const fallbackPlan =
      plans.find((item: AnyRecord) => item.code === DEFAULT_PLAN_CODE) ?? plans[0] ?? null;
    if (!fallbackPlan) throw new Error("No active billing plan is configured.");
    const subscription = await getOrganizationSubscription(organizationId);
    const subscriptionPlan = await planForSubscription(subscription);
    const plan = subscriptionPlan ?? fallbackPlan;
    const latest = await latestTransaction(organizationId);
    return NextResponse.json({
      plans: plans.map(serializePlan),
      plan: serializePlan(plan),
      subscription: serializeSubscription(subscription, plan),
      latestTransaction: serializeTransaction(latest),
      easyCheckoutScript: easyCheckoutScriptUrl(),
    });
  } catch (error) {
    console.error("[billing] failed to load billing status", error);
    return jsonError("Failed to load billing status.", 500);
  }
}

export async function handleBillingAccess() {
  const auth = await requireActiveMembership();
  if (!auth.ok) return jsonError(auth.error, auth.status);

  if (auth.context.permissions.isSuperadmin) {
    return NextResponse.json({ status: "active", isActive: true, canManageBilling: true });
  }

  const organizationId = auth.context.organization?.id ?? auth.context.membership?.organization_id;
  if (!organizationId) return jsonError("Active organization is required.", 400);

  try {
    if ((auth.context.organization as AnyRecord | null)?.platform_status === "suspended") {
      return NextResponse.json({
        status: "suspended",
        effectiveStatus: "suspended",
        isActive: false,
        inGrace: false,
        gracePeriodDays: Math.ceil(DEFAULT_GRACE_PERIOD_SECONDS / 86400),
        gracePeriodSeconds: DEFAULT_GRACE_PERIOD_SECONDS,
        graceEndsAt: null,
        canManageBilling: Boolean(auth.context.permissions.isOwner),
        currentPeriodEnd: null,
        platformStatus: "suspended",
      });
    }

    const subscription = await getOrganizationSubscription(organizationId);
    const plan = await planForSubscription(subscription);
    const access = subscriptionAccess(subscription, new Date(), plan);
    const status = subscription?.status ?? "inactive";
    return NextResponse.json({
      status,
      effectiveStatus: access.effectiveStatus,
      isActive: access.isActive,
      inGrace: access.inGrace,
      gracePeriodDays: access.gracePeriodDays,
      gracePeriodSeconds: access.gracePeriodSeconds,
      graceEndsAt: access.graceEndsAt,
      canManageBilling: Boolean(auth.context.permissions.isOwner),
      currentPeriodEnd: subscription?.current_period_end ?? null,
      platformStatus: (auth.context.organization as AnyRecord | null)?.platform_status ?? "active",
    });
  } catch (error) {
    console.error("[billing] failed to load billing access", error);
    return jsonError("Failed to load billing access.", 500);
  }
}

export async function handleBillingCheckout(req: NextRequest) {
  const auth = await requireOwner();
  if (!auth.ok) return jsonError(auth.error, auth.status);

  const organizationId = auth.context.organization?.id ?? auth.context.membership?.organization_id;
  if (!organizationId || !auth.context.membership?.id)
    return jsonError("Active owner membership is required.", 400);

  try {
    const body = await req.json().catch(() => ({}));
    const plan = await getPlanByCode(body?.planCode);
    const subscription = await getOrganizationSubscription(organizationId);
    const currentPlan = await planForSubscription(subscription);
    const access = subscriptionAccess(subscription, new Date(), currentPlan);
    if (!access.canCheckout) {
      return jsonError("This workspace subscription is already active.", 409);
    }

    const { storeId, storePassword, baseUrl } = getSslcommerzEnv();
    const tranId = `OL-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const siteUrl = getSiteUrl(req);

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
      .single();

    if (insertError) throw new Error(insertError.message);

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
    };

    const response = await fetch(`${baseUrl}/gwprocess/v4/api.php`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(requestPayload),
      cache: "no-store",
    });
    const gateway = (await response.json().catch(() => null)) as AnyRecord | null;
    if (!response.ok || !gateway || gateway.status !== "SUCCESS" || !gateway.GatewayPageURL) {
      const reason = normalizedText(gateway?.failedreason) || "SSLCommerz session creation failed.";
      await db()
        .from("payment_transactions")
        .update({
          status: "failed",
          sslcommerz_payload: gateway,
          failure_reason: reason,
          updated_at: new Date().toISOString(),
        })
        .eq("id", transaction.id);
      await logPaymentEvent({
        organizationId,
        transactionId: transaction.id,
        eventType: "sslcommerz.session_failed",
        payload: gateway ?? { status: response.status },
      });
      return jsonError(reason, 502);
    }

    await db()
      .from("payment_transactions")
      .update({
        status: "pending",
        session_key: gateway.sessionkey ?? null,
        gateway_page_url: gateway.GatewayPageURL,
        sslcommerz_payload: gateway,
        updated_at: new Date().toISOString(),
      })
      .eq("id", transaction.id);
    await logPaymentEvent({
      organizationId,
      transactionId: transaction.id,
      eventType: "sslcommerz.session_created",
      payload: { sessionkey: gateway.sessionkey },
    });

    return NextResponse.json({
      status: "success",
      data: gateway.GatewayPageURL,
      logo: getCheckoutLogoUrl(req),
    });
  } catch (error) {
    console.error("[billing] failed to start checkout", error);
    return jsonError("Failed to start checkout.", 500);
  }
}

export async function handleBillingSuccess(req: NextRequest) {
  try {
    const payload = await readGatewayPayload(req);
    const result = await finalizeValidatedPayment(payload, "success");
    if (!result.ok) {
      if (result.status === 202) {
        return redirectToBilling(req, {
          payment: "review",
          reason: "Your payment is under review and will be confirmed shortly.",
        });
      }
      return redirectToBilling(req, { payment: "failed", reason: result.error });
    }
    return redirectToBilling(req, { payment: "success" });
  } catch (error) {
    // Log the raw error server-side; never reflect internal messages into the user-facing URL.
    console.error("[billing] payment success callback failed", error);
    return redirectToBilling(req, { payment: "failed", reason: "Payment validation failed." });
  }
}

export async function handleBillingIpn(req: NextRequest) {
  try {
    const payload = await readGatewayPayload(req);
    const result = await finalizeValidatedPayment(payload, "ipn");
    if (!result.ok) return jsonError(result.error, result.status);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[billing] IPN validation failed", error);
    return jsonError("Payment validation failed.", 500);
  }
}

// Only these fields are persisted from a fail/cancel callback — never the raw body,
// which is otherwise attacker-controlled once the signature is verified.
const FAILURE_CALLBACK_FIELDS = [
  "tran_id",
  "val_id",
  "amount",
  "currency",
  "status",
  "error",
  "failedreason",
  "bank_tran_id",
  "card_type",
  "card_no",
  "card_issuer",
  "card_brand",
  "risk_level",
  "risk_title",
  "verify_key",
] as const;

function pickFailureCallbackFields(payload: AnyRecord) {
  const picked: AnyRecord = {};
  for (const field of FAILURE_CALLBACK_FIELDS) {
    if (payload[field] !== undefined) picked[field] = payload[field];
  }
  return picked;
}

export async function handleBillingFailure(req: NextRequest, status: "failed" | "cancelled") {
  const payload = await readGatewayPayload(req);
  const tranId = normalizedText(payload.tran_id);

  // Fail/cancel URLs are public gateway callbacks. Require the same signed hash as
  // the other callback paths before even looking up a transaction, and never write
  // attacker-controlled data or an audit event when verification fails.
  const { storePassword } = getSslcommerzEnv();
  if (!tranId || !verifyIpnSignature(payload, storePassword)) {
    console.error("[billing] rejected unsigned fail/cancel callback", {
      callbackStatus: status,
      hasTransactionId: Boolean(tranId),
      hasSignature: Boolean(normalizedText(payload.verify_sign)),
    });
    return redirectToBilling(req, { payment: "failed", reason: "Payment verification failed." });
  }

  const { data: transaction, error: transactionError } = await db()
    .from("payment_transactions")
    .select("*")
    .eq("tran_id", tranId)
    .maybeSingle();
  if (transactionError) throw new Error(transactionError.message);
  if (!transaction) return redirectToBilling(req, { payment: status });

  // Never overwrite an already-finalized (valid/validated) payment: a duplicate/late
  // fail|cancel callback must not flip a paid, receipted transaction. The status filter
  // is an atomic guard; if it matches nothing we also skip the event log.
  const safePayload = pickFailureCallbackFields(payload);
  const { data: changed } = await db()
    .from("payment_transactions")
    .update({
      status,
      callback_payload: safePayload,
      failure_reason:
        normalizedText(payload.error) || normalizedText(payload.failedreason) || status,
      updated_at: new Date().toISOString(),
    })
    .eq("id", transaction.id)
    .in("status", ["initiated", "pending", "failed", "cancelled", "mismatched"])
    .select("id");
  if (changed && changed.length > 0) {
    await logPaymentEvent({
      organizationId: transaction.organization_id,
      transactionId: transaction.id,
      eventType: `sslcommerz.${status}`,
      payload: safePayload,
    });
  }

  return redirectToBilling(req, { payment: status });
}
