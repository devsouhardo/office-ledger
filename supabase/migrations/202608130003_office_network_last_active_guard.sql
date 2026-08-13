begin;

create or replace function public.update_office_network_with_active_guard(
  p_location_id uuid,
  p_network_id uuid,
  p_new_status text,
  p_patch jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_network public.location_allowed_networks%rowtype;
  v_protection_enabled boolean;
  v_active_count bigint;
begin
  if p_new_status not in ('disabled', 'deleted') then
    raise exception 'Unsupported guarded office network status: %', p_new_status
      using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(
    hashtext('office-network-location'),
    hashtext(p_location_id::text)
  );

  select lan.*
    into v_network
  from public.location_allowed_networks lan
  where lan.id = p_network_id
    and lan.location_id = p_location_id
    and lan.status <> 'deleted'
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'network_not_found');
  end if;

  select l.office_network_checkin_enabled
    into v_protection_enabled
  from public.locations l
  where l.id = p_location_id;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'location_not_found');
  end if;

  if v_network.status = 'active' and v_protection_enabled then
    select count(*)
      into v_active_count
    from public.location_allowed_networks lan
    where lan.location_id = p_location_id
      and lan.status = 'active';

    if v_active_count <= 1 then
      return jsonb_build_object('ok', false, 'reason', 'last_active_network_required');
    end if;
  end if;

  update public.location_allowed_networks lan
  set label = case when p_patch ? 'label' then p_patch->>'label' else lan.label end,
      note = case when p_patch ? 'note' then p_patch->>'note' else lan.note end,
      network_cidr = case
        when p_patch ? 'network_cidr' then (p_patch->>'network_cidr')::cidr
        else lan.network_cidr
      end,
      source = case when p_patch ? 'source' then p_patch->>'source' else lan.source end,
      status = p_new_status,
      updated_at = coalesce((p_patch->>'updated_at')::timestamptz, now())
  where lan.id = p_network_id
    and lan.location_id = p_location_id
  returning lan.* into v_network;

  return jsonb_build_object('ok', true, 'network', to_jsonb(v_network));
end;
$$;

create or replace function public.enable_office_network_policy_with_active_guard(
  p_location_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_location public.locations%rowtype;
begin
  perform pg_advisory_xact_lock(
    hashtext('office-network-location'),
    hashtext(p_location_id::text)
  );

  if not exists (
    select 1
    from public.location_allowed_networks lan
    where lan.location_id = p_location_id
      and lan.status = 'active'
  ) then
    return jsonb_build_object('ok', false, 'reason', 'approved_network_required');
  end if;

  update public.locations l
  set office_network_checkin_enabled = true
  where l.id = p_location_id
  returning l.* into v_location;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'location_not_found');
  end if;

  return jsonb_build_object('ok', true, 'location', to_jsonb(v_location));
end;
$$;

revoke all on function public.update_office_network_with_active_guard(uuid, uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.enable_office_network_policy_with_active_guard(uuid) from public, anon, authenticated;

grant execute on function public.update_office_network_with_active_guard(uuid, uuid, text, jsonb) to service_role;
grant execute on function public.enable_office_network_policy_with_active_guard(uuid) to service_role;

commit;
