import { SendMailClient } from "zeptomail";

type Recipient = {
  email: string;
  name?: string | null;
};

export type SendTransactionalEmailInput = {
  to: Recipient;
  subject: string;
  html: string;
  text?: string;
};

let cachedClient: SendMailClient | null = null;

function requiredEnv(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required for transactional email.`);
  return value;
}

function client() {
  if (cachedClient) return cachedClient;
  cachedClient = new SendMailClient({
    url: requiredEnv("ZEPTOMAIL_URL"),
    token: requiredEnv("ZEPTOMAIL_TOKEN"),
  });
  return cachedClient;
}

export function isTransactionalEmailConfigured() {
  return Boolean(
    process.env.ZEPTOMAIL_URL?.trim() &&
      process.env.ZEPTOMAIL_TOKEN?.trim() &&
      process.env.ZEPTOMAIL_FROM_EMAIL?.trim(),
  );
}

export async function sendTransactionalEmail(input: SendTransactionalEmailInput) {
  // For local/e2e runs: exercise the full email pipeline without calling the
  // provider (or burning credits). Never set in production.
  if (process.env.EMAIL_DRY_RUN === "1") {
    console.log(`[email dry-run] to=${input.to.email} subject="${input.subject}"`);
    return { dryRun: true };
  }
  const fromAddress = requiredEnv("ZEPTOMAIL_FROM_EMAIL");
  const fromName = process.env.ZEPTOMAIL_FROM_NAME?.trim() || "LedgerCross";
  const recipientName = input.to.name?.trim() || input.to.email;

  return client().sendMail({
    from: {
      address: fromAddress,
      name: fromName,
    },
    to: [
      {
        email_address: {
          address: input.to.email,
          name: recipientName,
        },
      },
    ],
    subject: input.subject,
    htmlbody: input.html,
    textbody: input.text,
  } as any);
}
