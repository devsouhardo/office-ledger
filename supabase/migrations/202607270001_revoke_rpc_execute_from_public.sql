-- Lock the app's RPCs down to service_role.
--
-- Every earlier migration wrote `revoke ... from anon, authenticated` and stopped there.
-- Postgres runs an implicit `grant execute ... to public` at `create function` time, and
-- privileges are additive: revoking the direct anon/authenticated grants leaves the PUBLIC
-- grant those roles still inherit. On a stock Supabase project every public-schema function
-- is reachable at /rest/v1/rpc/<name> with the browser-shipped anon key, so `anon` could
-- still call them -- including purge_organization, which is `security definer` and ends in a
-- cascading `delete from organizations`.
--
-- Every one of these is called only from the server with the service-role client
-- (`db().rpc(...)`), so nothing legitimate loses access.
--
-- Verify afterwards:
--   select r.rolname,
--          has_function_privilege(r.rolname, 'public.purge_organization(uuid)', 'EXECUTE')
--   from pg_roles r where r.rolname in ('anon', 'authenticated');
--   -- both must be false

-- ponytail: loop over names rather than spelling out signatures -- it covers every overload
-- and the RPCs that live in the out-of-band base schema (get_eod_summary,
-- upsert_eod_manager_note), whose exact argument lists aren't in this repo.
--
-- Deliberately a name list, not every function in `public`: the base schema's RLS policies,
-- column defaults and check constraints call helper functions, and those ARE privilege-checked
-- at query time for the calling role. A blanket revoke would break the browser client's
-- direct reads. Every name below is only ever reached through the service-role client.
do $$
declare
  fn record;
begin
  for fn in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = any (array[
        'purge_organization',
        'match_location_allowed_network',
        'is_public_client_ip',
        'is_valid_allowed_office_network',
        'get_member_day_status',
        'get_member_day_status_base_before_first_day_grace',
        'get_performance_index',
        'build_eod_snapshot',
        'get_eod_summary',
        'upsert_eod_manager_note'
      ])
  loop
    execute format('revoke all on function %s from public, anon, authenticated', fn.sig);
    execute format('grant execute on function %s to service_role', fn.sig);
  end loop;
end
$$;

-- Stop the footgun coming back: functions this role creates from here on start with no
-- PUBLIC execute grant, so a future migration that forgets the revoke still fails closed.
--
-- No `in schema public` -- that form silently does nothing for functions (a schema-scoped
-- default ACL is added to the built-in PUBLIC default rather than replacing it). The
-- database-wide form is the only one that takes effect, and it applies to every object the
-- migration role creates from now on: anything that genuinely needs anon/authenticated
-- access -- a trigger function behind RLS, an extension installed by this role -- now needs
-- an explicit `grant execute`. It fails loudly, not silently.
alter default privileges revoke execute on functions from public;

-- Fail the migration rather than report success on a no-op, e.g. if it is ever applied by a
-- role that does not own these functions (a revoke by a non-grantor is a warning, not an error).
do $$
declare
  leaked text;
begin
  select string_agg(format('%s -> %s', r.rolname, p.oid::regprocedure), ', ' order by 1)
    into leaked
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  cross join (values ('anon'), ('authenticated')) as r(rolname)
  where n.nspname = 'public'
    and p.proname = any (array[
      'purge_organization',
      'match_location_allowed_network',
      'is_public_client_ip',
      'is_valid_allowed_office_network',
      'get_member_day_status',
      'get_member_day_status_base_before_first_day_grace',
      'get_performance_index',
      'build_eod_snapshot',
      'get_eod_summary',
      'upsert_eod_manager_note'
    ])
    and has_function_privilege(r.rolname, p.oid, 'EXECUTE');

  if leaked is not null then
    raise exception 'RPC lockdown did not take effect, still executable by: %', leaked;
  end if;
end
$$;
