# Office Ledger

**One record for who is present, who is out, what is owed, and what needs a decision today.**

Office Ledger is a multi-tenant SaaS for office operations: attendance, leave, tasks,
meetings, notices, complaints, and the manager review queue that sits on top of all of it.
Every state change lands in an audit log, so the record holds up months later.

Built on Next.js 16 (App Router, React 19) and Supabase (Auth + Postgres + RLS), with
SSLCommerz for subscription billing and ZeptoMail for transactional email.

## Contents

- [Setup](#setup) — [Prerequisites](#prerequisites) · [Install](#1-install) · [Database](#2-database) · [Secrets](#3-secrets) · [Run](#4-run)
- [Who uses it](#who-uses-it) — the three roles and where they live
- [What it does](#what-it-does) — feature map and [screens by role](#screens-by-role)
- [Architecture](#architecture) — request path, identity chain, [core data model](#core-data-model)
- [How it works](#how-it-works) — [onboarding](#onboarding) · [attendance](#a-day-of-attendance) · [performance index](#performance-index) · [EOD](#eod-summary) · [billing](#billing-lifecycle)
- [Environment variables](#environment-variables) — the required set, [changing a secret](#changing-or-adding-a-secret)
- [Deployment](#deployment) — [Dokploy](#copying-secrets-into-dokploy) · [scheduled jobs](#scheduled-jobs)
- [Checks](#checks) — lint, typecheck, unit, e2e
- [Repo layout](#repo-layout) — where the code lives

---

## Setup

### Prerequisites

- Node 20+
- pnpm 10 (via corepack)
- A Supabase project
- Doppler CLI ([install](https://docs.doppler.com/docs/install-cli)) — or a local `.env.local`

### 1. Install

```bash
corepack enable
corepack prepare pnpm@10.0.0 --activate
pnpm install
```

### 2. Database

`supabase/schema.sql` builds the whole database in one run — tables, functions, RLS,
grants, the cron job, and the `billing_plans` seed. Point it at an empty Supabase project:

```bash
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/schema.sql
```

Do **not** replay `supabase/migrations/` on top of it. They are kept as history and are
already baked into `schema.sql`; replaying them fails. Read `supabase/README.md` before
regenerating `schema.sql` or touching grants — a careless `pg_dump` opens
`purge_organization` to anon.

The schema contract the app codes against is in
[`docs/actual-supabase-schema-contract.md`](docs/actual-supabase-schema-contract.md).

### 3. Secrets

Secrets live in Doppler, project `office-ledger`. `doppler.yaml` in the repo root pins the
project and config, so `doppler setup` needs no arguments and no prompts.

```bash
doppler login
doppler setup
doppler secrets --only-names   # confirm it worked
```

That scopes this directory to `office-ledger` / `dev`. Three configs exist:

| Config | Use |
| --- | --- |
| `dev` | local development |
| `stg` | staging |
| `prd` | production |

<details>
<summary><b>Without Doppler</b></summary>

Copy `.env.example` to `.env.local` and fill it in. Next.js loads `.env.local`
automatically, so every command below works without the `doppler run` prefix.

```env
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

The service role key must stay server-only. Do not expose it in browser code.

With both Doppler and `.env.local` in play, Doppler wins: Next.js only fills in variables
that are not already set in the environment, so `doppler run` values take precedence and
`.env.local` supplies whatever Doppler does not have.
</details>

### 4. Run

```bash
doppler run -- pnpm dev
```

The app starts on http://localhost:3000. Anything needing secrets takes the same prefix:

```bash
doppler run -- pnpm build
doppler run -- pnpm start
doppler run -- pnpm test:e2e
```

Sign up, then **Create organization** on `/setup-office` — that makes you owner and manager
of a fresh workspace with its own invite code. Everything below explains what you are
looking at.

---

## Who uses it

| | Employee | Manager / Owner | Superadmin |
| --- | --- | --- | --- |
| Daily job | Check in, check out, file requests, write EOD | Clear the decision queue, watch the floor | Operate the platform |
| Lives on | Phone, a few times a day | Desktop, all day | Admin console |
| Sees | Only their own record | Their whole location | Every organization |

Three roles, enforced in two places: `src/proxy.ts` gates the pages, and
`src/server/services/supabase-domain.ts` re-checks on every API call. The middleware is
a convenience, not the security boundary.

```mermaid
flowchart LR
  E["Employee<br/>submits"] -->|check-in, leave,<br/>half-day, complaint,<br/>EOD, tasks| Q(["Manager Inbox<br/>decisions · reviews · exceptions"])
  Q -->|approve / reject| R[("The record<br/>attendance · requests<br/>audit_logs")]
  M["Manager / Owner<br/>decides"] --> Q
  R --> P["Performance Index<br/>Daily Tracker · EOD · Master chart"]
  P --> M
  S["Superadmin<br/>operates"] -.->|provision, suspend,<br/>purge, billing overrides| R

  style Q fill:#E6E6FA,stroke:#8661C1,color:#0A1F3D
  style R fill:#0A1F3D,color:#fff
  style P fill:#4B86E4,color:#fff
```

---

## What it does

<table>
<tr><td width="33%" valign="top">

**Attendance**

Check-in / check-out in the office timezone. Off-network check-ins are flagged
`remote` and queued for approval. Late arrivals and missing checkouts open their own
review lanes. Check-ins are idempotent.

</td><td width="33%" valign="top">

**Requests**

Leave and half-day requests with approve / reject / cancel. Holiday calendar plus
holiday *change* requests, so the calendar itself is reviewable.

</td><td width="33%" valign="top">

**Work**

Taskboard with priorities, meetings, announcements scoped by audience and department,
and complaints.

</td></tr>
<tr><td valign="top">

**Manager Inbox**

Three tabs — Decisions, Reviews, Exceptions — with multi-select bulk review. Actions
write through to the source record, never to a shadow copy.

</td><td valign="top">

**Reporting**

Performance Index (attendance + productivity), Daily Tracker, employee master chart,
and an EOD summary that locks itself at office end time.

</td><td valign="top">

**Platform**

Per-organization subscriptions with grace periods and lifecycle emails, a superadmin
console, and hard organization purge with auth cleanup.

</td></tr>
</table>

### Screens by role

| Route | Who | What |
| --- | --- | --- |
| `/employee-dashboard` | Employee | Today's status, check-in, open requests |
| `/attendance` · `/leave-requests` · `/taskboard` | All | Own records and submissions |
| `/calendar` · `/notices` · `/complaints` · `/notifications` | All | Shared workspace |
| `/manager-dashboard` | Manager | Coverage, worked rate, invite code, daily brief |
| `/inbox` | Manager | The decision queue |
| `/attendance-tracker` · `/daily-tracker` | Manager | Live floor view, filterable |
| `/performance-index` · `/employee-masterchart` · `/eod-summary` | Manager | Reporting |
| `/employees` · `/people` · `/settings` | Manager | Roster, roles, office config |
| `/billing` | Owner | Subscription and payment history |
| `/superadmin` | Superadmin | Organizations, provisioning, billing actions |

Employees hitting a manager route are redirected to `/employee-dashboard`; the list
lives in `employeeBlocked` in `src/proxy.ts`.

---

## Architecture

```mermaid
flowchart TB
  subgraph Browser
    UI["React 19 · Tailwind 4<br/>Radix · Recharts"]
  end

  subgraph "Next.js 16 (Node runtime)"
    PX["src/proxy.ts<br/>session refresh + role redirects"]
    API["/api/* route handlers<br/>thin wrappers"]
    DOM["supabase-domain.ts<br/>business rules + audit"]
    BILL["billing.ts · superadmin.ts<br/>office-network.ts"]
  end

  subgraph Supabase
    AUTH["Auth<br/>email+password, Google OAuth"]
    PG[("Postgres<br/>RLS · SQL functions · pg_cron")]
  end

  EXT1["SSLCommerz"]
  EXT2["ZeptoMail"]

  UI --> PX --> API --> DOM --> PG
  DOM --> BILL --> EXT1
  DOM --> EXT2
  UI -.->|anon key| AUTH
  PX --> AUTH
  PG -->|pg_cron + pg_net<br/>hourly| API

  style DOM fill:#0A1F3D,color:#fff
  style PG fill:#4B86E4,color:#fff
```

Two Supabase clients, deliberately: the browser gets the **anon key** and is bound by RLS;
server code uses the **service role key** inside `src/server/` only, after
`auth-context.ts` has resolved who the caller is. The service role key must never reach
client code.

**Identity chain** — four hops, and mixing up the last two is the classic bug:

```text
auth.users.id → app_users.auth_user_id → app_users.id → memberships.user_id → memberships.id
```

Almost everything organization-scoped keys off `memberships.id`, not the user id.
Normal users have `system_role = null`; `superadmin` is the only enum value.

### Core data model

```mermaid
erDiagram
  organizations ||--o{ locations : has
  organizations ||--o{ memberships : has
  organizations ||--|| organization_subscriptions : billed_by
  locations ||--o{ memberships : "invite_code joins"
  app_users ||--o{ memberships : identity
  memberships ||--o{ attendance_records : logs
  memberships ||--o{ leave_requests : files
  memberships ||--o{ half_day_requests : files
  memberships ||--o{ tasks : assigned
  memberships ||--o{ complaints : raises
  memberships ||--o{ notifications : receives
  locations ||--o{ office_holidays : defines
  locations ||--o{ announcements : posts
  locations ||--o{ meetings : schedules
  locations ||--o{ eod_summaries : snapshots
  memberships ||--o{ audit_logs : "actor of"
  memberships ||--o{ record_corrections : "corrected by owner"
  organization_subscriptions ||--o{ payment_transactions : pays
```

An organization has locations; a **location** is the real operating unit — the invite
code, the timezone, the office hours, the holiday calendar and the allowed networks all
hang off it.

---

## How it works

### Onboarding

```mermaid
flowchart TD
  A["Sign up<br/>email + OTP, or Google"] --> B{"Profile complete?<br/>name + phone"}
  B -->|no| C["/complete-profile"] --> D
  B -->|yes| D{"Active membership?"}
  D -->|no| E["/setup-office"]
  E --> F["Create organization<br/>→ owner + manager"]
  E --> G["Join with invite code<br/>→ status: pending"]
  G --> H["Manager approves<br/>→ status: active"]
  F --> I["/manager-dashboard"]
  H --> J["/employee-dashboard"]
  D -->|yes| K{"Role?"}
  K -->|manager| I
  K -->|employee| J
  K -->|superadmin| L["/superadmin"]

  style F fill:#E6E6FA,color:#0A1F3D
  style G fill:#E6E6FA,color:#0A1F3D
```

Membership status walks `pending → active`, with `rejected` and `deactivated` as
terminal states. A DB constraint enforces that `active` implies an `approved_at`, and
that only a manager can be `is_owner`.

**First-day grace:** the first valid working day on or after `approved_at` counts as
present with full credit if there is *any* non-rejected attendance record, and lateness
that day is not penalized. No check-in at all still means absent. Raw records are never
rewritten — the resolver exposes `first_day_grace` in the daily detail JSON.

### A day of attendance

```mermaid
sequenceDiagram
  participant E as Employee
  participant API as /api/attendance
  participant NET as office-network.ts
  participant DB as Postgres

  E->>API: POST check-in
  API->>NET: resolve request IP
  NET-->>API: on allowed network?
  alt off-network
    API->>DB: remote_approval_status = pending
  else on-network
    API->>DB: remote_approval_status = not_required
  end
  Note over API,DB: late computed in the office timezone<br/>re-POST is idempotent
  E->>API: POST check-out
  Note over DB: no check-out by end of day →<br/>missing_checkout_status = pending
  DB-->>API: exceptions surface in Manager Inbox
```

Three independent review lanes on one attendance row —
`remote_approval_status`, `late_review_status`, `missing_checkout_status` — each
`not_required → pending → resolved`. A manager can clear one without touching the others.

### Performance Index

Computed in SQL (`get_performance_index`), so the app and the EOD snapshot cannot drift.
Full formulas in [`docs/performance-index-formulas.txt`](docs/performance-index-formulas.txt).

```text
effectiveExpectedDays  = expectedWorkingDays − approvedLeave
latePenalty            = floor(penalizedLateCount / 3)
displayedWorkedDays    = workedDays − latePenalty − noShowCount

attendancePercentage   = displayedWorkedDays / effectiveExpectedDays × 100
productivityIndex      = totalTrackedHours / (effectiveExpectedDays × dailyOfficeHours) × 100

performanceIndex       = (attendancePercentage + productivityIndex) / 2
```

Present = 1, late-but-present = 1, half-day = 0.5. A no-show costs an extra −1 on top of
the unapproved-leave penalty. Owners can file a **correction** for a past date — one per
member per date, reason required, before/after JSON stored in `record_corrections` with an
`audit_logs` entry. Raw attendance is preserved.

### EOD summary

Live until office end time, then locked automatically by the SQL function — there is no
manual finalize button. The manager note can only be saved before lock; the locked
snapshot is preserved and post-lock corrections are shown separately.

### Billing lifecycle

```mermaid
stateDiagram-v2
  [*] --> new_workspace
  new_workspace --> active: SSLCommerz payment, IPN verified
  active --> reminder: 3 days before period end
  reminder --> ended: period end reached
  ended --> grace: 3-day grace, workspace still usable
  grace --> suspended: grace expired, shutdown email
  grace --> active: payment
  suspended --> active: payment
  active --> cancelled: owner or superadmin

  note right of reminder
    Each transition sends one
    lifecycle email, keyed by
    billing period so hourly
    cron runs cannot resend it.
  end note

  note right of suspended
    A superadmin suspension
    survives the customer paying.
  end note
```

Plans are seeded in `billing_plans` (`workspace_monthly` ৳1000, `workspace_15_days` ৳500,
plus a 5-minute test plan, inactive). Grace and reminder windows are per-plan columns, not
constants. Payment callbacks arrive at `/api/billing/sslcommerz/{success,fail,cancel,ipn}`;
the IPN is signature-verified (`sslcommerz-signature.ts`) and is the authority — the
browser redirect is not trusted on its own.

---

## Environment variables

`src/instrumentation.ts` validates the required set once at server startup and throws in
production when anything is missing. That list is the authoritative one:

```text
NEXT_PUBLIC_SUPABASE_URL      SUPERADMIN_ACCESS_KEY
NEXT_PUBLIC_SUPABASE_ANON_KEY SUPERADMIN_LOGIN_PASSWORD
NEXT_PUBLIC_SITE_URL          SSLCOMMERZ_STORE_ID
SUPABASE_SERVICE_ROLE_KEY     SSLCOMMERZ_STORE_PASSWORD
CRON_SECRET                   ZEPTOMAIL_TOKEN
                              ZEPTOMAIL_FROM_EMAIL
```

A production `NEXT_PUBLIC_SITE_URL` pointing at localhost is rejected too — it is baked
into every email link, receipt logo, and billing redirect.

### Changing or adding a secret

Edit it in Doppler, never in your local `.env.local`. A local file is yours alone, so a
change there reaches nobody else and silently drifts from what everyone else runs.

```bash
doppler open dashboard          # browser, easiest for a quick edit
doppler secrets set SOME_KEY 'value'
doppler secrets get SOME_KEY --plain
doppler secrets delete SOME_KEY
```

For a value containing newlines, pipe it in rather than quoting it:

```bash
printf 'line one\nline two\n' | doppler secrets set SOME_KEY
```

After changing an existing secret:

1. Restart your dev server. `doppler run` reads secrets once when the process starts, so a
   running server keeps the old value.
2. Tell anyone else running the app to restart theirs. There is nothing to pull, no file
   changed in git.
3. Update production separately (below).

Adding a **brand new** variable needs three more things, and skipping any of them breaks
somebody:

1. `.env.example` — add the key with an empty value, so the no-Doppler path stays usable.
2. `src/instrumentation.ts` — add it to `required` if the app cannot run without it. That
   list is what makes a bad production deploy fail at boot instead of at 3am.
3. Dokploy — add it to the app's environment and redeploy. Production does not read
   Doppler yet, so a secret that exists only in Doppler is missing in production.

---

## Deployment

Production runs on Railpack/Dokploy and reads its own copy of the environment, not Doppler.
Dokploy gained native Doppler support in
[PR #5037](https://github.com/Dokploy/dokploy/pull/5037), merged to `canary` on 2026-08-10
but not in a release yet. Once it ships, the Dokploy entries become
`${{vault.<provider>.<SECRET_NAME>}}` refs and Doppler becomes the only source of truth.

### Copying secrets into Dokploy

Until that lands, production is updated by hand. Pull the whole set straight to the
clipboard so the values never appear on screen or in shell history:

```bash
doppler secrets download --no-file --format env --config prd | grep -v '^DOPPLER_' | wl-copy
```

Paste into Dokploy → the app's Environment tab → save and redeploy. The `grep` drops
Doppler's own `DOPPLER_PROJECT` / `DOPPLER_CONFIG` / `DOPPLER_ENVIRONMENT` metadata, which
the app does not use. Dokploy parses this with `dotenv`, so quoted values with spaces
survive intact.

Pull from `prd`, not `dev`. They may happen to hold the same values today, but the moment
`dev` points at localhost a copy from `dev` ships a broken production config with no error.

### Scheduled jobs

No Vercel cron — `vercel.json` is not read here. See
[`docs/scheduled-jobs.md`](docs/scheduled-jobs.md).

- **Subscription lifecycle emails** — Supabase `pg_cron` + `pg_net` POST hourly to
  `/api/cron/subscription-emails` with a `CRON_SECRET` bearer read from Supabase Vault
  (secret `cron_secret`). A per-billing-period idempotency key stops hourly runs from
  resending the same event. A 5-minute observer logs pg_net status codes into `cron_health`,
  and an hourly health job fails visibly when no 2xx has arrived for two hours.
  **The deployed app's `CRON_SECRET` must equal the Vault value** or nothing sends.
- **Purge auth cleanup** — needs no scheduler. Org purge is synchronous; the only retry
  work runs opportunistically from the superadmin dashboard.
  `/api/cron/purge-cleanup` remains as an optional manual trigger.

---

## Checks

```bash
pnpm lint        # biome
pnpm typecheck   # tsc --noEmit
pnpm test        # node:test via tsx, tests/*.test.mts
doppler run -- pnpm build
doppler run -- pnpm test:e2e   # playwright, e2e/*.spec.ts
```

Only `build` and `test:e2e` need secrets. `NEXT_PUBLIC_*` values are inlined into the
client bundle at build time, so the *build* environment must carry them, not just the
running server.

The unit tests cover the parts that are expensive to get wrong: billing activation and
timezone handling, SSLCommerz signatures, subscription lifecycle, performance index,
purge rules and tokens, request-IP trust, rate limiting, and SQL migration regressions.
E2E specs walk the real flows end to end — signup, org creation, join, attendance, leave,
billing lock, role matrix. See [`docs/e2e-testing.md`](docs/e2e-testing.md).

---

## Repo layout

```text
src/
  proxy.ts                      route protection + role redirects (Next middleware)
  instrumentation.ts            env validation at server boot
  app/
    (auth)/                     login, register, complete-profile
    (dashboard)/                every authenticated screen
    api/                        thin route handlers → server services
  server/services/
    supabase-domain.ts          most business rules live here
    billing.ts                  SSLCommerz checkout, IPN, subscription state
    superadmin.ts               platform console, provisioning, purge
    office-network.ts           allowed-network / remote check-in resolution
    auth-context.ts             resolves caller → app_user + membership + role
    email/                      ZeptoMail templates, delivery, workflows
  components/                   UI (Radix + Tailwind)
supabase/
  schema.sql                    the whole database, one file
  migrations/                   history only — do not replay
docs/                           schema contract, formulas, RLS, scheduled jobs
tests/  e2e/                    node:test units, Playwright specs
```

The app does not use NextAuth or Mongoose for runtime behavior; earlier docs mentioning
them are stale. `supabase-domain.ts` is the center of gravity — start there.
