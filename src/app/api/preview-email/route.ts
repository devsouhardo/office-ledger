import type { NextRequest } from "next/server";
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

const SAMPLE = {
  signup_otp: () =>
    signupOtpTemplate({
      name: "Farhan",
      code: "482193",
      expiresInMinutes: 10,
    }),
  welcome: () =>
    welcomeTemplate({
      name: "Farhan",
    }),
  payment_receipt: () =>
    paymentReceiptTemplate({
      customerName: "Farhan",
      organizationName: "Office Ledger",
      planName: "Pro Monthly",
      amount: 29.99,
      currency: "USD",
      transactionId: "TXN-20260626-001",
      paidAt: "2026-06-26T10:30:00Z",
      currentPeriodEnd: "2026-07-26T10:30:00Z",
      billingUrl: "http://localhost:3000/billing",
    }),
  subscription_cancelled: () =>
    subscriptionCancelledTemplate({
      customerName: "Farhan",
      organizationName: "Office Ledger",
      currentPeriodEnd: "2026-06-26",
      billingUrl: "http://localhost:3000/billing",
    }),
  subscription_reactivated: () =>
    subscriptionReactivatedTemplate({
      customerName: "Farhan",
      organizationName: "Office Ledger",
      currentPeriodEnd: "2026-07-26",
      billingUrl: "http://localhost:3000/billing",
    }),
  subscription_ends_in_3_days: () =>
    subscriptionEndsInThreeDaysTemplate({
      customerName: "Farhan",
      organizationName: "Office Ledger",
      currentPeriodEnd: "2026-06-29",
      graceEndsAt: null,
      billingUrl: "http://localhost:3000/billing",
    }),
  subscription_ends_today: () =>
    subscriptionEndsTodayTemplate({
      customerName: "Farhan",
      organizationName: "Office Ledger",
      currentPeriodEnd: "2026-06-26",
      graceEndsAt: "2026-06-29",
      gracePeriodSeconds: 3 * 24 * 60 * 60,
      billingUrl: "http://localhost:3000/billing",
    }),
  subscription_shutdown: () =>
    subscriptionShutdownTemplate({
      customerName: "Farhan",
      organizationName: "Office Ledger",
      currentPeriodEnd: "2026-06-26",
      graceEndsAt: "2026-06-29",
      billingUrl: "http://localhost:3000/billing",
    }),
} as const;

type TemplateKey = keyof typeof SAMPLE;

const TEMPLATE_KEYS = Object.keys(SAMPLE) as TemplateKey[];

export async function GET(request: NextRequest) {
  // Dev-only preview: never expose internal email templates in production.
  if (process.env.NODE_ENV === "production") {
    return new Response("Not found", { status: 404 });
  }

  const key = (request.nextUrl.searchParams.get("template") ?? "signup_otp") as TemplateKey;

  if (!(key in SAMPLE)) {
    return new Response(`Unknown template "${key}". Available: ${TEMPLATE_KEYS.join(", ")}`, {
      status: 400,
    });
  }

  const rendered = SAMPLE[key]();

  return new Response(rendered.html, {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}
