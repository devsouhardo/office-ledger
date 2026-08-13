import { DEFAULT_SUBSCRIPTION_GRACE_PERIOD_SECONDS } from "@/server/services/subscription-lifecycle";

export type EmailTemplate = {
  subject: string;
  html: string;
  text: string;
};

type ReceiptInput = {
  customerName: string;
  organizationName: string;
  planName: string;
  amount: number;
  currency: string;
  transactionId: string;
  paidAt?: string | null;
  currentPeriodEnd?: string | null;
  billingUrl: string;
};

type SubscriptionInput = {
  customerName: string;
  organizationName: string;
  currentPeriodEnd: string;
  graceEndsAt?: string | null;
  gracePeriodSeconds?: number | null;
  billingUrl: string;
  now?: string;
};

type SubscriptionStatusInput = {
  customerName: string;
  organizationName: string;
  currentPeriodEnd?: string | null;
  billingUrl: string;
};

type LayoutOptions = {
  title: string;
  body: string;
  preheader: string;
  /** Extra space before footer (verification template uses doubled gap). */
  footerGap?: number;
};

const FONT = "Arial,Helvetica,sans-serif";
const MONO = "ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace";
const SUPPORT_EMAIL = "support@ledgercross.com";
const EMAIL_TIMEZONE = "Asia/Dhaka";

const C = {
  pageBg: "#EEEFF6",
  cardBg: "#ffffff",
  cardBorder: "#e2e8f0",
  cardShadow: "0 4px 24px rgba(10,31,61,0.07), 0 1px 3px rgba(10,31,61,0.04)",
  text: "#1f2937",
  heading: "#0A1F3D",
  muted: "#64748b",
  rowLabel: "#334155",
  // One brand accent family: electric cyan for the mark, a deep teal of the
  // same hue for interactive surfaces so white text stays AA-legible.
  accent: "#43EFF7",
  accentDeep: "#0E7C88",
  accentBorder: "#7de8f0",
  space: {
    cardPadX: 48,
    cardPadTop: 40,
    cardPadBottom: 64,
    logoPadY: 44,
    logoToTitle: 40,
    titleBottom: 32,
    paragraph: 24,
    block: 36,
    buttonTop: 32,
    afterButton: 28,
    footer: 40,
  },
} as const;

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeAttr(value: string) {
  return escapeHtml(value).replaceAll("`", "&#096;");
}

function formatDate(value?: string | null) {
  if (!value) return "not available";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "not available";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeZone: EMAIL_TIMEZONE,
  }).format(date);
}

function subscriptionEndTiming(currentPeriodEnd: string, nowValue?: string) {
  const periodEnd = new Date(currentPeriodEnd).getTime();
  const now = nowValue ? new Date(nowValue).getTime() : Date.now();
  if (!Number.isFinite(periodEnd) || !Number.isFinite(now)) return "is ending soon";

  const remainingMs = periodEnd - now;
  if (remainingMs <= 0) return "has ended";

  const remainingHours = Math.ceil(remainingMs / (60 * 60 * 1000));
  if (remainingHours === 1) return "ends within an hour";
  if (remainingHours < 24) return `ends within ${remainingHours} hours`;

  const remainingDays = Math.ceil(remainingHours / 24);
  return `ends within ${remainingDays} days`;
}

function graceDurationLabel(seconds: number) {
  const totalSeconds = Math.max(0, Math.floor(seconds));
  if (totalSeconds > 0 && totalSeconds % 86400 === 0) {
    return `${totalSeconds / 86400}-day`;
  }

  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.ceil((totalSeconds % 3600) / 60);
  const parts = [
    days ? `${days}-day` : "",
    hours ? `${hours}-hour` : "",
    minutes ? `${minutes}-minute` : "",
  ].filter(Boolean);
  return parts.join(" ") || "0-second";
}

