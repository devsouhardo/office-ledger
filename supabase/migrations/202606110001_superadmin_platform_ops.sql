begin;

alter table public.organizations
  add column if not exists platform_status text not null default 'active',
  add column if not exists suspended_at timestamptz,
  add column if not exists suspended_by_user_id uuid references public.app_users(id) on delete set null,
  add column if not exists suspension_reason text,
  add column if not exists internal_tags text[] not null default '{}',
  add column if not exists internal_note text;

alter table public.organizations
  drop constraint if exists organizations_platform_status_check;

alter table public.organizations
  add constraint organizations_platform_status_check
  check (platform_status in ('active', 'suspended', 'deleted'));

create index if not exists organizations_platform_status_idx
on public.organizations(platform_status, created_at desc);

create table if not exists public.organization_support_notes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  note text not null,
  tags text[] not null default '{}',
  created_by_user_id uuid references public.app_users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists organization_support_notes_org_created_idx
on public.organization_support_notes(organization_id, created_at desc);

alter table public.organization_support_notes enable row level security;
revoke all on public.organization_support_notes from anon, authenticated;

comment on column public.organizations.platform_status is 'Internal platform lifecycle status controlled by superadmin operations.';
comment on column public.organizations.internal_tags is 'Internal-only tags for support and operations filtering.';
comment on table public.organization_support_notes is 'Internal-only superadmin support notes for tenant operations.';

commit;
