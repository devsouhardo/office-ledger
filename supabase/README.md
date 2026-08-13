# Supabase database

## Fresh setup

`schema.sql` builds the entire database in one run. Point it at an empty Supabase project:

```bash
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/schema.sql
```

Or paste it into the Supabase SQL editor — it contains no psql meta-commands.

It creates the enum types, all 29 tables, constraints, indexes, the 30 functions, triggers, RLS policies, grants, realtime publication membership, the `pg_cron` job, and seeds `billing_plans`.

Two things it cannot do, both listed in the footer of the file:

1. Store the cron bearer in Supabase Vault (`vault.create_secret(...)` with your `CRON_SECRET`). Until that exists the daily subscription-email job runs and safely does nothing.
2. Set the app's env vars — see `.env.example`.

It assumes a Supabase project: the `auth`, `vault`, and `cron` schemas and the `anon` / `authenticated` / `service_role` roles must already exist, and `app_users.auth_user_id` carries a foreign key to `auth.users`.

`schema.sql` is not idempotent. It builds an empty database once; it is not a migration.

## migrations/

Kept as history and as the written record of *why* things are the way they are — `202607270001` on RPC privileges is worth reading before touching grants. **Do not replay them on top of `schema.sql`**; everything in them is already baked in.

New schema changes still go in as a new migration file, applied to the project. Regenerate `schema.sql` afterwards:

```bash
pg_dump --schema-only --no-owner --schema=public "$SUPABASE_DB_URL" > /tmp/live-public.sql
# then re-apply the header + post-dump section from the current schema.sql
```

Three traps, all of which produce a file that applies cleanly while being wrong:

1. **Never regenerate with `--no-privileges`.** The `revoke execute ... from public` statements are load-bearing: Postgres grants EXECUTE to PUBLIC at create-function time, so without them the `security definer` `purge_organization()` is reachable from the browser with the anon key.

2. **Never drop the privilege-reconciliation section at the bottom of `schema.sql`.** pg_dump writes ACLs as a delta from a new object's built-in defaults, but Supabase ships `alter default privileges ... grant all ... to anon, authenticated`, so everything the dump creates is auto-granted to those roles. Without that section a fresh database is strictly more open than production.

3. **Column-level grants do not show up in the obvious places.** `information_schema.role_table_grants` and `has_table_privilege()` both miss them, so a privilege check can look perfect while `GRANT UPDATE(read_at) ON notifications` has been silently lost — breaking read-receipts and profile edits. Read them from `aclexplode(pg_attribute.attacl)`. Same for the PG17 `MAINTAIN` privilege.

To verify a regenerated file, apply it to a clean `supabase/postgres` container and diff the re-dump against production — sorted, since ACL line order is not stable:

```bash
docker run -d --name ol-test -e POSTGRES_PASSWORD=postgres supabase/postgres:17.4.1.068
docker exec ol-test psql -U postgres -v ON_ERROR_STOP=1 -f /tmp/schema.sql
docker exec ol-test pg_dump -U postgres --schema-only --no-owner --schema=public postgres
```

## Known drift

As of 2026-08-13 the live project has **not** had `202606230001_multi_duration_billing_plans.sql` applied — `billing_plans` there is still missing `interval_count`, `interval_unit`, `grace_period_seconds`, and `reminder_before_seconds`. `src/server/services/billing.ts` reads them with `?? default` fallbacks, so production silently runs on defaults rather than per-plan values.

`schema.sql` includes those columns, so a database built from it is ahead of production until that migration is applied.

## Identity chain

```text
auth.users.id -> app_users.auth_user_id -> app_users.id -> memberships.user_id -> memberships.id
```

Normal users have `system_role = null`; the only value in the `system_role` enum is `superadmin`.

Most writes go through server routes with `SUPABASE_SERVICE_ROLE_KEY` — RLS grants authenticated users only limited direct update permissions.

## First-day grace rule

`get_member_day_status` is a wrapper over `get_member_day_status_base_before_first_day_grace` that adds this rule:

> For a newly activated member, the first valid working day on or after `approved_at` is treated as an onboarding day. If the member has any non-rejected attendance record on that day, the day counts as present with full expected work credit, regardless of check-in time. The raw attendance record remains unchanged.
