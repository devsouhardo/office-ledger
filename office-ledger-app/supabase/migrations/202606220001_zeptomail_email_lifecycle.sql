begin;

create table if not exists public.email_otps (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  purpose text not null default 'signup',
  otp_hash text not null,
  attempts integer not null default 0,
  max_attempts integer not null default 5,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint email_otps_purpose_check check (purpose in ('signup')),
  constraint email_otps_attempts_check check (attempts >= 0 and max_attempts > 0)
);

create index if not exists email_otps_email_purpose_created_idx
on public.email_otps(email, purpose, created_at desc);

create index if not exists email_otps_active_idx
on public.email_otps(email, purpose, expires_at desc)
where consumed_at is null;

create table if not exists public.email_events (
  id uuid primary key default gen_random_uuid(),
  event_type text not null,
  recipient_email text not null,
  recipient_name text,
  subject text not null,
  idempotency_key text not null,
  status text not null default 'pending',
  organization_id uuid references public.organizations(id) on delete cascade,
  user_id uuid references public.app_users(id) on delete set null,
  transaction_id uuid references public.payment_transactions(id) on delete set null,
  subscription_id uuid references public.organization_subscriptions(id) on delete set null,
  provider_response jsonb,
  error_message text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint email_events_status_check check (status in ('pending', 'sent', 'failed', 'skipped')),
  constraint email_events_idempotency_key_unique unique (idempotency_key)
);

create index if not exists email_events_event_created_idx
on public.email_events(event_type, created_at desc);

create index if not exists email_events_org_created_idx
on public.email_events(organization_id, created_at desc);

create index if not exists email_events_status_created_idx
on public.email_events(status, created_at desc);

alter table public.email_otps enable row level security;
alter table public.email_events enable row level security;

revoke all on public.email_otps from anon, authenticated;
revoke all on public.email_events from anon, authenticated;

comment on table public.email_otps is 'Server-only OTP records for email verification flows. Stores hashed codes only.';
comment on table public.email_events is 'Server-only transactional email audit log and idempotency ledger.';

commit;
