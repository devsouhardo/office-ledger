# Deploying on Vercel (and staying Dokploy-compatible)

This is a standard Next.js 16 app — it deploys on Vercel **zero-config**. No `vercel.json` or
`vercel.ts` is needed, and none should be added for crons (see below).

## Crons — nothing on Vercel

**Do not add a Vercel cron.** Scheduling is handled host-agnostically:

- **Subscription emails** → Supabase **pg_cron** POSTs `https://office-ledger.com/api/cron/subscription-emails`
  daily (bearer from Vault). It targets the domain, so it works whether the app is on Vercel or
  Dokploy. Adding a `vercel.json` cron for the same endpoint would **double-fire** it, and at a
  same-minute overlap could send a duplicate email (the day-granular idempotency only protects
  non-simultaneous fires).
- **Org-purge auth cleanup** → runs synchronously at purge time, plus an opportunistic retry from
  the superadmin dashboard wrapped in Next's `after()` (`superadmin.ts`) so it completes on Vercel
  serverless too. No cron.

➡️ Make sure **`office-ledger.com` is added as a custom domain on the Vercel project** so pg_cron's
requests reach the Vercel deployment.

## Environment variables (set all in the Vercel project → Production)

`NEXT_PUBLIC_*` are **inlined at build time**, so they must exist as Vercel env vars *before/at
build* (Vercel provides project env to the build automatically):

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `NEXT_PUBLIC_SITE_URL=https://office-ledger.com`  ← boot fails in prod if missing or localhost
- `NEXT_PUBLIC_SSLCOMMERZ_EASY_CHECKOUT_SCRIPT` (optional; derived from `SSLCOMMERZ_ENV` when unset)

Runtime-only:

- `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `EMAIL_OTP_SECRET`
- `SUPERADMIN_ACCESS_KEY`, `SUPERADMIN_LOGIN_PASSWORD`
- `SSLCOMMERZ_ENV` (`live` for real payments), `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD`,
  `SSLCOMMERZ_SANDBOX_BASE_URL`, `SSLCOMMERZ_LIVE_BASE_URL`
- `ZEPTOMAIL_URL`, `ZEPTOMAIL_TOKEN`, `ZEPTOMAIL_FROM_EMAIL`, `ZEPTOMAIL_FROM_NAME`

`src/instrumentation.ts` fails fast at boot if any required var is missing (or `NEXT_PUBLIC_SITE_URL`
is localhost), so set them all before the first deploy. `CRON_SECRET` must equal the value stored in
Supabase Vault (`cron_secret`).

## Notes

- **Analytics:** `@vercel/analytics` + `@vercel/speed-insights` were removed so the app stays clean on
  Dokploy (they beacon to Vercel-only endpoints). They work on Vercel — re-add only if you commit to
  Vercel as the primary host.
- Middleware (`src/proxy.ts`), `runtime = "nodejs"` API routes, and `next/image` all work on Vercel's
  default (Fluid) compute — no changes needed.

## Client IP / office-network geofence (`TRUSTED_PROXY_HOPS`)

The office-network geofence decides "is this request on the office WiFi" from the client IP, so
that IP must come from a header **our own infrastructure writes** — never one a browser can set.

- **On Vercel**: `x-vercel-forwarded-for` is stamped at the edge after any client-sent copy is
  discarded. Nothing to configure.
- **Self-hosted (Dokploy/Traefik)**: the rightmost entries of `X-Forwarded-For` are the ones our
  proxies appended. `TRUSTED_PROXY_HOPS` says how many proxies sit in front of the app, and the
  client IP is taken as the Nth entry from the right.
  - `1` (default) — a single ingress, i.e. the current Dokploy/Traefik setup.
  - `2` — one more proxy in front of it (Cloudflare, a load balancer, …).

Set it too high and the app **fails closed**: office check-in is refused with "the forwarded-for
chain is shorter than this deployment's trusted proxy count" rather than trusting a forgeable hop.
Set it too low and an employee can spoof the office IP from home, so err high, not low.

`cf-connecting-ip`, `true-client-ip`, `x-client-ip`, `x-real-ip` and `Forwarded` are still shown in
the owner's office-network diagnostics panel, but are never used to pick the IP — none of them is
authenticated on either target.
