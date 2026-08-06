import { type NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { sendSubscriptionLifecycleEmail } from "@/server/services/email/workflows";
import { safeEqual } from "@/server/services/purge-token";
import {
  GRACE_EXPIRED_SUSPENSION_REASON,
  graceEndsAt,
  lifecycleIdempotencyKey,
  type SubscriptionLifecycleEventType,
  subscriptionLifecycleEvents,
} from "@/server/services/subscription-lifecycle";

type AnyRecord = Record<string, any>;

export type SubscriptionCronAdminClient = { from: (table: string) => any };

const QUERY_PAGE_SIZE = 1000;

function defaultAdmin(): SubscriptionCronAdminClient {
  return createSupabaseAdminClient() as any;
}

function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

function cronAuthorized(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return { ok: false as const, status: 500, error: "CRON_SECRET is not configured." };
  const header = req.headers.get("authorization") ?? "";
  return safeEqual(header, `Bearer ${secret}`)
    ? { ok: true as const }
    : { ok: false as const, status: 401, error: "Unauthorized cron request." };
}

async function loadRowsByIds(admin: SubscriptionCronAdminClient, table: string, ids: string[]) {
  const rows: AnyRecord[] = [];
  for (let offset = 0; offset < ids.length; offset += QUERY_PAGE_SIZE) {
    const { data, error } = await admin
      .from(table)
      .select("*")
      .in("id", ids.slice(offset, offset + QUERY_PAGE_SIZE));
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
  }
  return rows;
}

// ponytail: best-effort audit log — a failure here must never abort the cron run,
// so callers already catch around it; wrapping here as defense-in-depth.
async function logEmailCronIssue(
  admin: SubscriptionCronAdminClient,
  input: {
    organizationId?: string | null;
    subscriptionId?: string | null;
    eventType: string;
    error: unknown;
  },
) {
  try {
    await admin.from("payment_events").insert({
      organization_id: input.organizationId ?? null,
      transaction_id: null,
      event_type: `email.${input.eventType}_failed`,
      payload: {
        subscriptionId: input.subscriptionId ?? null,
        error: input.error instanceof Error ? input.error.message : "Subscription email failed.",
      },
    });
  } catch {
    // swallow — audit log failure must not kill the cron loop
  }
}

async function sendLifecycleEmail(input: {
  eventType: SubscriptionLifecycleEventType;
  subscription: AnyRecord;
  plan?: AnyRecord | null;
  organization: AnyRecord;
  owner: AnyRecord | null;
}) {
  const lifecycleSubscription = {
    id: String(input.subscription.id),
    status: String(input.subscription.status),
    current_period_end: input.subscription.current_period_end ?? null,
    grace_period_seconds: input.plan?.grace_period_seconds ?? null,
    reminder_before_seconds: input.plan?.reminder_before_seconds ?? null,
  };

  return sendSubscriptionLifecycleEmail({
    eventType: input.eventType,
    idempotencyKey: lifecycleIdempotencyKey(input.eventType, lifecycleSubscription),
    organization: input.organization,
    subscription: input.subscription,
    recipientUser: input.owner,
    graceEndsAt: input.subscription.current_period_end
      ? graceEndsAt(input.subscription.current_period_end, input.plan?.grace_period_seconds)
      : null,
    gracePeriodSeconds: input.plan?.grace_period_seconds ?? null,
  });
}

async function suspendExpiredOrganization(
  admin: SubscriptionCronAdminClient,
  organization: AnyRecord,
  subscription: AnyRecord,
  plansById: Map<string, AnyRecord>,
) {
  if (
    organization.platform_status === "suspended" ||
    organization.platform_status === "purging" ||
    organization.platform_status === "deleted"
  ) {
    return false;
  }

  // Close the narrow TOCTOU between the caller's first fresh re-read and this write:
  // a payment can renew current_period_end while platform_status is still "active".
  // Re-verify immediately before mutating; if no longer past grace, skip.
  const stillShutdown = await freshShutdownSubscriptionOrNull(admin, subscription, plansById);
  if (!stillShutdown) return false;

  const now = new Date().toISOString();
  const { data: updatedRows, error } = await admin
    .from("organizations")
    .update({
      platform_status: "suspended",
      suspended_at: now,
      suspended_by_user_id: null,
      suspension_reason: GRACE_EXPIRED_SUSPENSION_REASON,
      updated_at: now,
    })
    .eq("id", organization.id)
    // Guard against concurrent activation: if a payment callback cleared
    // platform_status back to "active" between our stale snapshot read and
    // this write, the .eq ensures we don't overwrite it.  (issue #138)
    .eq("platform_status", "active")
    // PostgREST returns error:null for 0-row updates — require a matched row
    // before treating this as a successful suspension.
    .select("id");

  if (error) throw new Error(error.message);
  if (!updatedRows?.length) return false;

  // Without this, the subscription row stays "status: active" forever with a past
  // current_period_end — the active scan below re-selects it on every future run for
  // all time. "cancelled" is the only terminal value the check constraint allows
  // (supabase/migrations/202606100003_sslcommerz_billing.sql); "expired" is not valid.
  const { error: subscriptionError } = await admin
    .from("organization_subscriptions")
    .update({ status: "cancelled", updated_at: now })
    .eq("id", stillShutdown.id)
    .eq("status", "active");
  if (subscriptionError) throw new Error(subscriptionError.message);

  await admin.from("payment_events").insert({
    organization_id: organization.id,
    transaction_id: stillShutdown.latest_transaction_id ?? null,
    event_type: "subscription.grace_expired_suspended",
    payload: {
      subscriptionId: stillShutdown.id,
      currentPeriodEnd: stillShutdown.current_period_end,
    },
  });
  return true;
}

/**
 * Defense at the mutation point (issue #138 fix 5.1): the subscription in `subs` is a
 * point-in-time snapshot taken at the top of the cron run. A payment callback can renew
 * the subscription in the (seconds-to-minutes) window between that snapshot and the
 * moment this loop iteration reaches it. Re-read the row fresh and recompute lifecycle
 * events with the current wall clock immediately before suspending; if the subscription
 * no longer shows `subscription_shutdown`, it was renewed since the snapshot — skip.
 * Returns the fresh subscription row to suspend with, or null when suspension should
 * be skipped (renewed, or the row disappeared between reads — safer to not suspend).
 */
async function freshShutdownSubscriptionOrNull(
  admin: SubscriptionCronAdminClient,
  subscription: AnyRecord,
  plansById: Map<string, AnyRecord>,
): Promise<AnyRecord | null> {
  const { data: freshSub, error } = await admin
    .from("organization_subscriptions")
    .select("*")
    .eq("id", subscription.id)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!freshSub) return null;

  const freshPlan = freshSub.plan_id ? (plansById.get(freshSub.plan_id) ?? null) : null;
  const freshEvents = subscriptionLifecycleEvents(
    {
      id: String(freshSub.id),
      status: String(freshSub.status),
      current_period_end: freshSub.current_period_end ?? null,
      grace_period_seconds: freshPlan?.grace_period_seconds ?? null,
      reminder_before_seconds: freshPlan?.reminder_before_seconds ?? null,
    },
    new Date(),
  );

  return freshEvents.includes("subscription_shutdown") ? freshSub : null;
}

