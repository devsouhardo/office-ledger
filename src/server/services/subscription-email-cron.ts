import { type NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { sendSubscriptionLifecycleEmail } from "@/server/services/email/workflows";
import { safeEqual } from "@/server/services/purge-token";
import {
  graceEndsAt,
  lifecycleIdempotencyKey,
  type SubscriptionLifecycleEventType,
  subscriptionLifecycleEvents,
} from "@/server/services/subscription-lifecycle";

type AnyRecord = Record<string, any>;

function db() {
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

async function logEmailCronIssue(input: {
  organizationId?: string | null;
  subscriptionId?: string | null;
  eventType: string;
  error: unknown;
}) {
  await db()
    .from("payment_events")
    .insert({
      organization_id: input.organizationId ?? null,
      transaction_id: null,
      event_type: `email.${input.eventType}_failed`,
      payload: {
        subscriptionId: input.subscriptionId ?? null,
        error: input.error instanceof Error ? input.error.message : "Subscription email failed.",
      },
    });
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
  });
}

async function suspendExpiredOrganization(organization: AnyRecord, subscription: AnyRecord) {
  if (
    organization.platform_status === "suspended" ||
    organization.platform_status === "purging" ||
    organization.platform_status === "deleted"
  ) {
    return false;
  }
  const now = new Date().toISOString();
  const { error } = await db()
    .from("organizations")
    .update({
      platform_status: "suspended",
      suspended_at: now,
      suspended_by_user_id: null,
      suspension_reason: "Subscription grace period expired.",
      updated_at: now,
    })
    .eq("id", organization.id);

  if (error) throw new Error(error.message);

  await db()
    .from("payment_events")
    .insert({
      organization_id: organization.id,
      transaction_id: subscription.latest_transaction_id ?? null,
      event_type: "subscription.grace_expired_suspended",
      payload: {
        subscriptionId: subscription.id,
        currentPeriodEnd: subscription.current_period_end,
      },
    });
  return true;
}

export async function handleSubscriptionEmailCron(req: NextRequest) {
  const authorized = cronAuthorized(req);
  if (!authorized.ok) return jsonError(authorized.error, authorized.status);

  const now = new Date();
  const summary = {
    scanned: 0,
    sent: 0,
    skipped: 0,
    failed: 0,
    suspended: 0,
  };

  try {
    const { data: subscriptions, error } = await db()
      .from("organization_subscriptions")
      .select("*")
      .eq("status", "active")
      .not("current_period_end", "is", null);

    if (error) throw new Error(error.message);

    const subs: AnyRecord[] = subscriptions ?? [];

    // Batch the plan/organization/owner lookups instead of 3 queries per row.
    const planIds = [...new Set(subs.map((s) => s.plan_id).filter(Boolean))];
    const plansById = new Map<string, AnyRecord>();
    if (planIds.length) {
      const { data, error: planError } = await db()
        .from("billing_plans")
        .select("*")
        .in("id", planIds);
      if (planError) throw new Error(planError.message);
      for (const plan of data ?? []) plansById.set(plan.id, plan);
    }

    const orgIds = [...new Set(subs.map((s) => s.organization_id).filter(Boolean))];
    const orgsById = new Map<string, AnyRecord>();
    if (orgIds.length) {
      const { data, error: orgError } = await db()
        .from("organizations")
        .select("*")
        .in("id", orgIds);
      if (orgError) throw new Error(orgError.message);
      for (const org of data ?? []) orgsById.set(org.id, org);
    }

    // Owners live on the organization rows, so batch them only after orgs load.
    const ownerIds = [
      ...new Set([...orgsById.values()].map((o) => o.created_by_user_id).filter(Boolean)),
    ];
    const ownersById = new Map<string, AnyRecord>();
    if (ownerIds.length) {
      const { data, error: ownerError } = await db()
        .from("app_users")
        .select("*")
        .in("id", ownerIds);
      if (ownerError) throw new Error(ownerError.message);
      for (const owner of data ?? []) ownersById.set(owner.id, owner);
    }

    for (const subscription of subs) {
      summary.scanned += 1;
      const plan = subscription.plan_id ? (plansById.get(subscription.plan_id) ?? null) : null;
      const events = subscriptionLifecycleEvents(
        {
          id: String(subscription.id),
          status: String(subscription.status),
          current_period_end: subscription.current_period_end ?? null,
          grace_period_seconds: plan?.grace_period_seconds ?? null,
          reminder_before_seconds: plan?.reminder_before_seconds ?? null,
        },
        now,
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
          await logEmailCronIssue({
            organizationId: organization.id,
            subscriptionId: subscription.id,
            eventType,
            error: emailError,
          });
        }

        if (eventType === "subscription_shutdown") {
          try {
            const suspended = await suspendExpiredOrganization(organization, subscription);
            if (suspended) summary.suspended += 1;
          } catch (suspensionError) {
            summary.failed += 1;
            await logEmailCronIssue({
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
