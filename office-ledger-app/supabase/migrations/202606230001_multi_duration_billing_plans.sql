begin;

alter table public.billing_plans
  add column if not exists interval_count integer not null default 1,
  add column if not exists interval_unit text,
  add column if not exists grace_period_seconds integer not null default 259200,
  add column if not exists reminder_before_seconds integer not null default 259200;

update public.billing_plans
set interval_unit = coalesce(interval_unit, interval)
where interval_unit is null;

alter table public.billing_plans
  drop constraint if exists billing_plans_interval_check;

alter table public.billing_plans
  drop constraint if exists billing_plans_interval_unit_check;

alter table public.billing_plans
  add constraint billing_plans_interval_check
  check (interval in ('minute', 'day', 'month', 'year'));

alter table public.billing_plans
  add constraint billing_plans_interval_unit_check
  check (interval_unit in ('minute', 'day', 'month', 'year'));

alter table public.billing_plans
  drop constraint if exists billing_plans_interval_count_check;

alter table public.billing_plans
  add constraint billing_plans_interval_count_check
  check (interval_count > 0);

alter table public.billing_plans
  drop constraint if exists billing_plans_grace_reminder_check;

alter table public.billing_plans
  add constraint billing_plans_grace_reminder_check
  check (grace_period_seconds >= 0 and reminder_before_seconds >= 0);

insert into public.billing_plans (
  code,
  name,
  description,
  amount,
  currency,
  interval,
  interval_count,
  interval_unit,
  grace_period_seconds,
  reminder_before_seconds,
  is_active
)
values
  (
    'workspace_test_5m',
    'Workspace Test - 5 Minutes',
    'Short test subscription. Valid for 5 minutes, warns at minute 4, then gives 2 minutes of grace.',
    10.00,
    'BDT',
    'minute',
    5,
    'minute',
    120,
    60,
    true
  ),
  (
    'workspace_monthly',
    'Workspace Monthly',
    'Monthly Office Ledger workspace subscription.',
    1000.00,
    'BDT',
    'month',
    1,
    'month',
    259200,
    259200,
    true
  ),
  (
    'workspace_15_days',
    'Workspace 15 Days',
    '15-day Office Ledger workspace subscription.',
    500.00,
    'BDT',
    'day',
    15,
    'day',
    259200,
    259200,
    true
  )
on conflict (code) do update set
  name = excluded.name,
  description = excluded.description,
  amount = excluded.amount,
  currency = excluded.currency,
  interval = excluded.interval,
  interval_count = excluded.interval_count,
  interval_unit = excluded.interval_unit,
  grace_period_seconds = excluded.grace_period_seconds,
  reminder_before_seconds = excluded.reminder_before_seconds,
  is_active = excluded.is_active,
  updated_at = now();

commit;
