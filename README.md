# Office Ledger App

This app is the clean Supabase version of Office Ledger.

It is aligned to the real database schema that already exists in your Supabase project.

## What is included

- Supabase Auth login with email/password and Google OAuth
- Supabase OAuth callback handling
- Complete profile flow for Google or incomplete users
- Supabase-backed app session endpoint
- Supabase-backed route protection through `src/proxy.ts`
- Organization setup flow
- Invite-code join flow
- Membership approval, rejection, profile updates, promotion, demotion, owner access, and deactivation
- Attendance check-in, checkout, remote review, late review, and missing checkout review endpoints
- Leave and half-day requests with review endpoints
- Holiday calendar and holiday change request endpoints
- Tasks, meetings, announcements, complaints, notifications, manager inbox, audit log, EOD, and Performance Index endpoints
- pnpm setup with no npm lockfile

## Environment variables

Secrets live in Doppler, project `office-ledger`. `doppler.yaml` in the repo root pins the
project and config, so `doppler setup` needs no arguments and no prompts.

Install the CLI first if you do not have it ([docs](https://docs.doppler.com/docs/install-cli)),
then:

```bash
doppler login
doppler setup
```

That scopes this directory to `office-ledger` / `dev`. Confirm it worked:

```bash
doppler secrets --only-names
```

The Doppler project has three configs. `dev` is the one this repo is pinned to.

| Config | Use |
| --- | --- |
| `dev` | local development |
| `stg` | staging |
| `prd` | production |

Production currently reads its own copy of these values from Dokploy, not from Doppler.
Dokploy gained native Doppler support in [PR #5037](https://github.com/Dokploy/dokploy/pull/5037),
merged to `canary` on 2026-08-10 but not in a release yet. Once it ships, the Dokploy env
entries become `${{vault.<provider>.<SECRET_NAME>}}` refs and Doppler becomes the only source
of truth.

### Copying secrets into Dokploy

Until that lands, production is updated by hand. Pull the whole set straight to the
clipboard so the values never appear on screen or in shell history:

```bash
doppler secrets download --no-file --format env --config prd | grep -v '^DOPPLER_' | wl-copy
```

Paste into Dokploy, the app's Environment tab, then save and redeploy. The `grep`
drops Doppler's own `DOPPLER_PROJECT` / `DOPPLER_CONFIG` / `DOPPLER_ENVIRONMENT`
metadata, which the app does not use. Dokploy parses this with `dotenv`, so quoted
values with spaces in them survive intact.

Pull from `prd`, not `dev`. They may happen to hold the same values today, but the
moment `dev` points at localhost a copy from `dev` ships a broken production config
with no error.

### Changing or adding a secret

Edit it in Doppler, never in your local `.env.local`. A local file is yours alone, so
a change there reaches nobody else and silently drifts from what everyone else runs.

Either place works and both write to the same config:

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

1. Restart your dev server. `doppler run` reads secrets once when the process starts,
   so a running server keeps the old value.
2. Tell anyone else running the app to restart theirs. There is nothing to pull, no
   file changed in git.
3. Update production separately, see step 3 below.

Adding a brand new variable needs three more things, and skipping any of them breaks
somebody:

1. `.env.example` — add the key with an empty value, so the no-Doppler path stays usable.
2. `src/instrumentation.ts` — add it to `required` if the app cannot run without it.
   That list is what makes a bad production deploy fail at boot instead of at 3am.
3. Dokploy — add it to the app's environment and redeploy. Production does not read
   Doppler yet, so a secret that exists only in Doppler is missing in production.

### Without Doppler

Copy `.env.example` to `.env.local` and fill in the values. Next.js loads `.env.local`
automatically, so every command below works without the `doppler run` prefix.

```env
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

The service role key must stay server-only. Do not expose it in browser code.

## Setup with pnpm

```bash
corepack enable
corepack prepare pnpm@10.0.0 --activate
pnpm install
```

## Running

```bash
doppler run -- pnpm dev
```

The app starts on http://localhost:3000. Anything needing secrets takes the same prefix:

```bash
doppler run -- pnpm build
doppler run -- pnpm start
doppler run -- pnpm test:e2e
```

With both Doppler and `.env.local` in play, Doppler wins. Next.js only fills in variables
that are not already set in the environment, so `doppler run` values take precedence and
`.env.local` supplies whatever Doppler does not have.

## Database warning

Do not apply the old generated migration from earlier zip files.

This project expects your existing Supabase schema with this identity chain:

```text
auth.users.id -> app_users.auth_user_id -> app_users.id -> memberships.user_id -> memberships.id
```

Normal users have `system_role = null`. The only enum value for `system_role` is `superadmin`.

See `docs/actual-supabase-schema-contract.md` for the schema contract used by the app.

## Useful checks

```bash
pnpm lint
pnpm typecheck
pnpm test
doppler run -- pnpm build
```

Only `build` needs secrets. `NEXT_PUBLIC_*` values are inlined into the client bundle at
build time, so the build environment must carry them, not just the running server.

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

A production `NEXT_PUBLIC_SITE_URL` pointing at localhost is rejected too.

## Current implementation note

The app does not use NextAuth or Mongoose for runtime behavior. Most business rules are enforced in:

```text
src/server/services/supabase-domain.ts
```

That service uses the Supabase service role only inside server-side code.
