/**
 * Office Ledger — Transactional Email Template System
 * ---------------------------------------------------
 * Design goals: trustworthy, calm, business-grade SaaS email.
 *
 * - Table-based layout + inline CSS only (no <style>, no external CSS, no JS).
 * - Single 600px centered card, logo at the top of every email.
 * - Hidden preheader on every email for inbox preview text.
 * - Bulletproof, table-based CTA buttons (VML-free, renders everywhere).
 * - Plain-text fallback for every email.
 * - Consistent footer with the required transactional notice.
 * - Responsive: scales down cleanly on mobile (max-width + fluid widths).
 *
 * Templates use {{variableName}} placeholders. Call `renderEmail(template, vars)`
 * to interpolate. HTML values are escaped automatically; only the URL/code/text
 * values you pass are substituted — the static markup is never user-controlled.
 *
 * Adapting for ZeptoMail / Next.js:
 *   const t = renderEmail(SIGNUP_OTP, { userName, otpCode, expiresInMinutes,
 *     logoUrl, appUrl, supportEmail })
 *   await zepto.sendMail({ from: { address: "noreply@ledgercross.com", name: "Office Ledger" },
 *     to: [{ email_address: { address: recipient } }],
 *     subject: t.subject, htmlbody: t.html, textbody: t.text })
 */

export type EmailTemplate = {
  /** May contain {{placeholders}}. */
  subject: string;
  /** Inbox preview text. May contain {{placeholders}}. */
  preheader: string;
  /** Full HTML document. Contains {{placeholders}}. */
  html: string;
  /** Plain-text fallback. Contains {{placeholders}}. */
  text: string;
};

export type RenderedEmail = {
  subject: string;
  preheader: string;
  html: string;
  text: string;
};

/* ------------------------------------------------------------------ */
/* Brand tokens                                                        */
/* ------------------------------------------------------------------ */

export const BRAND = {
  productName: "Office Ledger",
  senderName: "Office Ledger",
  parentCompany: "Ledgercross",
  fromEmail: "noreply@ledgercross.com",
  footerNotice:
    "This is a transactional email from Office Ledger. Please do not reply to this message.",
  color: {
    pageBg: "#f4f5f7",
    cardBg: "#ffffff",
    border: "#e5e7eb",
    text: "#1f2937",
    heading: "#111827",
    muted: "#6b7280",
    brand: "#3d52d5", // accessible against white text (AA)
    brandDark: "#2c3da8",
    rowBorder: "#eef0f4",
    // Severity accents (used as left-border + tinted boxes, never as button color)
    infoBg: "#eef1ff",
    warnBg: "#fff8ec",
    warnBorder: "#f59e0b",
    dangerBg: "#fdecec",
    dangerBorder: "#dc2626",
  },
} as const;

/* ------------------------------------------------------------------ */
/* Rendering helpers                                                   */
/* ------------------------------------------------------------------ */

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

/**
 * Replace {{key}} tokens. `html` mode escapes values for safe embedding;
 * `text` mode substitutes raw. Unknown tokens are left untouched so missing
 * data is obvious rather than silently blank.
 */
function interpolate(
  source: string,
  vars: Record<string, string | number | null | undefined>,
  mode: "html" | "text",
): string {
  return source.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (match, key: string) => {
    if (!(key in vars)) return match;
    const raw = vars[key];
    if (raw === null || raw === undefined) return "";
    const str = String(raw);
    return mode === "html" ? escapeHtml(str) : str;
  });
}

/** Interpolate a template's subject/preheader/html/text with the given vars. */
export function renderEmail(
  template: EmailTemplate,
  vars: Record<string, string | number | null | undefined>,
): RenderedEmail {
  return {
    subject: interpolate(template.subject, vars, "text"),
    preheader: interpolate(template.preheader, vars, "text"),
    html: interpolate(template.html, vars, "html"),
    text: interpolate(template.text, vars, "text"),
  };
}

/* ------------------------------------------------------------------ */
/* Reusable base layout                                               */
/* ------------------------------------------------------------------ */

const C = BRAND.color;

/** Bulletproof, table-based CTA button. `href` may be a {{placeholder}}. */
function button(label: string, href: string): string {
  return `
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:8px auto 0;">
                <tr>
                  <td align="center" bgcolor="${C.brand}" style="border-radius:8px;">
                    <a href="${href}" target="_blank" style="display:inline-block;padding:13px 26px;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:700;line-height:1;color:#ffffff;text-decoration:none;border-radius:8px;background:${C.brand};">${label}</a>
                  </td>
                </tr>
              </table>`;
}

/**
 * Wrap inner content in the shared layout: preheader, logo header, card body,
 * and footer. `contentHtml` may contain {{placeholders}} and CTA buttons.
 */
