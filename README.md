# Office Ledger App.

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

Copy `.env.example` to `.env.local` and fill the Supabase values:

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
pnpm dev
```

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
pnpm build
```

## Current implementation note

The app does not use NextAuth or Mongoose for runtime behavior. Most business rules are enforced in:

```text
src/server/services/supabase-domain.ts
```

That service uses the Supabase service role only inside server-side code.
