-- Schedule the daily subscription-lifecycle emails INSIDE Supabase using pg_cron + pg_net,
-- so the job runs no matter where the Next app is hosted (we are off Vercel; Dokploy does not
-- run vercel.json crons). pg_net calls the existing app endpoint (which owns the Zeptomail
-- templates + logic); the endpoint authorizes via the CRON_SECRET bearer.
--
-- The bearer is read at runtime from Supabase Vault (recommended over a DB GUC). The production
-- domain is not secret, so it is hardcoded. Store the secret ONCE, out-of-band (never commit it):
--   delete from vault.secrets where name = 'cron_secret';
--   select vault.create_secret('<CRON_SECRET value>', 'cron_secret',
--     'Bearer token for /api/cron/subscription-emails');

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Re-runnable: drop any previous definition before (re)scheduling.
do $$
begin
  if exists (select 1 from cron.job where jobname = 'subscription-emails-daily') then
    perform cron.unschedule('subscription-emails-daily');
  end if;
end $$;

-- Daily at 00:00 UTC.
select cron.schedule(
  'subscription-emails-daily',
  '0 0 * * *',
  $job$
  select net.http_post(
    url := 'https://office-ledger.com/api/cron/subscription-emails',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    body := '{}'::jsonb
  )
  -- No-op safely until the Vault secret exists (never sends an unauthenticated request).
  where exists (select 1 from vault.decrypted_secrets where name = 'cron_secret');
  $job$
);
