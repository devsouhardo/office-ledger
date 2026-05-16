# Supabase Migration Status

## Current state

This repository has been cleaned for the real Office Ledger Supabase schema.

The old generated schema assumptions were removed from the runtime code. The app now uses the actual identity chain:

```text
auth.users.id -> app_users.auth_user_id -> app_users.id -> memberships.user_id -> memberships.id
```

The app is structured around:

- Supabase browser, server, admin, and middleware clients
- Supabase-backed session endpoint
- Supabase-backed route protection in `src/proxy.ts`
- Server-side business service layer in `src/server/services/supabase-domain.ts`
- Existing Supabase database schema already applied in the project
- pnpm package management

## Implemented in this clean pass

- Removed npm lockfile from the project
- Added `packageManager: pnpm@10.0.0`
- Corrected profile lookup to use `app_users.auth_user_id`
- Corrected membership lookup and writes to use `memberships.user_id`
- Corrected invite code handling to use `locations.invite_code`
- Corrected organization creation to use `organizations.created_by_user_id`
- Corrected location fields to use `remote_work_allowed`
- Corrected leave and half-day fields to use `requester_membership_id`, `requested_day_count`, and `half`
- Corrected holiday request fields to use `requested_date`, `requested_title`, and `requested_note`
- Corrected audit logs to use `actor_user_id`, `before_payload`, `after_payload`, and `reason`
- Corrected enum values for late review, missing checkout, task status, and complaint category writes
- Routed EOD and Performance Index through service-role server RPC calls
- Removed the old wrong SQL migration file to prevent accidental schema damage

## Runtime strategy

The browser client handles Supabase Auth and safe client-side session behavior.

The server service layer handles most business writes using the service role key. This matches the current RLS policy setup, where direct authenticated writes are intentionally limited.

## Important validation note

I could only run static TypeScript parsing checks inside this container because dependencies are not installed here. After you download this version, run:

```bash
pnpm install
pnpm typecheck
pnpm lint
pnpm dev
```

Then test these flows first:

1. Google login to complete profile
2. Email/password login with `owner@test.com`
3. Setup office for a new user
4. Join by invite code
5. Owner dashboard to employees
6. Attendance check-in and checkout
7. Performance Index
8. EOD Summary

## Known limitation

The plan mentions future Postgres business-rule functions. This app currently implements most business workflows in the server service layer. The SQL reporting functions are still used for Performance Index and EOD.
