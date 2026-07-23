# Scheduled jobs (self-hosted / off Vercel)

The app runs on Railpack/Dokploy, which does **not** read `vercel.json`. Scheduling is handled
two ways, neither of which needs a Vercel cron:

## 1. Subscription lifecycle emails — Supabase `pg_cron` + Vault

Migration `202607230002_schedule_subscription_emails_pgcron.sql` schedules a daily job **inside
Supabase** (pg_cron + pg_net) that POSTs to `https://office-ledger.com/api/cron/subscription-emails`
with a `CRON_SECRET` bearer read from **Supabase Vault** (secret name `cron_secret`). The app owns
the email logic; pg_cron only triggers it. Domain is hardcoded (not secret); the bearer lives in
Vault, not in the cron command or a GUC.

**Status (set up on the `office-ledger` project 2026-07-23):** Vault secret stored, job active,
schedule `0 0 * * *`, targets office-ledger.com, reads the bearer from `vault.decrypted_secrets`.

**⚠️ Required for it to actually send:** the **deployed app must have `CRON_SECRET` set in its
Dokploy environment, equal to the value stored in Vault** (which was taken from `.env.local`). As of
setup the live app returned `{"error":"CRON_SECRET is not configured."}` — set the env var and
redeploy. The job safely no-ops (or the endpoint 500s harmlessly, no emails) until then.

Rotate the secret later with:

```sql
select vault.update_secret(
  (select id from vault.secrets where name = 'cron_secret'),
  '<new value>');
-- and set the same new value as CRON_SECRET in Dokploy.
```

Verify / inspect runs:

```sql
select jobname, schedule, active from cron.job where jobname = 'subscription-emails-daily';
select status, return_message, start_time from cron.job_run_details
  where jobid = (select jobid from cron.job where jobname='subscription-emails-daily')
  order by start_time desc limit 5;
```

## 2. Purge auth cleanup — no scheduler needed

Org purge is **synchronous**: the superadmin purge-confirm runs the `purge_organization` RPC and
then `cleanupAuthUsers` inline (`superadmin.ts`). The only leftover work is retrying auth-user
deletions that hit a transient Supabase admin-API error, which now runs **opportunistically**
from the superadmin dashboard (`handleSuperadminOverview` → `runPurgeAuthCleanupSweep`, bounded +
best-effort). `/api/cron/purge-cleanup` still exists as an optional manual/scheduled trigger, but
nothing requires it to be scheduled.
