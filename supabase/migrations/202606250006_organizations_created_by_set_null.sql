-- supabase/migrations/202606250006_organizations_created_by_set_null.sql
begin;

-- Bug 3: deleting an app_users row must not CASCADE-delete organizations they created.
-- Surviving orgs keep a null creator marker instead of being hard-deleted.

alter table public.organizations
  alter column created_by_user_id drop not null;

alter table public.organizations
  drop constraint if exists organizations_created_by_user_id_fkey;

alter table public.organizations
  add constraint organizations_created_by_user_id_fkey
  foreign key (created_by_user_id) references public.app_users(id)
  on delete set null;

commit;
