begin;

-- Outbox table for async post-deletion cleanup tasks.
-- Uses a plain uuid column (no FK) so rows survive the organization row deletion.
create table if not exists public.deletion_cleanup_tasks (
  id uuid default gen_random_uuid() primary key,
  organization_id uuid not null,
  resource_type text not null check (resource_type in (
    'auth_user', 's3_prefix', 'stripe_customer', 'other'
  )),
  resource_id text,
  config jsonb default '{}',
  status text default 'pending' check (status in ('pending', 'processing', 'completed', 'failed')),
  retry_count int default 0,
  max_retries int default 3,
  last_error text,
  created_at timestamptz default now(),
  completed_at timestamptz
);

create index if not exists idx_deletion_cleanup_org
  on public.deletion_cleanup_tasks(organization_id);

create index if not exists idx_deletion_cleanup_status
  on public.deletion_cleanup_tasks(status)
  where status in ('pending', 'failed');

comment on table public.deletion_cleanup_tasks is
  'Outbox for async post-purge cleanup tasks (auth user flagging, etc.). Rows survive org deletion via plain uuid column.';

-- Used purge tokens for replay protection (double-confirmation safety).
create table if not exists public.used_purge_tokens (
  token_hash text primary key,
  organization_id uuid not null,
  created_at timestamptz default now(),
  used_at timestamptz default now()
);

create index if not exists idx_used_purge_tokens_created
  on public.used_purge_tokens(created_at);

comment on table public.used_purge_tokens is
  'HMAC-SHA256 token hashes for replay protection during the double-confirmation purge flow.';

-- Server-only tables: match pattern used by email_events, payment_transactions, etc.
alter table public.deletion_cleanup_tasks enable row level security;
alter table public.used_purge_tokens enable row level security;
revoke all on public.deletion_cleanup_tasks from anon, authenticated;
revoke all on public.used_purge_tokens from anon, authenticated;
grant all on public.deletion_cleanup_tasks to service_role;
grant all on public.used_purge_tokens to service_role;

commit;
