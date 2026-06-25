export type EmailTemplate = {
  subject: string
  html: string
  text: string
}

type ReceiptInput = {
  customerName: string
  organizationName: string
  planName: string
  amount: number
  currency: string
  transactionId: string
  paidAt?: string | null
  currentPeriodEnd?: string | null
}

type SubscriptionInput = {
  customerName: string
  organizationName: string
  currentPeriodEnd: string
  graceEndsAt?: string | null
  billingUrl: string
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;")
}

function formatDate(value?: string | null) {
  if (!value) return "not available"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "not available"
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(date)
}

function formatMoney(amount: number, currency: string) {
  return `${currency} ${amount.toLocaleString("en", { maximumFractionDigits: 2 })}`
}

function layout(title: string, body: string) {
  return `
    <div style="margin:0;padding:0;background:#f6f7fb;font-family:Arial,Helvetica,sans-serif;color:#111827;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f6f7fb;padding:32px 12px;">
        <tr>
          <td align="center">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden;">
              <tr>
                <td style="padding:28px 28px 12px;">
                  <p style="margin:0 0 8px;color:#4f46e5;font-weight:700;letter-spacing:.04em;text-transform:uppercase;font-size:12px;">Office Ledger</p>
                  <h1 style="margin:0;font-size:24px;line-height:1.25;color:#111827;">${escapeHtml(title)}</h1>
                </td>
              </tr>
              <tr>
                <td style="padding:12px 28px 28px;font-size:15px;line-height:1.65;color:#374151;">
                  ${body}
                  <p style="margin:28px 0 0;color:#6b7280;font-size:12px;line-height:1.5;">This is a transactional email from Office Ledger. Please do not reply to this message.</p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </div>
  `
}

export function signupOtpTemplate(input: { name: string; code: string; expiresInMinutes: number }): EmailTemplate {
  const name = escapeHtml(input.name || "there")
  const subject = "Verify your Office Ledger account"
  const html = layout(
    "Verify your email",
    `
      <p style="margin:0 0 16px;">Hi ${name},</p>
      <p style="margin:0 0 16px;">Use this one-time code to finish creating your Office Ledger account:</p>
      <p style="margin:0 0 18px;font-size:32px;letter-spacing:8px;font-weight:700;color:#111827;">${escapeHtml(input.code)}</p>
      <p style="margin:0;">This code expires in ${input.expiresInMinutes} minutes. If you did not request this, you can ignore this email.</p>
    `,
  )
  const text = `Hi ${input.name || "there"},\n\nUse this one-time code to finish creating your Office Ledger account: ${input.code}\n\nThis code expires in ${input.expiresInMinutes} minutes.`
  return { subject, html, text }
}

export function welcomeTemplate(input: { name: string }): EmailTemplate {
  const subject = "Welcome to Office Ledger"
  const html = layout(
    "Welcome to Office Ledger",
    `
      <p style="margin:0 0 16px;">Hi ${escapeHtml(input.name || "there")},</p>
      <p style="margin:0 0 16px;">Your Office Ledger account is ready. You can now sign in, create or join a workspace, and start setting up your office operations.</p>
      <p style="margin:0;">Thanks for choosing Office Ledger.</p>
    `,
  )
  const text = `Hi ${input.name || "there"},\n\nYour Office Ledger account is ready. You can now sign in, create or join a workspace, and start setting up your office operations.`
  return { subject, html, text }
}

