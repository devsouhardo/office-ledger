begin;

alter table public.payment_transactions
  alter column organization_id drop not null;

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

  begin
    alter table public.audit_logs disable trigger user;

    update audit_logs
    set organization_id = null,
        location_id = null,
        actor_membership_id = null,
        actor_user_id = null,
        before_payload = null,
        after_payload = null,
        reason = null
    where organization_id = p_org_id;

    alter table public.audit_logs enable trigger user;
  exception
    when others then
      alter table public.audit_logs enable trigger user;
      raise;
  end;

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

revoke all on function public.purge_organization(uuid) from anon, authenticated;
grant execute on function public.purge_organization(uuid) to service_role;

commit;
