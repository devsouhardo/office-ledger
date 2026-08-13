# Scheduled jobs (self-hosted / off Vercel)

The app runs on Railpack/Dokploy, which does **not** read `vercel.json`. Scheduling is handled
two ways, neither of which needs a Vercel cron:

## 1. Subscription lifecycle emails — Supabase `pg_cron` + Vault

Migration `202608140010_subscription_email_cron_health.sql` replaces the original daily job with
an hourly job **inside Supabase** (pg_cron + pg_net) that POSTs to
`https://office-ledger.com/api/cron/subscription-emails`
with a `CRON_SECRET` bearer read from **Supabase Vault** (secret name `cron_secret`). The app owns
the email logic; pg_cron only triggers it. Domain is hardcoded (not secret); the bearer lives in
Vault, not in the cron command or a GUC.

The delivery job runs at `0 * * * *`. Its billing-period idempotency key prevents the hourly runs
from resending the same lifecycle event. A five-minute observer records pg_net status codes and
response bodies in the RLS-protected `cron_health` table, and an hourly health job fails visibly in
`cron.job_run_details` when no 2xx response has arrived for two hours.

**⚠️ Required for it to actually send:** the **deployed app must have `CRON_SECRET` set in its
Dokploy environment, equal to the value stored in Vault** (which was taken from `.env.local`). As of
setup the live app returned `{"error":"CRON_SECRET is not configured."}` — set the env var and
redeploy. A missing or empty Vault secret now raises an error instead of silently skipping the job;
a missing/mismatched app secret is captured as a non-2xx response and trips the health alert.

Rotate the secret later with:

```sql
select vault.update_secret(
  (select id from vault.secrets where name = 'cron_secret'),
  '<new value>');
-- and set the same new value as CRON_SECRET in Dokploy.
```

Verify / inspect runs:

```sql
select jobname, schedule, active from cron.job where jobname like 'subscription-emails-%';
select request_id, requested_at, responded_at, status_code, timed_out, error_message
  from cron_health order by requested_at desc limit 10;
select status, return_message, start_time from cron.job_run_details
  where jobid = (select jobid from cron.job where jobname='subscription-emails-health-alert')
  order by start_time desc limit 5;
```

## 2. Purge auth cleanup — no scheduler needed

Org purge is **synchronous**: the superadmin purge-confirm runs the `purge_organization` RPC and
then `cleanupAuthUsers` inline (`superadmin.ts`). The only leftover work is retrying auth-user
deletions that hit a transient Supabase admin-API error, which now runs **opportunistically**
from the superadmin dashboard (`handleSuperadminOverview` → `runPurgeAuthCleanupSweep`, bounded +
best-effort). `/api/cron/purge-cleanup` still exists as an optional manual/scheduled trigger, but
nothing requires it to be scheduled.