export function paymentReceiptTemplate(input: ReceiptInput): EmailTemplate {
  const subject = `Office Ledger payment receipt ${input.transactionId}`
  const html = layout(
    "Payment receipt",
    `
      <p style="margin:0 0 16px;">Hi ${escapeHtml(input.customerName || "there")},</p>
      <p style="margin:0 0 16px;">We received your payment for ${escapeHtml(input.organizationName)}.</p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin:18px 0;">
        <tr><td style="padding:8px 0;color:#6b7280;">Plan</td><td align="right" style="padding:8px 0;font-weight:700;">${escapeHtml(input.planName)}</td></tr>
        <tr><td style="padding:8px 0;color:#6b7280;">Amount</td><td align="right" style="padding:8px 0;font-weight:700;">${escapeHtml(formatMoney(input.amount, input.currency))}</td></tr>
        <tr><td style="padding:8px 0;color:#6b7280;">Transaction ID</td><td align="right" style="padding:8px 0;font-weight:700;">${escapeHtml(input.transactionId)}</td></tr>
        <tr><td style="padding:8px 0;color:#6b7280;">Paid at</td><td align="right" style="padding:8px 0;font-weight:700;">${escapeHtml(formatDate(input.paidAt))}</td></tr>
        <tr><td style="padding:8px 0;color:#6b7280;">Subscription valid until</td><td align="right" style="padding:8px 0;font-weight:700;">${escapeHtml(formatDate(input.currentPeriodEnd))}</td></tr>
      </table>
    `,
  )
  const text = [
    `Hi ${input.customerName || "there"},`,
    "",
    `We received your payment for ${input.organizationName}.`,
    `Plan: ${input.planName}`,
    `Amount: ${formatMoney(input.amount, input.currency)}`,
    `Transaction ID: ${input.transactionId}`,
    `Paid at: ${formatDate(input.paidAt)}`,
    `Subscription valid until: ${formatDate(input.currentPeriodEnd)}`,
  ].join("\n")
  return { subject, html, text }
}

export function subscriptionEndsInThreeDaysTemplate(input: SubscriptionInput): EmailTemplate {
  const subject = "Your Office Ledger subscription is ending soon"
  const html = layout(
    "Subscription ending soon",
    `
      <p style="margin:0 0 16px;">Hi ${escapeHtml(input.customerName || "there")},</p>
      <p style="margin:0 0 16px;">The subscription for ${escapeHtml(input.organizationName)} ends on ${escapeHtml(formatDate(input.currentPeriodEnd))}.</p>
      <p style="margin:0 0 18px;">Renew before the end date to keep your company operations running without interruption.</p>
      <p style="margin:0;"><a href="${escapeHtml(input.billingUrl)}" style="color:#4f46e5;font-weight:700;">Open billing</a></p>
    `,
  )
  const text = `Hi ${input.customerName || "there"},\n\nThe subscription for ${input.organizationName} ends on ${formatDate(input.currentPeriodEnd)}. Renew before the end date to keep company operations running.\n\n${input.billingUrl}`
  return { subject, html, text }
}

export function subscriptionEndsTodayTemplate(input: SubscriptionInput): EmailTemplate {
  const subject = "Your Office Ledger subscription ends today"
  const html = layout(
    "Subscription ends today",
    `
      <p style="margin:0 0 16px;">Hi ${escapeHtml(input.customerName || "there")},</p>
      <p style="margin:0 0 16px;">The subscription for ${escapeHtml(input.organizationName)} ends today, ${escapeHtml(formatDate(input.currentPeriodEnd))}.</p>
      <p style="margin:0 0 18px;">A ${input.graceEndsAt ? `grace period runs until ${escapeHtml(formatDate(input.graceEndsAt))}` : "short grace period will apply"}, but renewal is required to avoid service shutdown.</p>
      <p style="margin:0;"><a href="${escapeHtml(input.billingUrl)}" style="color:#4f46e5;font-weight:700;">Renew now</a></p>
    `,
  )
  const text = `Hi ${input.customerName || "there"},\n\nThe subscription for ${input.organizationName} ends today, ${formatDate(input.currentPeriodEnd)}. Renew now to avoid service shutdown.\n\n${input.billingUrl}`
  return { subject, html, text }
}

export function subscriptionShutdownTemplate(input: SubscriptionInput): EmailTemplate {
  const subject = "Office Ledger workspace services have been shut down"
  const html = layout(
    "Workspace services shut down",
    `
      <p style="margin:0 0 16px;">Hi ${escapeHtml(input.customerName || "there")},</p>
      <p style="margin:0 0 16px;">The grace period for ${escapeHtml(input.organizationName)} has ended. Company operation services are now shut down until the subscription is renewed.</p>
      <p style="margin:0 0 18px;">Renew from billing to restore access.</p>
      <p style="margin:0;"><a href="${escapeHtml(input.billingUrl)}" style="color:#4f46e5;font-weight:700;">Open billing</a></p>
    `,
  )
  const text = `Hi ${input.customerName || "there"},\n\nThe grace period for ${input.organizationName} has ended. Company operation services are now shut down until the subscription is renewed.\n\n${input.billingUrl}`
  return { subject, html, text }
}