export async function handleSubscriptionEmailCron(
  req: NextRequest,
  admin: SubscriptionCronAdminClient = defaultAdmin(),
) {
  const authorized = cronAuthorized(req);
  if (!authorized.ok) return jsonError(authorized.error, authorized.status);

  const summary = {
    scanned: 0,
    sent: 0,
    skipped: 0,
    failed: 0,
    suspended: 0,
  };

  try {
    // PostgREST caps unbounded selects at 1000 rows by default, and there is no error
    // to notice when that cap is hit — reminders/suspensions for the rest of the tenants
    // would silently never fire. Page through in batches until a short page comes back.
    const subs: AnyRecord[] = [];
    for (let offset = 0; ; offset += QUERY_PAGE_SIZE) {
      const { data: page, error } = await admin
        .from("organization_subscriptions")
        .select("*")
        .eq("status", "active")
        .not("current_period_end", "is", null)
        .order("id", { ascending: true })
        .range(offset, offset + QUERY_PAGE_SIZE - 1);

      if (error) throw new Error(error.message);
      subs.push(...(page ?? []));
      if (!page || page.length < QUERY_PAGE_SIZE) break;
    }

    // Batch the plan/organization/owner lookups instead of 3 queries per row.
    const planIds = [...new Set(subs.map((s) => s.plan_id).filter(Boolean))];
    const plansById = new Map<string, AnyRecord>();
    if (planIds.length) {
      for (const plan of await loadRowsByIds(admin, "billing_plans", planIds)) {
        plansById.set(plan.id, plan);
      }
    }

    const orgIds = [...new Set(subs.map((s) => s.organization_id).filter(Boolean))];
    const orgsById = new Map<string, AnyRecord>();
    if (orgIds.length) {
      for (const org of await loadRowsByIds(admin, "organizations", orgIds)) {
        orgsById.set(org.id, org);
      }
    }

    // Owners live on the organization rows, so batch them only after orgs load.
    const ownerIds = [
      ...new Set([...orgsById.values()].map((o) => o.created_by_user_id).filter(Boolean)),
    ];
    const ownersById = new Map<string, AnyRecord>();
    if (ownerIds.length) {
      for (const owner of await loadRowsByIds(admin, "app_users", ownerIds)) {
        ownersById.set(owner.id, owner);
      }
    }

    for (const subscription of subs) {
      summary.scanned += 1;
      const plan = subscription.plan_id ? (plansById.get(subscription.plan_id) ?? null) : null;
      // Fix 5.4: use a fresh wall clock per iteration instead of a frozen startup `now`
      // — reduces time-drift over a long-running loop of many subscriptions.
      const events = subscriptionLifecycleEvents(
        {
          id: String(subscription.id),
          status: String(subscription.status),
          current_period_end: subscription.current_period_end ?? null,
          grace_period_seconds: plan?.grace_period_seconds ?? null,
          reminder_before_seconds: plan?.reminder_before_seconds ?? null,
        },
        new Date(),
      );
      if (events.length === 0) continue;

      const organization = orgsById.get(subscription.organization_id) ?? null;
      if (
        !organization ||
        organization.platform_status === "deleted" ||
        organization.platform_status === "purging"
      )
        continue;

      const owner = organization.created_by_user_id
        ? (ownersById.get(organization.created_by_user_id) ?? null)
        : null;

      for (const eventType of events) {
        try {
          const result = await sendLifecycleEmail({
            eventType,
            subscription,
            plan,
            organization,
            owner,
          });
          if (result.status === "sent") summary.sent += 1;
          else summary.skipped += 1;
        } catch (emailError) {
          summary.failed += 1;
          await logEmailCronIssue(admin, {
            organizationId: organization.id,
            subscriptionId: subscription.id,
            eventType,
            error: emailError,
          });
        }

        if (eventType === "subscription_shutdown") {
          try {
            // Fix 5.1: re-verify against a fresh DB read before suspending. Closes the
            // TOCTOU window where a payment callback renewed the subscription after the
            // snapshot at the top of this run but before this iteration was reached.
            const freshSub = await freshShutdownSubscriptionOrNull(admin, subscription, plansById);
            if (!freshSub) continue;

            const suspended = await suspendExpiredOrganization(
              admin,
              organization,
              freshSub,
              plansById,
            );
            if (suspended) summary.suspended += 1;
          } catch (suspensionError) {
            summary.failed += 1;
            await logEmailCronIssue(admin, {
              organizationId: organization.id,
              subscriptionId: subscription.id,
              eventType: "subscription_shutdown_suspend",
              error: suspensionError,
            });
          }
        }
      }
    }

    return NextResponse.json({ ok: true, summary });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Subscription email cron failed.",
      500,
    );
  }
}
