begin;

alter table public.organizations
  drop constraint if exists organizations_platform_status_check;

alter table public.organizations
  add constraint organizations_platform_status_check
  check (platform_status in ('active', 'suspended', 'deleted', 'purging'));

comment on column public.organizations.platform_status is 'Internal platform lifecycle status: active, suspended, deleted, or purging.';

commit;
