-- #167: the inbox-driving tables were never published, so /inbox and /leave-requests
-- only ever updated on a manual refresh. `alter publication ... add table` errors if the
-- table is already a member, which would fail the whole deploy, so add each conditionally.
do $$
declare
  target_table text;
begin
  foreach target_table in array array[
    'memberships',
    'leave_requests',
    'half_day_requests',
    'holiday_change_requests'
  ] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = target_table
    ) then
      execute format('alter publication supabase_realtime add table public.%I', target_table);
    end if;
  end loop;
end $$;
