begin;

-- The production schema's append-only audit guard predates this repository and may
-- have a deployment-specific trigger name. Preserve every non-constraint row-level
-- UPDATE/DELETE trigger definition while adding a narrowly-authorized purge escape.
-- The flag alone is insufficient: the effective role must also own purge_organization,
-- so anon/authenticated callers cannot bypass append-only enforcement by setting a GUC.
do $migration$
declare
  trigger_row record;
  trigger_definition text;
  execute_marker text;
  execute_at integer;
  when_at integer;
  bypass_condition text;
  purge_owner name;
begin
  select role_name.rolname
    into purge_owner
  from pg_proc function_row
  join pg_roles role_name on role_name.oid = function_row.proowner
  where function_row.oid = 'public.purge_organization(uuid)'::regprocedure;

  if purge_owner is null then
    raise exception 'Cannot determine purge_organization owner';
  end if;

  bypass_condition := format(
    '(current_setting(''app.purge_in_progress'', true) is distinct from ''on'' or current_user <> %L)',
    purge_owner
  );

  for trigger_row in
    select source_trigger.oid, source_trigger.tgname, source_trigger.tgenabled
    from pg_trigger source_trigger
    where source_trigger.tgrelid = 'public.audit_logs'::regclass
      and not source_trigger.tgisinternal
      and source_trigger.tgconstraint = 0
      and (source_trigger.tgtype & 1) = 1
      and (source_trigger.tgtype & 24) <> 0
  loop
    trigger_definition := pg_get_triggerdef(trigger_row.oid, true);
    execute_marker := case
      when strpos(trigger_definition, ' EXECUTE FUNCTION ') > 0 then ' EXECUTE FUNCTION '
      when strpos(trigger_definition, ' EXECUTE PROCEDURE ') > 0 then ' EXECUTE PROCEDURE '
      else null
    end;

    if execute_marker is null then
      raise exception 'Cannot preserve audit trigger definition: %', trigger_definition;
    end if;

    execute_at := strpos(trigger_definition, execute_marker);
    when_at := strpos(trigger_definition, ' WHEN (');

    if when_at > 0 then
      trigger_definition :=
        substring(trigger_definition from 1 for when_at - 1)
        || ' WHEN (' || bypass_condition || ' AND '
        || substring(trigger_definition from when_at + 6 for execute_at - (when_at + 6))
        || ')' || substring(trigger_definition from execute_at);
    else
      trigger_definition :=
        substring(trigger_definition from 1 for execute_at - 1)
        || ' WHEN ' || bypass_condition
        || substring(trigger_definition from execute_at);
    end if;

    execute format('drop trigger %I on public.audit_logs', trigger_row.tgname);
    execute trigger_definition;

    if trigger_row.tgenabled = 'D' then
      execute format('alter table public.audit_logs disable trigger %I', trigger_row.tgname);
    elsif trigger_row.tgenabled = 'R' then
      execute format('alter table public.audit_logs enable replica trigger %I', trigger_row.tgname);
    elsif trigger_row.tgenabled = 'A' then
      execute format('alter table public.audit_logs enable always trigger %I', trigger_row.tgname);
    end if;
  end loop;
end
$migration$;

create or replace function public.purge_organization(p_org_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_name text;
  v_org_platform_status text;
begin
  select name, platform_status
    into v_org_name, v_org_platform_status
  from organizations
  where id = p_org_id
  for update;

  if not found then
    return jsonb_build_object(
      'success', false,
      'error', 'Organization not found.'
    );
  end if;

  if v_org_platform_status = 'purging' then
    return jsonb_build_object(
      'success', false,
      'error', 'Organization is already being purged.'
    );
  end if;

  if v_org_platform_status = 'deleted' then
    return jsonb_build_object(
      'success', false,
      'error', 'Organization is already deleted.'
    );
  end if;

  update organizations
  set platform_status = 'purging', updated_at = now()
  where id = p_org_id;

  perform set_config('app.purge_in_progress', 'on', true);

  update audit_logs
  set organization_id = null,
      location_id = null,
      actor_membership_id = null,
      actor_user_id = null,
      before_payload = null,
      after_payload = null,
      reason = null
  where organization_id = p_org_id;

  perform set_config('app.purge_in_progress', 'off', true);

  update email_events
  set organization_id = null,
      user_id = null,
      recipient_email = 'anonymized-' || substr(md5(id::text), 1, 8) || '@deleted-org.local',
      recipient_name = 'Anonymized Member',
      subject = 'Anonymized',
      provider_response = null,
      error_message = null
  where organization_id = p_org_id;

  update payment_transactions
  set organization_id = null,
      session_key = null,
      gateway_page_url = null,
      sslcommerz_payload = null,
      callback_payload = null,
      validated_payload = null,
      failure_reason = null,
      updated_at = now()
  where organization_id = p_org_id;

  update payment_events
  set organization_id = null,
      payload = null
  where organization_id = p_org_id;

  update app_users
  set active_membership_id = (
    select m.id from memberships m
    where m.user_id = app_users.id
      and m.organization_id != p_org_id
      and m.status in ('active', 'pending')
    order by m.created_at desc
    limit 1
  )
  where active_membership_id in (
    select id from memberships where organization_id = p_org_id
  );

  insert into deletion_cleanup_tasks (organization_id, resource_type, resource_id, config)
  select p_org_id, 'auth_user', au.auth_user_id,
         jsonb_build_object(
           'action', 'flag_for_review',
           'email', au.email,
           'full_name', au.full_name
         )
  from app_users au
  where au.id in (
    select user_id from memberships where organization_id = p_org_id
  )
  and not exists (
    select 1 from memberships m2
    where m2.user_id = au.id
      and m2.organization_id != p_org_id
      and m2.status in ('active', 'pending', 'rejected', 'deactivated')
  );

  delete from organizations where id = p_org_id;

  return jsonb_build_object(
    'success', true,
    'organizationName', v_org_name,
    'purgedAt', now()
  );

exception
  when others then
    return jsonb_build_object(
      'success', false,
      'error', sqlerrm,
      'detail', sqlstate
    );
end;
$$;

-- CREATE OR REPLACE retains the lockdown from 202607270001, and these explicit
-- statements make the security boundary visible beside the trigger escape.
revoke all on function public.purge_organization(uuid) from public, anon, authenticated;
grant execute on function public.purge_organization(uuid) to service_role;

comment on function public.purge_organization(uuid) is
'Service-role-only organization purge. Audit-log anonymization uses a transaction-local flag that bypasses mutation guards only while the effective role is this function owner; it does not disable triggers or block unrelated tenant audit inserts.';

commit;
