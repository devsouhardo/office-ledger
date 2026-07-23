-- Office Ledger approved office network check-in, Vercel-ready version.
-- Safe to run once on an existing Supabase database, even if an earlier office-network query was already applied.

begin;

create or replace function public.is_public_client_ip(p_ip inet)
returns boolean
language sql
immutable
as $$
  select case
    when p_ip is null then false
    when family(p_ip) = 4 then not (
      p_ip <<= cidr '0.0.0.0/8' or
      p_ip <<= cidr '10.0.0.0/8' or
      p_ip <<= cidr '100.64.0.0/10' or
      p_ip <<= cidr '127.0.0.0/8' or
      p_ip <<= cidr '169.254.0.0/16' or
      p_ip <<= cidr '172.16.0.0/12' or
      p_ip <<= cidr '192.0.0.0/24' or
      p_ip <<= cidr '192.0.2.0/24' or
      p_ip <<= cidr '192.168.0.0/16' or
      p_ip <<= cidr '198.18.0.0/15' or
      p_ip <<= cidr '198.51.100.0/24' or
      p_ip <<= cidr '203.0.113.0/24' or
      p_ip <<= cidr '224.0.0.0/4' or
      p_ip <<= cidr '240.0.0.0/4'
    )
    when family(p_ip) = 6 then not (
      p_ip <<= cidr '::/128' or
      p_ip <<= cidr '::1/128' or
      p_ip <<= cidr 'fc00::/7' or
      p_ip <<= cidr 'fe80::/10' or
      p_ip <<= cidr 'ff00::/8' or
      p_ip <<= cidr '2001:db8::/32'
    )
    else false
  end;
$$;

create or replace function public.is_valid_allowed_office_network(p_network cidr)
returns boolean
language sql
immutable
as $$
  select case
    when p_network is null then false
    when family(p_network::inet) = 4 then public.is_public_client_ip(host(p_network)::inet) and masklen(p_network) between 24 and 32
    when family(p_network::inet) = 6 then public.is_public_client_ip(host(p_network)::inet) and masklen(p_network) between 120 and 128
    else false
  end;
$$;

create table if not exists public.location_allowed_networks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  location_id uuid not null references public.locations(id) on delete cascade,
  label text not null,
  network_cidr cidr not null,
  source text not null default 'current_ip',
  status text not null default 'active',
  created_by_membership_id uuid references public.memberships(id) on delete set null,
  last_verified_at timestamptz,
  last_verified_ip inet,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint location_allowed_networks_source_check check (source in ('current_ip', 'manual')),
  constraint location_allowed_networks_status_check check (status in ('active', 'disabled', 'deleted'))
);

alter table public.location_allowed_networks
  add column if not exists organization_id uuid references public.organizations(id) on delete cascade,
  add column if not exists location_id uuid references public.locations(id) on delete cascade,
  add column if not exists label text,
  add column if not exists network_cidr cidr,
  add column if not exists source text not null default 'current_ip',
  add column if not exists status text not null default 'active',
  add column if not exists created_by_membership_id uuid references public.memberships(id) on delete set null,
  add column if not exists last_verified_at timestamptz,
  add column if not exists last_verified_ip inet,
  add column if not exists note text,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

create unique index if not exists location_allowed_networks_unique_active
on public.location_allowed_networks(location_id, network_cidr)
where status = 'active';

create index if not exists location_allowed_networks_lookup_idx
on public.location_allowed_networks(location_id, status);

create index if not exists location_allowed_networks_organization_idx
on public.location_allowed_networks(organization_id, location_id);

create table if not exists public.attendance_checkin_attempts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  location_id uuid not null references public.locations(id) on delete cascade,
  membership_id uuid not null references public.memberships(id) on delete cascade,
  attempted_mode text not null,
  client_ip inet,
  client_ip_masked text,
  allowed boolean not null default false,
  reason_code text not null,
  reason_message text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  constraint attendance_checkin_attempts_mode_check check (attempted_mode in ('office', 'remote'))
);

create index if not exists attendance_checkin_attempts_member_created_idx
on public.attendance_checkin_attempts(membership_id, created_at desc);

create index if not exists attendance_checkin_attempts_location_created_idx
on public.attendance_checkin_attempts(location_id, created_at desc);

alter table public.attendance_records
  add column if not exists check_in_ip inet,
  add column if not exists check_in_ip_masked text,
  add column if not exists office_network_id uuid references public.location_allowed_networks(id) on delete set null,
  add column if not exists network_verification_status text not null default 'not_checked',
  add column if not exists network_verification_message text,
  add column if not exists check_in_user_agent text;

alter table public.attendance_records
  drop constraint if exists attendance_records_network_verification_status_check;

alter table public.attendance_records
  add constraint attendance_records_network_verification_status_check
  check (network_verification_status in (
    'not_checked',
    'approved_office_network',
    'not_approved_office_network',
    'remote_allowed',
    'remote_blocked',
    'owner_exempt'
  ));

create index if not exists attendance_records_office_network_idx
on public.attendance_records(office_network_id);

-- Disable already-saved invalid networks from localhost or private/proxy testing, for example ::1/128.
update public.location_allowed_networks
set status = 'deleted',
    updated_at = now(),
    note = coalesce(nullif(note, '') || ' ', '') || 'Auto-disabled because this was not a public office network.'
where status <> 'deleted'
  and not public.is_valid_allowed_office_network(network_cidr);

alter table public.location_allowed_networks
  drop constraint if exists location_allowed_networks_valid_cidr_check;

alter table public.location_allowed_networks
  drop constraint if exists location_allowed_networks_active_public_cidr_check;

alter table public.location_allowed_networks
  add constraint location_allowed_networks_valid_cidr_check
  check (status = 'deleted' or public.is_valid_allowed_office_network(network_cidr));

create or replace function public.match_location_allowed_network(
  p_location_id uuid,
  p_client_ip inet
)
returns table (
  allowed boolean,
  network_id uuid,
  network_label text
)
language sql
security definer
set search_path = public
as $$
  select
    true as allowed,
    lan.id as network_id,
    lan.label as network_label
  from public.location_allowed_networks lan
  where lan.location_id = p_location_id
    and lan.status = 'active'
    and public.is_public_client_ip(p_client_ip)
    and public.is_valid_allowed_office_network(lan.network_cidr)
    and p_client_ip <<= lan.network_cidr
  order by lan.created_at asc
  limit 1;
$$;

alter table public.location_allowed_networks enable row level security;
alter table public.attendance_checkin_attempts enable row level security;

revoke all on public.location_allowed_networks from anon, authenticated;
revoke all on public.attendance_checkin_attempts from anon, authenticated;
revoke execute on function public.match_location_allowed_network(uuid, inet) from anon, authenticated;

grant execute on function public.match_location_allowed_network(uuid, inet) to service_role;
grant execute on function public.is_public_client_ip(inet) to service_role;
grant execute on function public.is_valid_allowed_office_network(cidr) to service_role;

comment on table public.location_allowed_networks is 'Approved public IP addresses or CIDR ranges that allow office check-in for a location.';
comment on table public.attendance_checkin_attempts is 'Audit-friendly log of allowed and blocked attendance check-in attempts.';
comment on function public.match_location_allowed_network(uuid, inet) is 'Returns the active approved office network that contains the supplied client IP for a location.';

commit;
