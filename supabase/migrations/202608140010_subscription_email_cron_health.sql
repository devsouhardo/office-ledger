begin;

create table if not exists public.cron_health (
  request_id bigint primary key,
  job_name text not null,
  requested_at timestamptz not null default clock_timestamp(),
  responded_at timestamptz,
  status_code integer,
  timed_out boolean,
  error_message text,
  response_body text
);

create index if not exists cron_health_job_responded_idx
on public.cron_health(job_name, responded_at desc);

alter table public.cron_health enable row level security;
revoke all on public.cron_health from anon, authenticated;

create or replace function public.enqueue_subscription_email_cron()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  cron_secret text;
  queued_request_id bigint;
begin
  select decrypted_secret
    into cron_secret
    from vault.decrypted_secrets
   where name = 'cron_secret'
   limit 1;

  if nullif(btrim(cron_secret), '') is null then
    raise exception 'Vault secret "cron_secret" is missing or empty'
      using hint = 'Create the Vault secret before enabling subscription lifecycle email delivery.';
  end if;

  select net.http_post(
    url := 'https://office-ledger.com/api/cron/subscription-emails',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || cron_secret
    ),
    body := '{}'::jsonb
  ) into queued_request_id;

  insert into public.cron_health(request_id, job_name)
  values (queued_request_id, 'subscription-emails-hourly');

  return queued_request_id;
end;
$$;

create or replace function public.observe_subscription_email_cron()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  observed_count integer;
begin
  update public.cron_health as health
     set responded_at = response.created,
         status_code = response.status_code,
         timed_out = response.timed_out,
         error_message = response.error_msg,
         response_body = left(response.content, 4000)
    from net._http_response as response
   where health.request_id = response.id
     and health.responded_at is null;

  get diagnostics observed_count = row_count;
  return observed_count;
end;
$$;

create or replace function public.assert_subscription_email_cron_healthy()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  last_success_at timestamptz;
begin
  select max(responded_at)
    into last_success_at
    from public.cron_health
   where job_name = 'subscription-emails-hourly'
     and status_code between 200 and 299;

  if last_success_at is null or last_success_at < clock_timestamp() - interval '2 hours' then
    raise exception 'Subscription email cron unhealthy: last 2xx response was %',
      coalesce(last_success_at::text, 'never');
  end if;
end;
$$;

revoke all on function public.enqueue_subscription_email_cron() from public, anon, authenticated;
revoke all on function public.observe_subscription_email_cron() from public, anon, authenticated;
revoke all on function public.assert_subscription_email_cron_healthy() from public, anon, authenticated;

do $$
declare
  existing_job text;
begin
  foreach existing_job in array array[
    'subscription-emails-daily',
    'subscription-emails-hourly',
    'subscription-emails-observe',
    'subscription-emails-health-alert'
  ] loop
    if exists (select 1 from cron.job where jobname = existing_job) then
      perform cron.unschedule(existing_job);
    end if;
  end loop;
end $$;

select cron.schedule(
  'subscription-emails-hourly',
  '0 * * * *',
  'select public.enqueue_subscription_email_cron()'
);

-- pg_net is asynchronous, so observe completed requests separately after they commit.
select cron.schedule(
  'subscription-emails-observe',
  '*/5 * * * *',
  'select public.observe_subscription_email_cron()'
);

-- A raised exception makes the dead pipeline visible in cron.job_run_details.
select cron.schedule(
  'subscription-emails-health-alert',
  '15 * * * *',
  'select public.assert_subscription_email_cron_healthy()'
);

-- Mirror successfully delivered lifecycle emails into the owner's in-app inbox.
create or replace function public.notify_subscription_lifecycle_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  recipient_membership_id uuid;
  recipient_location_id uuid;
  notification_title text;
  notification_message text;
begin
  -- `update of status` also fires when a later update merely re-lists the column
  -- (provider_response writes), so require an actual transition into 'sent'.
  if tg_op = 'UPDATE' and old.status is not distinct from new.status then
    return new;
  end if;

  if new.status <> 'sent'
     or new.event_type not in (
       'subscription_ends_in_3_days',
       'subscription_ends_today',
       'subscription_shutdown'
     ) then
    return new;
  end if;

  -- location_id matters: the client's realtime subscription filters notifications
  -- with location_id=eq.<workspace>, so a null here is delivered to nobody live.
  select membership.id, membership.location_id
    into recipient_membership_id, recipient_location_id
    from public.memberships as membership
   where membership.organization_id = new.organization_id
     and membership.user_id = new.user_id
     and membership.status = 'active'
     and membership.is_owner = true
   order by membership.created_at
   limit 1;

  if recipient_membership_id is null then
    return new;
  end if;

  notification_title := case new.event_type
    when 'subscription_shutdown' then 'Workspace services paused'
    else 'Subscription renewal reminder'
  end;
  notification_message := case new.event_type
    when 'subscription_ends_in_3_days' then 'Your subscription is ending soon. Renew it to avoid interruption.'
    when 'subscription_ends_today' then 'Your subscription period has ended. Renew during the grace period to keep access.'
    else 'The subscription grace period ended and workspace services are paused until renewal.'
  end;

  insert into public.notifications (
    organization_id,
    location_id,
    recipient_membership_id,
    source_type,
    source_id,
    title,
    message,
    href
  ) values (
    new.organization_id,
    recipient_location_id,
    recipient_membership_id,
    'subscription_lifecycle_email',
    new.id,
    notification_title,
    notification_message,
    '/billing'
  );

  return new;
exception when others then
  raise warning 'Could not create lifecycle notification for email event %: %', new.id, sqlerrm;
  return new;
end;
$$;

revoke all on function public.notify_subscription_lifecycle_email() from public, anon, authenticated;

drop trigger if exists notify_subscription_lifecycle_email on public.email_events;
create trigger notify_subscription_lifecycle_email
after insert or update of status on public.email_events
for each row execute function public.notify_subscription_lifecycle_email();

commit;
