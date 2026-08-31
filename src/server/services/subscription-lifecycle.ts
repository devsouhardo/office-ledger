export const DEFAULT_SUBSCRIPTION_GRACE_PERIOD_SECONDS = 30 * 24 * 60 * 60;
export const DEFAULT_SUBSCRIPTION_REMINDER_BEFORE_SECONDS = 3 * 24 * 60 * 60;

// Written by the billing cron when it suspends a grace-expired organization, and matched
// by activateSubscription so a payment only clears *this* suspension — a superadmin
// suspension (abuse, fraud) must survive the customer paying.
export const GRACE_EXPIRED_SUSPENSION_REASON = "Subscription grace period expired.";

export type SubscriptionLifecycleEventType =
  | "subscription_ends_in_3_days"
  | "subscription_ends_today"
  | "subscription_shutdown";

export type SubscriptionLifecycleInput = {
  id: string;
  status: string;
  current_period_end?: string | null;
  grace_period_seconds?: number | null;
  reminder_before_seconds?: number | null;
};

function dateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

function addSeconds(date: Date, seconds: number) {
  const next = new Date(date);
  next.setTime(next.getTime() + seconds * 1000);
  return next;
}

function parseDate(value?: string | null) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

function positiveSeconds(value: unknown, fallback: number) {
  // Number(null) is 0, which passes the finite/>=0 check below and used to silently
  // clobber the caller's fallback — every subscription has no grace_period_seconds
  // column to read, so this made the "grace period" always resolve to zero.
  if (value === null || value === undefined) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : fallback;
}

export function graceEndsAt(
  currentPeriodEnd: string,
  graceSeconds = DEFAULT_SUBSCRIPTION_GRACE_PERIOD_SECONDS,
) {
  const periodEnd = parseDate(currentPeriodEnd);
  if (!periodEnd) return null;
  return addSeconds(periodEnd, graceSeconds).toISOString();
}

export function subscriptionLifecycleEvents(
  subscription: SubscriptionLifecycleInput,
  now = new Date(),
  graceSeconds = positiveSeconds(
    subscription.grace_period_seconds,
    DEFAULT_SUBSCRIPTION_GRACE_PERIOD_SECONDS,
  ),
  reminderBeforeSeconds = positiveSeconds(
    subscription.reminder_before_seconds,
    DEFAULT_SUBSCRIPTION_REMINDER_BEFORE_SECONDS,
  ),
): SubscriptionLifecycleEventType[] {
  if (subscription.status !== "active") return [];

  const periodEnd = parseDate(subscription.current_period_end);
  if (!periodEnd) return [];

  const nowTime = now.getTime();
  const periodEndTime = periodEnd.getTime();
  const reminderAt = addSeconds(periodEnd, -reminderBeforeSeconds).getTime();
  const graceEndTime = addSeconds(periodEnd, graceSeconds).getTime();

  if (nowTime >= graceEndTime) return ["subscription_shutdown"];
  if (nowTime >= periodEndTime) return ["subscription_ends_today"];
  if (nowTime >= reminderAt) return ["subscription_ends_in_3_days"];
  return [];
}

export function lifecycleIdempotencyKey(
  eventType: SubscriptionLifecycleEventType,
  subscription: SubscriptionLifecycleInput,
) {
  const periodEnd = parseDate(subscription.current_period_end);
  const periodKey = periodEnd ? dateKey(periodEnd) : "no-period-end";
  return `${eventType}:${subscription.id}:${periodKey}`;
}
