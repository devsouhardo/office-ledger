import { sendEmailEvent } from "@/server/services/email/delivery";
import {
  paymentReceiptTemplate,
  signupOtpTemplate,
  subscriptionCancelledTemplate,
  subscriptionEndsInThreeDaysTemplate,
  subscriptionEndsTodayTemplate,
  subscriptionReactivatedTemplate,
  subscriptionShutdownTemplate,
  welcomeTemplate,
} from "@/server/services/email/templates";
import type { SubscriptionLifecycleEventType } from "@/server/services/subscription-lifecycle";

type AnyRecord = Record<string, any>;

function siteUrl() {
  return (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
}

function billingUrl() {
  return `${siteUrl()}/billing`;
}

function displayName(row?: AnyRecord | null, fallback?: string | null) {
  return row?.full_name || row?.name || fallback || "there";
}

export async function sendSignupOtpEmail(input: {
  email: string;
  name: string;
  code: string;
  otpId: string;
  expiresInMinutes: number;
}) {
  return sendEmailEvent({
    eventType: "signup_otp",
    recipientEmail: input.email,
    recipientName: input.name,
    template: signupOtpTemplate({
      name: input.name,
      code: input.code,
      expiresInMinutes: input.expiresInMinutes,
    }),
    idempotencyKey: `signup_otp:${input.otpId}`,
  });
}

export async function sendWelcomeEmail(input: { userId: string; email: string; name: string }) {
  return sendEmailEvent({
    eventType: "welcome",
    recipientEmail: input.email,
    recipientName: input.name,
    template: welcomeTemplate({ name: input.name }),
    idempotencyKey: `welcome:${input.userId}`,
    userId: input.userId,
  });
}

export async function sendPaymentReceiptEmail(input: {
  organization: AnyRecord;
  plan: AnyRecord;
  transaction: AnyRecord;
  subscription?: AnyRecord | null;
  recipientUser?: AnyRecord | null;
}) {
  const recipientEmail = input.organization.billing_email || input.recipientUser?.email;
  if (!recipientEmail) throw new Error("No billing email is available for the payment receipt.");

  return sendEmailEvent({
    eventType: "payment_receipt",
    recipientEmail,
    recipientName: displayName(input.recipientUser, input.organization.name),
    template: paymentReceiptTemplate({
      customerName: displayName(input.recipientUser, input.organization.name),
      organizationName: input.organization.name || "your workspace",
      planName: input.plan.name || "LedgerCross subscription",
      amount: Number(input.transaction.amount ?? input.plan.amount ?? 0),
      currency: input.transaction.currency || input.plan.currency || "BDT",
      transactionId: input.transaction.tran_id || input.transaction.id,
      paidAt:
        input.transaction.validated_at ||
        input.transaction.updated_at ||
        input.transaction.created_at,
      currentPeriodEnd: input.subscription?.current_period_end ?? null,
      billingUrl: billingUrl(),
    }),
    idempotencyKey: `payment_receipt:${input.transaction.id}`,
    organizationId: input.organization.id,
    userId: input.recipientUser?.id ?? null,
    transactionId: input.transaction.id,
    subscriptionId: input.subscription?.id ?? null,
  });
}

export async function sendSubscriptionCancelledEmail(input: {
  organization: AnyRecord;
  subscription: AnyRecord;
  recipientUser?: AnyRecord | null;
}) {
  const recipientEmail = input.organization.billing_email || input.recipientUser?.email;
  if (!recipientEmail)
    throw new Error("No billing email is available for the subscription cancellation email.");

  const customerName = displayName(input.recipientUser, input.organization.name);
  return sendEmailEvent({
    eventType: "subscription_cancelled",
    recipientEmail,
    recipientName: customerName,
    template: subscriptionCancelledTemplate({
      customerName,
      organizationName: input.organization.name || "your workspace",
      currentPeriodEnd: input.subscription.current_period_end,
      billingUrl: billingUrl(),
    }),
    idempotencyKey: `subscription_cancelled:${input.subscription.id}:${input.subscription.current_period_end}`,
    organizationId: input.organization.id,
    userId: input.recipientUser?.id ?? null,
    subscriptionId: input.subscription.id,
  });
}

export async function sendSubscriptionReactivatedEmail(input: {
  organization: AnyRecord;
  subscription: AnyRecord;
  transaction: AnyRecord;
  recipientUser?: AnyRecord | null;
}) {
  const recipientEmail = input.organization.billing_email || input.recipientUser?.email;
  if (!recipientEmail)
    throw new Error("No billing email is available for the subscription reactivation email.");

  const customerName = displayName(input.recipientUser, input.organization.name);
  return sendEmailEvent({
    eventType: "subscription_reactivated",
    recipientEmail,
    recipientName: customerName,
    template: subscriptionReactivatedTemplate({
      customerName,
      organizationName: input.organization.name || "your workspace",
      currentPeriodEnd: input.subscription.current_period_end,
      billingUrl: billingUrl(),
    }),
    idempotencyKey: `subscription_reactivated:${input.transaction.id}`,
    organizationId: input.organization.id,
    userId: input.recipientUser?.id ?? null,
    transactionId: input.transaction.id,
    subscriptionId: input.subscription.id,
  });
}

export async function sendSubscriptionLifecycleEmail(input: {
  eventType: SubscriptionLifecycleEventType;
  idempotencyKey: string;
  organization: AnyRecord;
  subscription: AnyRecord;
  recipientUser?: AnyRecord | null;
  graceEndsAt?: string | null;
  gracePeriodSeconds?: number | null;
}) {
  const recipientEmail = input.organization.billing_email || input.recipientUser?.email;
  if (!recipientEmail) throw new Error("No billing email is available for the subscription email.");

  const templateInput = {
    customerName: displayName(input.recipientUser, input.organization.name),
    organizationName: input.organization.name || "your workspace",
    currentPeriodEnd: input.subscription.current_period_end,
    graceEndsAt: input.graceEndsAt ?? null,
    gracePeriodSeconds: input.gracePeriodSeconds ?? null,
    billingUrl: billingUrl(),
  };

  const template =
    input.eventType === "subscription_ends_in_3_days"
      ? subscriptionEndsInThreeDaysTemplate(templateInput)
      : input.eventType === "subscription_ends_today"
        ? subscriptionEndsTodayTemplate(templateInput)
        : subscriptionShutdownTemplate(templateInput);

  return sendEmailEvent({
    eventType: input.eventType,
    recipientEmail,
    recipientName: templateInput.customerName,
    template,
    idempotencyKey: input.idempotencyKey,
    organizationId: input.organization.id,
    userId: input.recipientUser?.id ?? null,
    subscriptionId: input.subscription.id,
  });
}
