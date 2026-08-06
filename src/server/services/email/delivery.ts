import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { EmailTemplate } from "@/server/services/email/templates";
import { sendTransactionalEmail } from "@/server/services/email/zeptomail";

type AnyRecord = Record<string, any>;

export type EmailEventType =
  | "signup_otp"
  | "welcome"
  | "payment_receipt"
  | "subscription_cancelled"
  | "subscription_reactivated"
  | "subscription_ends_in_3_days"
  | "subscription_ends_today"
  | "subscription_shutdown";

type EmailEventInput = {
  eventType: EmailEventType;
  recipientEmail: string;
  recipientName?: string | null;
  template: EmailTemplate;
  idempotencyKey: string;
  organizationId?: string | null;
  userId?: string | null;
  transactionId?: string | null;
  subscriptionId?: string | null;
};

function db() {
  return createSupabaseAdminClient() as any;
}

function serializeError(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (error && typeof error === "object") {
    const record = error as AnyRecord;
    const message = record.message ?? record.error ?? record.error_message ?? record.errorMessage;
    if (typeof message === "string" && message.trim()) return message;
    try {
      return JSON.stringify(error);
    } catch {
      return "Email delivery failed.";
    }
  }
  return "Email delivery failed.";
}

function serializeErrorPayload(error: unknown) {
  if (!error || typeof error !== "object") return null;
  try {
    return JSON.parse(JSON.stringify(error));
  } catch {
    return { error: serializeError(error) };
  }
}

function isUniqueConstraintError(error: unknown) {
  const record = error as AnyRecord | null;
  const message = typeof record?.message === "string" ? record.message : "";
  return (
    record?.code === "23505" || message.includes("duplicate key value violates unique constraint")
  );
}

async function existingEvent(idempotencyKey: string) {
  const { data, error } = await db()
    .from("email_events")
    .select("*")
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data;
}

export async function sendEmailEvent(input: EmailEventInput) {
  const existing = await existingEvent(input.idempotencyKey);
  if (existing?.status === "sent") return { status: "skipped" as const, event: existing };

  let event = existing;
  if (!event) {
    const { data, error } = await db()
      .from("email_events")
      .insert({
        event_type: input.eventType,
        recipient_email: input.recipientEmail,
        recipient_name: input.recipientName ?? null,
        subject: input.template.subject,
        idempotency_key: input.idempotencyKey,
        status: "pending",
        organization_id: input.organizationId ?? null,
        user_id: input.userId ?? null,
        transaction_id: input.transactionId ?? null,
        subscription_id: input.subscriptionId ?? null,
      })
      .select("*")
      .single();

    if (error) {
      if (isUniqueConstraintError(error)) {
        const duplicate = await existingEvent(input.idempotencyKey);
        if (duplicate?.status === "sent") return { status: "skipped" as const, event: duplicate };
        event = duplicate;
      } else {
        throw new Error(error.message);
      }
    } else {
      event = data;
    }
  }

  if (!event?.id) throw new Error("Could not create email event.");

  // Claim the send by conditionally stamping sent_at: only the caller whose
  // UPDATE actually matches a row (status still pending/failed, not yet
  // claimed) proceeds to call the provider. A concurrent loser sees no row
  // returned and backs off instead of sending a duplicate email.
  const { data: claimed, error: claimError } = await db()
    .from("email_events")
    .update({ sent_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("id", event.id)
    .in("status", ["pending", "failed"])
    .is("sent_at", null)
    .select("*")
    .maybeSingle();

  if (claimError) throw new Error(claimError.message);
  if (!claimed) {
    const latest = await existingEvent(input.idempotencyKey);
    if (latest?.status === "sent") return { status: "skipped" as const, event: latest };
    return { status: "skipped" as const, event: latest ?? event };
  }

  try {
    const providerResponse = await sendTransactionalEmail({
      to: { email: input.recipientEmail, name: input.recipientName },
      subject: input.template.subject,
      html: input.template.html,
      text: input.template.text,
    });

    const { data, error } = await db()
      .from("email_events")
      .update({
        status: "sent",
        provider_response: providerResponse ?? null,
        error_message: null,
        sent_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", event.id)
      .select("*")
      .single();

    if (error) {
      // Provider already sent the email; a failure to persist "sent" must not
      // flip the row to "failed" or it will trigger a duplicate resend.
      console.error("Failed to persist sent email status", error.message);
      return { status: "sent" as const, event: { ...event, status: "sent" as const } };
    }
    return { status: "sent" as const, event: data };
  } catch (error) {
    const message = serializeError(error);
    await db()
      .from("email_events")
      .update({
        status: "failed",
        error_message: message,
        provider_response: serializeErrorPayload(error),
        sent_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", event.id);

    throw new Error(message);
  }
}
