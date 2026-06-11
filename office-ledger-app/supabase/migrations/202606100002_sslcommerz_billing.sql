begin;

create table if not exists public.billing_plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  description text,
  amount numeric(12, 2) not null,
  currency text not null default 'BDT',
  interval text not null default 'month',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint billing_plans_amount_positive_check check (amount > 0),
  constraint billing_plans_currency_check check (currency in ('BDT')),
  constraint billing_plans_interval_check check (interval in ('month', 'year'))
);

create table if not exists public.organization_subscriptions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  plan_id uuid not null references public.billing_plans(id) on delete restrict,
  status text not null default 'inactive',
  current_period_start timestamptz,
  current_period_end timestamptz,
  latest_transaction_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint organization_subscriptions_status_check check (status in ('inactive', 'active', 'past_due', 'cancelled')),
  constraint organization_subscriptions_org_unique unique (organization_id)
);

create table if not exists public.payment_transactions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  plan_id uuid references public.billing_plans(id) on delete set null,
  initiated_by_membership_id uuid references public.memberships(id) on delete set null,
  tran_id text not null unique,
  session_key text,
  val_id text,
  amount numeric(12, 2) not null,
  currency text not null default 'BDT',
  status text not null default 'initiated',
  gateway_page_url text,
  sslcommerz_payload jsonb,
  callback_payload jsonb,
  validated_payload jsonb,
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  validated_at timestamptz,
  constraint payment_transactions_amount_positive_check check (amount > 0),
  constraint payment_transactions_currency_check check (currency in ('BDT')),
  constraint payment_transactions_status_check check (status in ('initiated', 'pending', 'valid', 'validated', 'failed', 'cancelled', 'expired', 'mismatched'))
);

alter table public.organization_subscriptions
  drop constraint if exists organization_subscriptions_latest_transaction_fk;

alter table public.organization_subscriptions
  add constraint organization_subscriptions_latest_transaction_fk
  foreign key (latest_transaction_id) references public.payment_transactions(id) on delete set null;

create table if not exists public.payment_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  transaction_id uuid references public.payment_transactions(id) on delete cascade,
  event_type text not null,
  payload jsonb,
  created_at timestamptz not null default now()
);

create index if not exists organization_subscriptions_org_status_idx
on public.organization_subscriptions(organization_id, status);

create index if not exists payment_transactions_org_created_idx
on public.payment_transactions(organization_id, created_at desc);

create index if not exists payment_transactions_status_idx
on public.payment_transactions(status);

create index if not exists payment_events_transaction_created_idx
on public.payment_events(transaction_id, created_at desc);

insert into public.billing_plans (code, name, description, amount, currency, interval)
values ('workspace_monthly', 'Workspace Monthly', 'Monthly Office Ledger workspace subscription.', 1000.00, 'BDT', 'month')
on conflict (code) do nothing;

alter table public.billing_plans enable row level security;
alter table public.organization_subscriptions enable row level security;
alter table public.payment_transactions enable row level security;
alter table public.payment_events enable row level security;

revoke all on public.billing_plans from anon, authenticated;
revoke all on public.organization_subscriptions from anon, authenticated;
revoke all on public.payment_transactions from anon, authenticated;
revoke all on public.payment_events from anon, authenticated;

comment on table public.billing_plans is 'Workspace subscription plans available through SSLCommerz.';
comment on table public.organization_subscriptions is 'Current billing state for each organization.';
comment on table public.payment_transactions is 'SSLCommerz transaction records and validation payloads.';
comment on table public.payment_events is 'Append-only callback/IPN/payment lifecycle events.';

commit;