function formatDateTime(value: string | null | undefined, includeTime: boolean) {
  if (!value) return "not available";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "not available";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    ...(includeTime ? { timeStyle: "short" as const } : {}),
    timeZone: EMAIL_TIMEZONE,
  }).format(date);
}

function formatMoney(amount: number, currency: string) {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  try {
    return new Intl.NumberFormat("en", {
      style: "currency",
      currency: currency.toUpperCase(),
      maximumFractionDigits: 2,
    }).format(safeAmount);
  } catch {
    return `${currency.toUpperCase()} ${safeAmount.toLocaleString("en", { maximumFractionDigits: 2 })}`;
  }
}

function siteUrl() {
  return (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
}

function loginUrl() {
  return `${siteUrl()}/login`;
}

function spacer(height: number) {
  return `<tr><td style="height:${height}px;font-size:0;line-height:0;mso-line-height-rule:exactly;">&nbsp;</td></tr>`;
}

/* ---- Reusable email UI components -------------------------------- */

/** Office Ledger mark: cyan circle clock + wordmark placed directly on white (no plate). */
function officeLedgerLogo() {
  const iconUrl = escapeAttr(`${siteUrl()}/office-ledger-icon-v2.png`);
  return `
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto;">
      <tr>
        <td align="center" style="padding:0 0 12px;">
          <img src="${iconUrl}" width="60" height="60" alt="" style="display:block;border:0;width:60px;height:60px;outline:none;text-decoration:none;" />
        </td>
      </tr>
      <tr>
        <td align="center" style="padding:0 0 5px;font-family:${FONT};font-size:18px;font-weight:700;letter-spacing:0.26em;line-height:1.2;color:${C.heading};">
          OFFICE LEDGER
        </td>
      </tr>
      <tr>
        <td align="center" style="padding:0;font-family:${FONT};font-size:9px;font-weight:600;letter-spacing:0.42em;line-height:1.4;color:${C.muted};">
          CLARITY CODIFIED
        </td>
      </tr>
    </table>`;
}

/**
 * One cohesive document: a single white card holding the brand mark, then the
 * transactional content. Natural whitespace separates the header — no divider.
 */
function mainCard(appUrl: string, title: string, body: string) {
  const safeTitle = escapeHtml(title);
  const { cardPadX, cardPadBottom, logoPadY, logoToTitle, titleBottom } = C.space;
  return `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:${C.cardBg};border:1px solid ${C.cardBorder};border-radius:16px;box-shadow:${C.cardShadow};">
      <tr>
        <td align="center" style="padding:${logoPadY}px ${cardPadX}px ${logoToTitle}px;">
          <a href="${appUrl}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">
            ${officeLedgerLogo()}
          </a>
        </td>
      </tr>
      <tr>
        <td style="padding:0 ${cardPadX}px ${cardPadBottom}px;font-family:${FONT};font-size:16px;line-height:1.75;color:${C.text};">
          <h1 style="margin:0 0 ${titleBottom}px;font-family:${FONT};font-size:28px;font-weight:700;line-height:1.3;letter-spacing:-0.02em;color:${C.heading};">${safeTitle}</h1>
          ${body}
        </td>
      </tr>
    </table>`;
}

function emailFooter() {
  return `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
      <tr>
        <td style="padding:0 8px;font-family:${FONT};">
          <p style="margin:0 0 8px;font-size:11px;line-height:1.65;color:${C.muted};text-align:center;">
            This is a transactional email from Office Ledger. Please do not reply to this message.
          </p>
          <p style="margin:0 0 8px;font-size:11px;line-height:1.65;color:${C.muted};text-align:center;">
            Need help? Contact us at <a href="mailto:${SUPPORT_EMAIL}" style="color:${C.muted};text-decoration:underline;">${SUPPORT_EMAIL}</a>
          </p>
          <p style="margin:0;font-size:11px;line-height:1.65;color:${C.muted};text-align:center;">
            &copy; LedgerCross &middot; Office Ledger is a product of LedgerCross
          </p>
        </td>
      </tr>
    </table>`;
}

function layout({ title, body, preheader, footerGap = C.space.footer }: LayoutOptions) {
  const appUrl = escapeAttr(siteUrl());
  const safePreheader = escapeHtml(preheader);
  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <meta name="color-scheme" content="light only" />
  <meta name="supported-color-schemes" content="light" />
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background:${C.pageBg};font-family:${FONT};color:${C.heading};-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:${C.pageBg};opacity:0;">
    ${safePreheader}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;
  </div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:${C.pageBg};">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="width:600px;max-width:600px;">
          <tr>
            <td>${mainCard(appUrl, title, body)}</td>
          </tr>
          ${spacer(footerGap)}
          <tr>
            <td>${emailFooter()}</td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function button(label: string, href: string) {
  const safeHref = escapeAttr(href);
  const safeLabel = escapeHtml(label);
  return `
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:${C.space.buttonTop}px auto ${C.space.afterButton}px;">
      <tr>
        <td align="center" bgcolor="${C.accentDeep}" style="border-radius:8px;">
          <a href="${safeHref}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:14px 30px;font-family:${FONT};font-size:15px;font-weight:700;line-height:1;color:#ffffff;text-decoration:none;border-radius:8px;background:${C.accentDeep};">${safeLabel}</a>
        </td>
      </tr>
    </table>`;
}

function callout(variant: "info" | "warn" | "danger", html: string) {
  const map = {
    info: { bg: "#e9fbfc", border: C.accentDeep },
    warn: { bg: "#fff8ec", border: "#f59e0b" },
    danger: { bg: "#fdecec", border: "#dc2626" },
  }[variant];
  return `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:12px 0 ${C.space.block}px;">
      <tr>
        <td style="background:${map.bg};border-left:4px solid ${map.border};border-radius:10px;padding:18px 22px;font-family:${FONT};font-size:15px;line-height:1.75;color:${C.text};">${html}</td>
      </tr>
    </table>`;
}

function otpCodeBox(code: string) {
  return `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:16px 0 ${C.space.block}px;">
      <tr>
        <td align="center" style="background:#f8fafc;border:1px solid ${C.accentBorder};border-radius:14px;padding:40px 36px;">
          <div style="text-align:center;font-family:${MONO};font-size:36px;letter-spacing:12px;font-weight:700;line-height:1.3;color:${C.heading};">${escapeHtml(code)}</div>
        </td>
      </tr>
    </table>`;
}

function bodyParagraph(text: string, marginBottom: number = C.space.paragraph) {
  return `<p style="margin:0 0 ${marginBottom}px;font-family:${FONT};font-size:16px;line-height:1.75;color:${C.text};">${text}</p>`;
}

function bodyMuted(text: string, marginBottom: number = C.space.paragraph) {
  return `<p style="margin:0 0 ${marginBottom}px;font-family:${FONT};font-size:14px;line-height:1.7;color:${C.muted};">${text}</p>`;
}

/* ---- Templates --------------------------------------------------- */

export function signupOtpTemplate(input: {
  name: string;
  code: string;
  expiresInMinutes: number;
}): EmailTemplate {
  const name = escapeHtml(input.name || "there");
  const subject = "Verify your Office Ledger account";
  const preheader = `Your verification code is ${input.code}. It expires in ${input.expiresInMinutes} minutes.`;
  const html = layout({
    title: "Verify your email",
    preheader,
    body: `
      ${bodyParagraph(`Hi ${name},`)}
      ${bodyParagraph("Use this one-time code to finish creating your Office Ledger account:", 28)}
      ${otpCodeBox(input.code)}
      ${bodyMuted(`This code expires in ${input.expiresInMinutes} minutes. Do not share this code with anyone.`, 16)}
      ${bodyMuted("If you did not request this, you can ignore this email.", 0)}
    `,
  });
  const text = `Hi ${input.name || "there"},\n\nUse this one-time code to finish creating your Office Ledger account: ${input.code}\n\nThis code expires in ${input.expiresInMinutes} minutes. Do not share this code with anyone.\n\nIf you did not request this, you can ignore this email.`;
  return { subject, html, text };
}

export function welcomeTemplate(input: { name: string }): EmailTemplate {
  const subject = "Welcome to Office Ledger";
  const preheader = "Your Office Ledger account is ready. Sign in to get started.";
  const html = layout({
    title: "Welcome to Office Ledger",
    preheader,
    body: `
      ${bodyParagraph(`Hi ${escapeHtml(input.name || "there")},`)}
      ${bodyParagraph("Your Office Ledger account is ready. You can now sign in, create or join a workspace, and start setting up your office operations.")}
      ${bodyParagraph("Thanks for choosing Office Ledger.")}
      ${button("Open Office Ledger", loginUrl())}
    `,
  });
  const text = `Hi ${input.name || "there"},\n\nYour Office Ledger account is ready. You can now sign in, create or join a workspace, and start setting up your office operations.\n\nOpen Office Ledger: ${loginUrl()}`;
  return { subject, html, text };
}

export function paymentReceiptTemplate(input: ReceiptInput): EmailTemplate {
  const subject = `Office Ledger payment receipt ${input.transactionId}`;
  const amountLabel = formatMoney(input.amount, input.currency);
  const preheader = `Payment received for ${input.organizationName}: ${amountLabel}.`;
  const rowStyle = (isLast: boolean) =>
    `padding:12px 0;color:${C.rowLabel};font-weight:500;${isLast ? "" : "border-bottom:1px solid #e2e8f0;"}`;
  const rowStyleRight = (isLast: boolean) =>
    `padding:12px 0;font-weight:700;color:${C.heading};${isLast ? "" : "border-bottom:1px solid #e2e8f0;"}`;
  const html = layout({
    title: "Payment receipt",
    preheader,
    body: `
      ${bodyParagraph(`Hi ${escapeHtml(input.customerName || "there")},`)}
      ${bodyParagraph(`We received your payment for ${escapeHtml(input.organizationName)}.`)}
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e5e7eb;border-radius:12px;margin:12px 0 ${C.space.block}px;">
        <tr>
          <td style="padding:12px 22px;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;">
              <tr><td style="${rowStyle(false)}">Plan</td><td align="right" style="${rowStyleRight(false)}">${escapeHtml(input.planName)}</td></tr>
              <tr><td style="${rowStyle(false)}">Amount</td><td align="right" style="${rowStyleRight(false)}">${escapeHtml(amountLabel)}</td></tr>
              <tr><td style="${rowStyle(false)}">Transaction ID</td><td align="right" style="${rowStyleRight(false)}">${escapeHtml(input.transactionId)}</td></tr>
              <tr><td style="${rowStyle(false)}">Paid at</td><td align="right" style="${rowStyleRight(false)}">${escapeHtml(formatDate(input.paidAt))}</td></tr>
              <tr><td style="${rowStyle(true)}">Subscription valid until</td><td align="right" style="${rowStyleRight(true)}">${escapeHtml(formatDate(input.currentPeriodEnd))}</td></tr>
            </table>
          </td>
        </tr>
      </table>
      ${button("View billing", input.billingUrl)}
      ${bodyMuted("No action is needed — this email confirms your payment.", 0)}
    `,
  });
  const text = [
    `Hi ${input.customerName || "there"},`,
    "",
    `We received your payment for ${input.organizationName}.`,
    `Plan: ${input.planName}`,
    `Amount: ${amountLabel}`,
    `Transaction ID: ${input.transactionId}`,
    `Paid at: ${formatDate(input.paidAt)}`,
    `Subscription valid until: ${formatDate(input.currentPeriodEnd)}`,
    "",
    `View billing: ${input.billingUrl}`,
    "",
    "No action is needed — this email confirms your payment.",
  ].join("\n");
  return { subject, html, text };
}

export function subscriptionCancelledTemplate(input: SubscriptionStatusInput): EmailTemplate {
  const subject = "Your Office Ledger subscription has been cancelled";
  const preheader = `The subscription for ${input.organizationName} has been cancelled.`;
  const html = layout({
    title: "Subscription cancelled",
    preheader,
    body: `
      ${bodyParagraph(`Hi ${escapeHtml(input.customerName || "there")},`)}
      ${bodyParagraph(`The Office Ledger subscription for ${escapeHtml(input.organizationName)} has been cancelled by the platform administrator.`)}
      ${callout("warn", "Workspace access is paused, but your data remains safe. You can restore access by purchasing a new subscription.")}
      ${button("Purchase subscription", input.billingUrl)}
      ${bodyMuted(`If you believe this was a mistake, please contact our team at <a href="mailto:${SUPPORT_EMAIL}" style="color:${C.accentDeep};text-decoration:underline;">${SUPPORT_EMAIL}</a>.`, 0)}
    `,
  });
  const text = `Hi ${input.customerName || "there"},\n\nThe Office Ledger subscription for ${input.organizationName} has been cancelled by the platform administrator. Workspace access is paused, but your data remains safe. You can restore access by purchasing a new subscription.\n\nPurchase subscription: ${input.billingUrl}\n\nIf you believe this was a mistake, please contact our team at ${SUPPORT_EMAIL}.`;
  return { subject, html, text };
}

export function subscriptionReactivatedTemplate(input: SubscriptionStatusInput): EmailTemplate {
  const endDate = formatDate(input.currentPeriodEnd);
  const subject = "Your Office Ledger subscription is active again";
  const preheader = `Subscription access has been restored for ${input.organizationName}.`;
  const html = layout({
    title: "Subscription reactivated",
    preheader,
    body: `
      ${bodyParagraph(`Hi ${escapeHtml(input.customerName || "there")},`)}
      ${bodyParagraph(`The Office Ledger subscription for ${escapeHtml(input.organizationName)} is active again.`)}
      ${callout("info", `Workspace access has been restored. Your new subscription period is valid until <strong>${escapeHtml(endDate)}</strong>.`)}
      ${button("Open billing", input.billingUrl)}
      ${bodyMuted("No further action is needed.", 0)}
    `,
  });
  const text = `Hi ${input.customerName || "there"},\n\nThe Office Ledger subscription for ${input.organizationName} is active again. Workspace access has been restored, and your new subscription period is valid until ${endDate}.\n\nOpen billing: ${input.billingUrl}\n\nNo further action is needed.`;
  return { subject, html, text };
}

export function subscriptionEndsInThreeDaysTemplate(input: SubscriptionInput): EmailTemplate {
  const endDate = formatDate(input.currentPeriodEnd);
  const timing = subscriptionEndTiming(input.currentPeriodEnd, input.now);
  const subject = `Your Office Ledger subscription ${timing}`;
  const preheader = `The subscription for ${input.organizationName} ${timing} (${endDate}). Renew to avoid interruption.`;
  const html = layout({
    title: `Subscription ${timing}`,
    preheader,
    body: `
      ${bodyParagraph(`Hi ${escapeHtml(input.customerName || "there")},`)}
      ${bodyParagraph(`The subscription for ${escapeHtml(input.organizationName)} ${escapeHtml(timing)} (${escapeHtml(endDate)}).`)}
      ${callout("warn", "To keep things running smoothly, renew before the end date. If the subscription lapses, your company operations may be interrupted.")}
      ${button("Renew subscription", input.billingUrl)}
      ${bodyMuted("If you've already renewed, you can safely ignore this email.", 0)}
    `,
  });
  const text = `Hi ${input.customerName || "there"},\n\nThe subscription for ${input.organizationName} ${timing} (${endDate}). To keep things running smoothly, renew before the end date. If the subscription lapses, your company operations may be interrupted.\n\nRenew subscription: ${input.billingUrl}\n\nIf you've already renewed, you can safely ignore this email.`;
  return { subject, html, text };
}

export function subscriptionEndsTodayTemplate(input: SubscriptionInput): EmailTemplate {
  const endDate = formatDate(input.currentPeriodEnd);
  const graceSeconds =
    Number.isFinite(input.gracePeriodSeconds) && (input.gracePeriodSeconds as number) >= 0
      ? (input.gracePeriodSeconds as number)
      : DEFAULT_SUBSCRIPTION_GRACE_PERIOD_SECONDS;
  const durationLabel = graceDurationLabel(graceSeconds);
  const includeTime = graceSeconds < 86400;
  const graceEndLabel = formatDateTime(
    input.graceEndsAt ?? new Date(Date.now() + graceSeconds * 1000).toISOString(),
    includeTime,
  );
  const timing = subscriptionEndTiming(input.currentPeriodEnd, input.now);
  const subject = `Your subscription ${timing} — ${durationLabel} grace period`;
  const preheader = `Your subscription ${timing}. A ${durationLabel} grace period runs until ${graceEndLabel}.`;
  const html = layout({
    title: `Subscription ${timing}`,
    preheader,
    body: `
      ${bodyParagraph(`Hi ${escapeHtml(input.customerName || "there")},`)}
      ${bodyParagraph(`The subscription for ${escapeHtml(input.organizationName)} ${escapeHtml(timing)} (${escapeHtml(endDate)}).`)}
      ${callout("warn", `To prevent any interruption, a <strong>${durationLabel} grace period</strong> applies and runs until <strong>${escapeHtml(graceEndLabel)}</strong>. Please renew within this window to keep your company operations active.`)}
      ${button("Renew now", input.billingUrl)}
      ${bodyMuted("If you've already renewed, no further action is needed.", 0)}
    `,
  });
  const text = `Hi ${input.customerName || "there"},\n\nThe subscription for ${input.organizationName} ${timing} (${endDate}). To prevent any interruption, a ${durationLabel} grace period applies and runs until ${graceEndLabel}. Please renew within this window to keep your company operations active.\n\nRenew now: ${input.billingUrl}\n\nIf you've already renewed, no further action is needed.`;
  return { subject, html, text };
}

export function subscriptionShutdownTemplate(input: SubscriptionInput): EmailTemplate {
  const subject = "Office Ledger workspace services have been shut down";
  const preheader = `Workspace services for ${input.organizationName} are paused. Renew billing to restore access.`;
  const html = layout({
    title: "Workspace services shut down",
    preheader,
    body: `
      ${bodyParagraph(`Hi ${escapeHtml(input.customerName || "there")},`)}
      ${bodyParagraph(`The grace period for ${escapeHtml(input.organizationName)} has ended.`)}
      ${callout("danger", "Company operation services for this workspace have been <strong>shut down until the subscription is renewed</strong>. Your data is safe and will be restored as soon as billing is up to date.")}
      ${button("Restore access", input.billingUrl)}
      ${bodyMuted(`If you believe this is a mistake, please contact our team at <a href="mailto:${SUPPORT_EMAIL}" style="color:${C.accentDeep};text-decoration:underline;">${SUPPORT_EMAIL}</a> and we'll help right away.`, 0)}
    `,
  });
  const text = `Hi ${input.customerName || "there"},\n\nThe grace period for ${input.organizationName} has ended. Company operation services for this workspace have been shut down until the subscription is renewed. Your data is safe and will be restored as soon as billing is up to date.\n\nRestore access: ${input.billingUrl}\n\nIf you believe this is a mistake, please contact our team at ${SUPPORT_EMAIL} and we'll help right away.`;
  return { subject, html, text };
}