function baseLayout(opts: { title: string; preheader: string; contentHtml: string }): string {
  const { title, preheader, contentHtml } = opts;
  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <meta name="color-scheme" content="light only" />
  <meta name="supported-color-schemes" content="light" />
  <title>${title}</title>
</head>
<body style="margin:0;padding:0;background:${C.pageBg};-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
  <!-- Preheader (hidden inbox preview text) -->
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:${C.pageBg};opacity:0;">
    ${preheader}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;
  </div>

  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:${C.pageBg};">
    <tr>
      <td align="center" style="padding:28px 12px;">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="width:600px;max-width:600px;">

          <!-- Logo -->
          <tr>
            <td align="center" style="padding:4px 8px 18px;">
              <a href="{{appUrl}}" target="_blank" style="text-decoration:none;">
                <img src="{{logoUrl}}" width="148" height="36" alt="${BRAND.productName}" style="display:block;border:0;outline:none;text-decoration:none;height:auto;max-width:148px;" />
              </a>
            </td>
          </tr>

          <!-- Card -->
          <tr>
            <td style="background:${C.cardBg};border:1px solid ${C.border};border-radius:14px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td style="padding:32px 36px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.65;color:${C.text};">
${contentHtml}
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:22px 24px 6px;font-family:Arial,Helvetica,sans-serif;">
              <p style="margin:0 0 6px;font-size:12px;line-height:1.6;color:${C.muted};text-align:center;">
                ${BRAND.footerNotice}
              </p>
              <p style="margin:0;font-size:12px;line-height:1.6;color:${C.muted};text-align:center;">
                Need help? Contact us at <a href="mailto:{{supportEmail}}" style="color:${C.muted};text-decoration:underline;">{{supportEmail}}</a>.
              </p>
              <p style="margin:10px 0 0;font-size:12px;line-height:1.6;color:${C.muted};text-align:center;">
                &copy; ${BRAND.parentCompany} &middot; ${BRAND.productName} is a product of ${BRAND.parentCompany}.
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/* Small content building blocks (keep copy + spacing consistent) ----- */

const h1 = (text: string) =>
  `                    <h1 style="margin:0 0 18px;font-family:Arial,Helvetica,sans-serif;font-size:22px;line-height:1.3;font-weight:700;color:${C.heading};">${text}</h1>`;

const p = (text: string, extra = "") =>
  `                    <p style="margin:0 0 16px;${extra}">${text}</p>`;

/** Tinted callout box. variant: info | warn | danger */
function callout(variant: "info" | "warn" | "danger", html: string): string {
  const map = {
    info: { bg: C.infoBg, border: C.brand },
    warn: { bg: C.warnBg, border: C.warnBorder },
    danger: { bg: C.dangerBg, border: C.dangerBorder },
  }[variant];
  return `                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:4px 0 20px;">
                      <tr>
                        <td style="background:${map.bg};border-left:4px solid ${map.border};border-radius:8px;padding:14px 16px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6;color:${C.text};">${html}</td>
                      </tr>
                    </table>`;
}

/* ------------------------------------------------------------------ */
/* 1. Signup OTP                                                       */
/* ------------------------------------------------------------------ */

export const SIGNUP_OTP: EmailTemplate = {
  subject: "Your Office Ledger verification code",
  preheader: "Your verification code is {{otpCode}}. It expires in {{expiresInMinutes}} minutes.",
  html: baseLayout({
    title: "Verify your email",
    preheader: "Your verification code is {{otpCode}}. It expires in {{expiresInMinutes}} minutes.",
    contentHtml: `${h1("Verify your email")}
${p("Hi {{userName}},")}
${p("Use the verification code below to finish setting up your Office Ledger account.")}
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:6px 0 22px;">
                      <tr>
                        <td align="center" style="background:${C.infoBg};border:1px solid ${C.border};border-radius:12px;padding:22px 16px;">
                          <div style="font-family:Arial,Helvetica,sans-serif;font-size:34px;font-weight:700;letter-spacing:10px;color:${C.heading};">{{otpCode}}</div>
                        </td>
                      </tr>
                    </table>
${p(`This code expires in <strong>{{expiresInMinutes}} minutes</strong>.`)}
${p(`If you did not request this, you can ignore this email.`, `color:${C.muted};margin-bottom:0;`)}`,
  }),
  text: `Verify your email

Hi {{userName}},

Use this verification code to finish setting up your Office Ledger account:

{{otpCode}}

This code expires in {{expiresInMinutes}} minutes.

If you did not request this, you can ignore this email.

—
${BRAND.footerNotice}
Need help? Contact {{supportEmail}}.`,
};

/* ------------------------------------------------------------------ */
/* 2. Welcome / Onboarding                                             */
/* ------------------------------------------------------------------ */

export const WELCOME: EmailTemplate = {
  subject: "Welcome to Office Ledger",
  preheader: "Your account is ready. Create or join a workspace to get started.",
  html: baseLayout({
    title: "Welcome to Office Ledger",
    preheader: "Your account is ready. Create or join a workspace to get started.",
    contentHtml: `${h1("Welcome to Office Ledger")}
${p("Hi {{userName}},")}
${p("Your account is ready. Office Ledger helps your team manage attendance, managers, billing, and day-to-day company operations in one place.")}
${p("To get started, you can <strong>create a new workspace</strong> for your company, or <strong>join an existing one</strong> if a colleague has invited you.")}
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:8px 0 18px;">
                      <tr><td align="center">
${button("Open Office Ledger", "{{appUrl}}")}
                      </td></tr>
                    </table>
${p("We're glad to have you on board.", `color:${C.muted};margin-bottom:0;`)}`,
  }),
  text: `Welcome to Office Ledger

Hi {{userName}},

Your account is ready. Office Ledger helps your team manage attendance, managers, billing, and day-to-day company operations in one place.

To get started, you can create a new workspace for your company, or join an existing one if a colleague has invited you.

Open Office Ledger: {{appUrl}}

We're glad to have you on board.

—
${BRAND.footerNotice}
Need help? Contact {{supportEmail}}.`,
};

/* ------------------------------------------------------------------ */
/* 3. Payment Receipt                                                  */
/* ------------------------------------------------------------------ */

function receiptRow(label: string, value: string, last = false): string {
  const border = last ? "" : `border-bottom:1px solid ${C.rowBorder};`;
  return `                        <tr>
                          <td style="padding:11px 0;${border}font-family:Arial,Helvetica,sans-serif;font-size:14px;color:${C.muted};">${label}</td>
                          <td align="right" style="padding:11px 0;${border}font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:700;color:${C.heading};">${value}</td>
                        </tr>`;
}

export const PAYMENT_RECEIPT: EmailTemplate = {
  subject: "Your Office Ledger payment receipt — {{transactionId}}",
  preheader: "Receipt for {{organizationName}}: {{currency}} {{amount}} for {{planName}}.",
  html: baseLayout({
    title: "Payment receipt",
    preheader: "Receipt for {{organizationName}}: {{currency}} {{amount}} for {{planName}}.",
    contentHtml: `${h1("Payment receipt")}
${p("Hi {{userName}},")}
${p("Thank you. We've received your payment for <strong>{{organizationName}}</strong>. Here's a summary for your records.")}
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:4px 0 22px;border:1px solid ${C.border};border-radius:12px;">
                      <tr><td style="padding:6px 18px;">
                        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
${receiptRow("Plan", "{{planName}}")}
${receiptRow("Amount", "{{currency}} {{amount}}")}
${receiptRow("Transaction ID", "{{transactionId}}")}
${receiptRow("Paid on", "{{paidAt}}")}
${receiptRow("Subscription valid until", "{{currentPeriodEnd}}", true)}
                        </table>
                      </td></tr>
                    </table>
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 18px;">
                      <tr><td align="center">
${button("View billing", "{{billingUrl}}")}
                      </td></tr>
                    </table>
${p("No action is needed — this email confirms your payment.", `color:${C.muted};margin-bottom:0;`)}`,
  }),
  text: `Payment receipt

Hi {{userName}},

Thank you. We've received your payment for {{organizationName}}. Here's a summary for your records.

Plan:                     {{planName}}
Amount:                   {{currency}} {{amount}}
Transaction ID:           {{transactionId}}
Paid on:                  {{paidAt}}
Subscription valid until: {{currentPeriodEnd}}

View billing: {{billingUrl}}

No action is needed — this email confirms your payment.

—
${BRAND.footerNotice}
Need help? Contact {{supportEmail}}.`,
};

/* ------------------------------------------------------------------ */
/* 4. Subscription ends in 3 days                                     */
/* ------------------------------------------------------------------ */

export const SUBSCRIPTION_ENDS_IN_3_DAYS: EmailTemplate = {
  subject: "Your Office Ledger subscription ends in 3 days",
  preheader: "Renew {{organizationName}} before {{currentPeriodEnd}} to avoid interruption.",
  html: baseLayout({
    title: "Your subscription ends in 3 days",
    preheader: "Renew {{organizationName}} before {{currentPeriodEnd}} to avoid interruption.",
    contentHtml: `${h1("Your subscription ends in 3 days")}
${p("Hi {{userName}},")}
${p("The Office Ledger subscription for <strong>{{organizationName}}</strong> is set to end on <strong>{{currentPeriodEnd}}</strong>.")}
${callout("warn", `To keep things running smoothly, renew before the end date. If the subscription lapses, your company operations may be interrupted.`)}
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:6px 0 18px;">
                      <tr><td align="center">
${button("Renew subscription", "{{billingUrl}}")}
                      </td></tr>
                    </table>
${p("If you've already renewed, you can safely ignore this email.", `color:${C.muted};margin-bottom:0;`)}`,
  }),
  text: `Your subscription ends in 3 days

Hi {{userName}},

The Office Ledger subscription for {{organizationName}} is set to end on {{currentPeriodEnd}}.

To keep things running smoothly, renew before the end date. If the subscription lapses, your company operations may be interrupted.

Renew subscription: {{billingUrl}}

If you've already renewed, you can safely ignore this email.

—
${BRAND.footerNotice}
Need help? Contact {{supportEmail}}.`,
};

/* ------------------------------------------------------------------ */
/* 5. Subscription ends today                                          */
/* ------------------------------------------------------------------ */

export const SUBSCRIPTION_ENDS_TODAY: EmailTemplate = {
  subject: "Subscription ends today — {{graceDurationLabel}} grace period",
  preheader:
    "{{organizationName}} ends today. A {{graceDurationLabel}} grace period runs until {{graceEndsAt}}.",
  html: baseLayout({
    title: "Your subscription ends today",
    preheader:
      "{{organizationName}} ends today. A {{graceDurationLabel}} grace period runs until {{graceEndsAt}}.",
    contentHtml: `${h1("Your subscription ends today")}
${p("Hi {{userName}},")}
${p("The Office Ledger subscription for <strong>{{organizationName}}</strong> ends today, <strong>{{currentPeriodEnd}}</strong>.")}
${callout("warn", `To prevent any interruption, a <strong>{{graceDurationLabel}} grace period</strong> applies and runs until <strong>{{graceEndsAt}}</strong>. Please renew within this window to keep your company operations active.`)}
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:6px 0 18px;">
                      <tr><td align="center">
${button("Renew now", "{{billingUrl}}")}
                      </td></tr>
                    </table>
${p("If you've already renewed, no further action is needed.", `color:${C.muted};margin-bottom:0;`)}`,
  }),
  text: `Your subscription ends today

Hi {{userName}},

The Office Ledger subscription for {{organizationName}} ends today, {{currentPeriodEnd}}.

To prevent any interruption, a {{graceDurationLabel}} grace period applies and runs until {{graceEndsAt}}. Please renew within this window to keep your company operations active.

Renew now: {{billingUrl}}

If you've already renewed, no further action is needed.

—
${BRAND.footerNotice}
Need help? Contact {{supportEmail}}.`,
};

/* ------------------------------------------------------------------ */
/* 6. Grace period ended / service shut down                          */
/* ------------------------------------------------------------------ */

export const SERVICE_SHUTDOWN: EmailTemplate = {
  subject: "Office Ledger services for {{organizationName}} have been paused",
  preheader: "The grace period has ended. Renew to restore access for {{organizationName}}.",
  html: baseLayout({
    title: "Services have been paused",
    preheader: "The grace period has ended. Renew to restore access for {{organizationName}}.",
    contentHtml: `${h1("Services have been paused")}
${p("Hi {{userName}},")}
${p("The grace period for <strong>{{organizationName}}</strong> has now ended.")}
${callout("danger", `Company operation services for this workspace have been <strong>shut down until the subscription is renewed</strong>. Your data is safe and will be restored as soon as billing is up to date.`)}
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:6px 0 18px;">
                      <tr><td align="center">
${button("Restore access", "{{billingUrl}}")}
                      </td></tr>
                    </table>
${p(`If you believe this is a mistake, please contact our team at <a href="mailto:{{supportEmail}}" style="color:${C.brand};text-decoration:underline;">{{supportEmail}}</a> and we'll help right away.`, `color:${C.muted};margin-bottom:0;`)}`,
  }),
  text: `Services have been paused

Hi {{userName}},

The grace period for {{organizationName}} has now ended.

Company operation services for this workspace have been shut down until the subscription is renewed. Your data is safe and will be restored as soon as billing is up to date.

Restore access: {{billingUrl}}

If you believe this is a mistake, please contact our team at {{supportEmail}} and we'll help right away.

—
${BRAND.footerNotice}
Need help? Contact {{supportEmail}}.`,
};

/* ------------------------------------------------------------------ */
/* Registry                                                            */
/* ------------------------------------------------------------------ */

export const EMAIL_TEMPLATES = {
  signup_otp: SIGNUP_OTP,
  welcome: WELCOME,
  payment_receipt: PAYMENT_RECEIPT,
  subscription_ends_in_3_days: SUBSCRIPTION_ENDS_IN_3_DAYS,
  subscription_ends_today: SUBSCRIPTION_ENDS_TODAY,
  service_shutdown: SERVICE_SHUTDOWN,
} as const;

export type EmailTemplateKey = keyof typeof EMAIL_TEMPLATES;
