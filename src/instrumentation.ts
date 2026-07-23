// Runs once at server startup. Validates that the environment is fully configured
// so a misconfigured production deploy fails fast at boot instead of surfacing as
// mid-request 500s or silent localhost fallbacks.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return

  // Required in production. Each of these has no safe fallback: a missing value
  // either breaks a core flow (Supabase, billing, email, cron) or ships wrong
  // config (NEXT_PUBLIC_SITE_URL falling back to http://localhost:3000).
  const required = [
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
    "NEXT_PUBLIC_SITE_URL",
    "CRON_SECRET",
    "SUPERADMIN_ACCESS_KEY",
    "SUPERADMIN_LOGIN_PASSWORD",
    "SSLCOMMERZ_STORE_ID",
    "SSLCOMMERZ_STORE_PASSWORD",
    "ZEPTOMAIL_TOKEN",
    "ZEPTOMAIL_FROM_EMAIL",
  ]

  const missing = required.filter((key) => !process.env[key]?.trim())
  if (missing.length === 0) return

  const message = `Missing required environment variables: ${missing.join(", ")}`
  if (process.env.NODE_ENV === "production") throw new Error(message)
  console.warn(`[env] ${message}`)
}
