--
-- ============================================================================
-- Office Ledger -- complete database setup
-- ============================================================================
--
-- Run this ONE file against an empty Supabase project to build the entire
-- database: enum types, tables, constraints, indexes, functions, triggers,
-- RLS policies, grants, realtime publication, the pg_cron job and seed data.
--
--   psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/schema.sql
--
-- ...or paste it into the Supabase SQL editor (no psql meta-commands are used).
--
-- Generated 2026-08-13 from the live project (Postgres 17.6) with:
--   pg_dump --schema-only --no-owner --schema=public
-- then the post-dump section at the bottom of this file.
--
-- Verified by applying to a clean supabase/postgres:17.4.1.068 container and
-- diffing the result against production: identical objects, and identical
-- EXECUTE / table privileges for anon, authenticated and service_role.
--
-- Privileges are INCLUDED deliberately -- the `revoke execute ... from public`
-- statements are load-bearing. Migration 202607270001 documents why: Postgres
-- grants EXECUTE to PUBLIC at create-function time, so without those revokes
-- `security definer` purge_organization() is reachable from the browser with
-- the anon key. Never regenerate this file with --no-privileges, and never drop
-- the privilege-reconciliation section at the bottom.
--
-- Targets a Supabase project: it assumes the auth/vault/cron schemas and the
-- anon / authenticated / service_role roles already exist, and
-- app_users.auth_user_id carries a foreign key to auth.users.
--
-- Not idempotent -- it builds an empty database once. supabase/migrations/
-- is retained as history and must not be replayed on top of this file.
--
-- ============================================================================
--

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

--
-- PostgreSQL database dump
--


-- Dumped from database version 17.6
-- Dumped by pg_dump version 18.4

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA IF NOT EXISTS public;


--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--



--
-- Name: announcement_audience; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.announcement_audience AS ENUM (
    'all',
    'employees',
    'managers',
    'department'
);


--
-- Name: check_in_mode; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.check_in_mode AS ENUM (
    'office',
    'remote'
);


--
-- Name: complaint_category; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.complaint_category AS ENUM (
    'general',
    'hr',
    'technical',
    'office',
    'other'
);


--
-- Name: complaint_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.complaint_status AS ENUM (
    'new',
    'reviewing',
    'resolved'
);


--
-- Name: correction_scope; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.correction_scope AS ENUM (
    'performance_day'
);


--
-- Name: correction_source_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.correction_source_type AS ENUM (
    'attendance',
    'leave',
    'half_day',
    'holiday',
    'remote',
    'late',
    'missing_checkout',
    'manual'
);


--
-- Name: half_day_period; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.half_day_period AS ENUM (
    'first_half',
    'second_half'
);


--
-- Name: holiday_change_action; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.holiday_change_action AS ENUM (
    'create',
    'edit',
    'remove'
);


--
-- Name: late_review_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.late_review_status AS ENUM (
    'not_required',
    'pending',
    'excused',
    'kept_late'
);


--
-- Name: leave_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.leave_type AS ENUM (
    'sick',
    'casual'
);


--
-- Name: meeting_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.meeting_status AS ENUM (
    'scheduled',
    'cancelled'
);


--
-- Name: membership_role; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.membership_role AS ENUM (
    'employee',
    'manager'
);


--
-- Name: membership_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.membership_status AS ENUM (
    'pending',
    'active',
    'rejected',
    'deactivated'
);


--
-- Name: missing_checkout_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.missing_checkout_status AS ENUM (
    'not_required',
    'pending',
    'reviewed'
);


--
-- Name: remote_approval_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.remote_approval_status AS ENUM (
    'not_required',
    'pending',
    'approved',
    'rejected'
);


--
-- Name: request_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.request_status AS ENUM (
    'pending',
    'approved',
    'rejected',
    'cancelled'
);


--
-- Name: system_role; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.system_role AS ENUM (
    'superadmin'
);


--
-- Name: task_priority; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.task_priority AS ENUM (
    'low',
    'medium',
    'high',
    'urgent'
);


--
-- Name: task_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.task_status AS ENUM (
    'backlog',
    'todo',
    'in_progress',
    'done'
);


--
-- Name: assert_subscription_email_cron_healthy(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.assert_subscription_email_cron_healthy() RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  last_success_at timestamptz;
begin
  select max(responded_at)
    into last_success_at
    from public.cron_health
   where job_name = 'subscription-emails-hourly'
     and status_code between 200 and 299;

  if last_success_at is null or last_success_at < clock_timestamp() - interval '2 hours' then
    raise exception 'Subscription email cron unhealthy: last 2xx response was %',
      coalesce(last_success_at::text, 'never');
  end if;
end;
$$;


--
-- Name: build_eod_snapshot(uuid, date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.build_eod_snapshot(p_location_id uuid, p_summary_date date) RETURNS jsonb
    LANGUAGE sql STABLE
    AS $$
with daily as (
  select *
  from public.get_member_day_status(p_location_id, p_summary_date, p_summary_date, 'all')
  where day_status != 'not_active'
),
daily_stats as (
  select
    count(*)::integer as member_count,
    coalesce(sum(expected_work_fraction), 0)::numeric as expected_work_units,
    coalesce(sum(worked_fraction), 0)::numeric as worked_units,
    coalesce(sum(absence_fraction), 0)::numeric as absent_units,
    coalesce(sum(approved_leave_fraction), 0)::numeric as approved_leave_units,
    coalesce(sum(half_day_fraction), 0)::numeric as half_day_units,
    coalesce(sum(expected_minutes), 0)::integer as expected_minutes,
    coalesce(sum(tracked_minutes), 0)::integer as tracked_minutes,
    count(*) filter (where worked_fraction > 0)::integer as present_count,
    count(*) filter (where day_status in ('late', 'late_pending'))::integer as late_count,
    count(*) filter (where day_status = 'late_excused')::integer as late_excused_count,
    count(*) filter (where day_status in ('remote', 'remote_approved'))::integer as remote_count,
    count(*) filter (where day_status = 'remote_pending')::integer as remote_pending_count,
    count(*) filter (where day_status = 'remote_rejected')::integer as remote_rejected_count,
    count(*) filter (where day_status = 'missing_checkout' or missing_checkout_status = 'pending')::integer as missing_checkout_count,
    count(*) filter (where day_status in ('late_pending', 'remote_pending') or missing_checkout_status = 'pending')::integer as pending_review_count,
    count(*) filter (where is_corrected = true)::integer as corrected_count,
    coalesce(jsonb_agg(jsonb_build_object(
      'membership_id', membership_id,
      'full_name', full_name,
      'employee_id', employee_id,
      'department', department,
      'designation', designation,
      'day_status', day_status,
      'raw_day_status', raw_day_status,
      'expected_work_fraction', expected_work_fraction,
      'worked_fraction', worked_fraction,
      'absence_fraction', absence_fraction,
      'check_in_at', check_in_at,
      'check_out_at', check_out_at,
      'late_by_minutes', late_by_minutes,
      'late_review_status', late_review_status,
      'remote_approval_status', remote_approval_status,
      'missing_checkout_status', missing_checkout_status,
      'tracked_minutes', tracked_minutes,
      'is_corrected', is_corrected,
      'correction_id', correction_id,
      'first_day_grace', coalesce(detail ->> 'first_day_grace', 'false')::boolean
    ) order by full_name asc), '[]'::jsonb) as member_day_rows
  from daily
),
task_stats as (
  select
    count(*) filter (where archived_at is null and status != 'done')::integer as open_tasks,
    count(*) filter (where archived_at is null and deadline = p_summary_date)::integer as due_today_tasks,
    count(*) filter (where archived_at is null and status = 'done' and updated_at::date = p_summary_date)::integer as completed_today_tasks
  from public.tasks where location_id = p_location_id
),
complaint_stats as (
  select
    count(*) filter (where status in ('new', 'reviewing'))::integer as open_complaints,
    count(*) filter (where status = 'resolved' and resolved_at::date = p_summary_date)::integer as resolved_today_complaints
  from public.complaints where location_id = p_location_id
),
meeting_stats as (
  select
    count(*) filter (where status = 'scheduled')::integer as scheduled_meetings,
    count(*) filter (where status = 'cancelled')::integer as cancelled_meetings,
    coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'start_time', start_time, 'end_time', end_time, 'status', status) order by start_time asc) filter (where id is not null), '[]'::jsonb) as meetings
  from public.meetings where location_id = p_location_id and meeting_date = p_summary_date
),
holiday_stats as (
  select
    count(*)::integer as holiday_count,
    coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'note', note) order by title asc) filter (where id is not null), '[]'::jsonb) as holidays
  from public.office_holidays where location_id = p_location_id and holiday_date = p_summary_date and is_active = true
),
correction_stats as (
  select
    count(*)::integer as correction_count,
    coalesce(jsonb_agg(jsonb_build_object('id', id, 'membership_id', membership_id, 'correction_date', correction_date, 'source_type', source_type, 'before_payload', before_payload, 'after_payload', after_payload, 'reason', reason, 'created_by_membership_id', created_by_membership_id, 'created_at', created_at) order by created_at asc) filter (where id is not null), '[]'::jsonb) as corrections
  from public.record_corrections where location_id = p_location_id and correction_date = p_summary_date
)
select jsonb_build_object(
  'summary_date', p_summary_date,
  'location_id', p_location_id,
  'generated_at', now(),
  'attendance', jsonb_build_object(
    'member_count', coalesce(ds.member_count, 0),
    'expected_work_units', coalesce(ds.expected_work_units, 0),
    'worked_units', coalesce(ds.worked_units, 0),
    'absent_units', coalesce(ds.absent_units, 0),
    'approved_leave_units', coalesce(ds.approved_leave_units, 0),
    'half_day_units', coalesce(ds.half_day_units, 0),
    'present_count', coalesce(ds.present_count, 0),
    'late_count', coalesce(ds.late_count, 0),
    'late_excused_count', coalesce(ds.late_excused_count, 0),
    'remote_count', coalesce(ds.remote_count, 0),
    'remote_pending_count', coalesce(ds.remote_pending_count, 0),
    'remote_rejected_count', coalesce(ds.remote_rejected_count, 0),
    'missing_checkout_count', coalesce(ds.missing_checkout_count, 0),
    'pending_review_count', coalesce(ds.pending_review_count, 0),
    'corrected_count', coalesce(ds.corrected_count, 0),
    'expected_minutes', coalesce(ds.expected_minutes, 0),
    'tracked_minutes', coalesce(ds.tracked_minutes, 0)
  ),
  'member_day_rows', coalesce(ds.member_day_rows, '[]'::jsonb),
  'tasks', jsonb_build_object('open_tasks', coalesce(ts.open_tasks, 0), 'due_today_tasks', coalesce(ts.due_today_tasks, 0), 'completed_today_tasks', coalesce(ts.completed_today_tasks, 0)),
  'complaints', jsonb_build_object('open_complaints', coalesce(cs.open_complaints, 0), 'resolved_today_complaints', coalesce(cs.resolved_today_complaints, 0)),
  'meetings', jsonb_build_object('scheduled_meetings', coalesce(ms.scheduled_meetings, 0), 'cancelled_meetings', coalesce(ms.cancelled_meetings, 0), 'items', coalesce(ms.meetings, '[]'::jsonb)),
  'holidays', jsonb_build_object('holiday_count', coalesce(hs.holiday_count, 0), 'items', coalesce(hs.holidays, '[]'::jsonb)),
  'corrections', jsonb_build_object('correction_count', coalesce(cos.correction_count, 0), 'items', coalesce(cos.corrections, '[]'::jsonb))
)
from daily_stats ds
cross join task_stats ts
cross join complaint_stats cs
cross join meeting_stats ms
cross join holiday_stats hs
cross join correction_stats cos;
$$;


--
-- Name: can_read_announcement(uuid, public.announcement_audience, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_read_announcement(p_location_id uuid, p_audience public.announcement_audience, p_department text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  with actor as (
    select m.*
    from public.app_users au
    join public.memberships m on m.id = au.active_membership_id
    where au.auth_user_id = auth.uid()
      and m.status = 'active'
      and m.location_id = p_location_id
    limit 1
  )
  select exists (
    select 1
    from actor a
    where
      p_audience = 'all'
      or (p_audience = 'employees' and a.role = 'employee')
      or (p_audience = 'managers' and a.role = 'manager')
      or (
        p_audience = 'department'
        and p_department is not null
        and a.department is not null
        and lower(trim(a.department)) = lower(trim(p_department))
      )
      or a.role = 'manager'
  )
$$;


--
-- Name: can_review_member(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_review_member(p_target_membership_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  with actor as (
    select m.*
    from public.app_users au
    join public.memberships m on m.id = au.active_membership_id
    where au.auth_user_id = auth.uid()
      and m.status = 'active'
    limit 1
  ),
  target as (
    select *
    from public.memberships
    where id = p_target_membership_id
    limit 1
  )
  select exists (
    select 1
    from actor a
    cross join target t
    where a.organization_id = t.organization_id
      and a.role = 'manager'
      and (
        a.is_owner = true
        or (
          a.location_id = t.location_id
          and t.role = 'employee'
          and t.is_owner = false
        )
      )
  )
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: email_otps; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.email_otps (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email text NOT NULL,
    purpose text DEFAULT 'signup'::text NOT NULL,
    otp_hash text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    max_attempts integer DEFAULT 5 NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    consumed_at timestamp with time zone,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT email_otps_attempts_check CHECK (((attempts >= 0) AND (max_attempts > 0))),
    CONSTRAINT email_otps_purpose_check CHECK ((purpose = 'signup'::text))
);


--
-- Name: TABLE email_otps; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.email_otps IS 'Server-only OTP records for email verification flows. Stores hashed codes only.';


--
-- Name: claim_email_otp_attempt(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.claim_email_otp_attempt(p_otp_id uuid) RETURNS SETOF public.email_otps
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  update public.email_otps
  set attempts = attempts + 1, updated_at = now()
  where id = p_otp_id
    and attempts < max_attempts
    and consumed_at is null
    and expires_at > now()
  returning *;
$$;


--
-- Name: FUNCTION claim_email_otp_attempt(p_otp_id uuid); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.claim_email_otp_attempt(p_otp_id uuid) IS 'Atomically claims one verification attempt on an active, unexpired email OTP.';


--
-- Name: current_active_membership_id(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.current_active_membership_id() RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select au.active_membership_id
  from public.app_users au
  where au.auth_user_id = auth.uid()
  limit 1
$$;


--
-- Name: current_app_user_id(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.current_app_user_id() RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select au.id
  from public.app_users au
  where au.auth_user_id = auth.uid()
  limit 1
$$;


--
-- Name: enable_office_network_policy_with_active_guard(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.enable_office_network_policy_with_active_guard(p_location_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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


--
-- Name: enqueue_subscription_email_cron(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.enqueue_subscription_email_cron() RETURNS bigint
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  cron_secret text;
  queued_request_id bigint;
begin
  select decrypted_secret
    into cron_secret
    from vault.decrypted_secrets
   where name = 'cron_secret'
   limit 1;

  if nullif(btrim(cron_secret), '') is null then
    raise exception 'Vault secret "cron_secret" is missing or empty'
      using hint = 'Create the Vault secret before enabling subscription lifecycle email delivery.';
  end if;

  select net.http_post(
    url := 'https://office-ledger.com/api/cron/subscription-emails',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || cron_secret
    ),
    body := '{}'::jsonb
  ) into queued_request_id;

  insert into public.cron_health(request_id, job_name)
  values (queued_request_id, 'subscription-emails-hourly');

  return queued_request_id;
end;
$$;


--
-- Name: get_eod_summary(uuid, date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_eod_summary(p_location_id uuid, p_summary_date date) RETURNS TABLE(id uuid, organization_id uuid, location_id uuid, summary_date date, snapshot jsonb, current_snapshot jsonb, post_lock_corrections jsonb, manager_note text, is_locked boolean, locked_at timestamp with time zone, generated_at timestamp with time zone)
    LANGUAGE plpgsql
    AS $$
#variable_conflict use_column
declare
  v_location public.locations%rowtype;
  v_lock_time timestamptz;
  v_should_lock boolean;
  v_snapshot jsonb;
begin
  select *
  into v_location
  from public.locations
  where public.locations.id = p_location_id;

  if not found then
    raise exception 'Location not found.';
  end if;

  v_lock_time :=
    ((p_summary_date::text || ' ' || v_location.office_end_time::text)::timestamp at time zone v_location.timezone);

  v_should_lock := now() >= v_lock_time;
  v_snapshot := public.build_eod_snapshot(p_location_id, p_summary_date);

  if v_should_lock then
    insert into public.eod_summaries (
      organization_id,
      location_id,
      summary_date,
      snapshot,
      locked_at
    )
    values (
      v_location.organization_id,
      p_location_id,
      p_summary_date,
      v_snapshot,
      now()
    )
    on conflict (location_id, summary_date)
    do update set
      snapshot =
        case
          when public.eod_summaries.locked_at is null
            then excluded.snapshot
          else public.eod_summaries.snapshot
        end,
      locked_at = coalesce(public.eod_summaries.locked_at, excluded.locked_at),
      updated_at = now()
    where public.eod_summaries.locked_at is null;
  else
    insert into public.eod_summaries (
      organization_id,
      location_id,
      summary_date,
      snapshot,
      locked_at
    )
    values (
      v_location.organization_id,
      p_location_id,
      p_summary_date,
      v_snapshot,
      null
    )
    on conflict (location_id, summary_date)
    do update set
      snapshot = excluded.snapshot,
      updated_at = now()
    where public.eod_summaries.locked_at is null;
  end if;

  return query
  select
    e.id,
    e.organization_id,
    e.location_id,
    e.summary_date,
    e.snapshot,
    public.build_eod_snapshot(p_location_id, p_summary_date) as current_snapshot,
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', rc.id,
            'membership_id', rc.membership_id,
            'correction_date', rc.correction_date,
            'source_type', rc.source_type,
            'before_payload', rc.before_payload,
            'after_payload', rc.after_payload,
            'reason', rc.reason,
            'created_by_membership_id', rc.created_by_membership_id,
            'created_at', rc.created_at
          )
          order by rc.created_at asc
        )
        from public.record_corrections rc
        where rc.location_id = p_location_id
          and rc.correction_date = p_summary_date
          and e.locked_at is not null
          and rc.created_at > e.locked_at
      ),
      '[]'::jsonb
    ) as post_lock_corrections,
    e.manager_note,
    e.locked_at is not null as is_locked,
    e.locked_at,
    now() as generated_at
  from public.eod_summaries e
  where e.location_id = p_location_id
    and e.summary_date = p_summary_date;
end;
$$;


--
-- Name: get_member_day_status(uuid, date, date, text, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_member_day_status(p_location_id uuid, p_start_date date, p_end_date date, p_segment text DEFAULT 'employees'::text, p_membership_id uuid DEFAULT NULL::uuid) RETURNS TABLE(membership_id uuid, organization_id uuid, location_id uuid, work_date date, full_name text, email text, phone text, employee_id text, department text, designation text, role public.membership_role, is_owner boolean, raw_day_status text, day_status text, expected_work_fraction numeric, worked_fraction numeric, absence_fraction numeric, approved_leave_fraction numeric, half_day_fraction numeric, is_weekend boolean, is_holiday boolean, has_attendance boolean, check_in_mode public.check_in_mode, check_in_at timestamp with time zone, check_out_at timestamp with time zone, late_by_minutes integer, late_review_status public.late_review_status, remote_approval_status public.remote_approval_status, missing_checkout_status public.missing_checkout_status, expected_minutes integer, tracked_minutes integer, correction_id uuid, correction_reason text, is_corrected boolean, detail jsonb)
    LANGUAGE sql STABLE
    AS $$
with base as (
  select
    g.*,
    m.approved_at,
    l.weekend_days,
    l.timezone
  from public.get_member_day_status_base_before_first_day_grace(
    p_location_id,
    p_start_date,
    p_end_date,
    p_segment
  ) g
  join public.memberships m on m.id = g.membership_id
  join public.locations l on l.id = g.location_id
  where p_membership_id is null or g.membership_id = p_membership_id
),
first_workday as (
  select
    b.membership_id,
    b.work_date,
    fw.first_active_work_date,
    (
      fw.first_active_work_date = b.work_date
      and b.has_attendance = true
      and coalesce(b.remote_approval_status::text, 'not_required') != 'rejected'
      and b.is_corrected = false
      and b.expected_work_fraction > 0
    ) as apply_first_day_grace
  from base b
  left join lateral (
    select day_value::date as first_active_work_date
    from generate_series((b.approved_at at time zone b.timezone)::date, b.work_date, interval '1 day') as gs(day_value)
    where extract(dow from day_value::date)::smallint <> all(b.weekend_days)
      and not exists (
        select 1
        from public.office_holidays oh
        where oh.location_id = b.location_id
          and oh.holiday_date = day_value::date
          and oh.is_active = true
      )
    order by day_value::date asc
    limit 1
  ) fw on b.approved_at is not null
       and (b.approved_at at time zone b.timezone)::date <= b.work_date
)
select
  b.membership_id,
  b.organization_id,
  b.location_id,
  b.work_date,

  b.full_name,
  b.email,
  b.phone,

  b.employee_id,
  b.department,
  b.designation,
  b.role,
  b.is_owner,

  b.raw_day_status,
  case when fw.apply_first_day_grace then 'present' else b.day_status end as day_status,

  b.expected_work_fraction,
  case when fw.apply_first_day_grace then b.expected_work_fraction else b.worked_fraction end as worked_fraction,
  case when fw.apply_first_day_grace then 0::numeric else b.absence_fraction end as absence_fraction,
  b.approved_leave_fraction,
  b.half_day_fraction,

  b.is_weekend,
  b.is_holiday,
  b.has_attendance,

  b.check_in_mode,
  b.check_in_at,
  b.check_out_at,

  b.late_by_minutes,
  b.late_review_status,

  b.remote_approval_status,
  b.missing_checkout_status,

  b.expected_minutes,
  case when fw.apply_first_day_grace then b.expected_minutes else b.tracked_minutes end as tracked_minutes,

  b.correction_id,
  b.correction_reason,
  b.is_corrected,

  coalesce(b.detail, '{}'::jsonb)
    || jsonb_build_object(
      'is_first_active_workday', fw.first_active_work_date = b.work_date,
      'first_active_work_date', fw.first_active_work_date,
      'first_day_grace', fw.apply_first_day_grace
    ) as detail
from base b
join first_workday fw
  on fw.membership_id = b.membership_id
 and fw.work_date = b.work_date
order by b.work_date asc, b.full_name asc;
$$;


--
-- Name: FUNCTION get_member_day_status(p_location_id uuid, p_start_date date, p_end_date date, p_segment text, p_membership_id uuid); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.get_member_day_status(p_location_id uuid, p_start_date date, p_end_date date, p_segment text, p_membership_id uuid) IS 'Office Ledger day resolver with first active working day grace. The first valid working day is derived from approved_at in the location timezone; any non-rejected check-in on that day counts as present with full expected credit. Raw records remain preserved. p_membership_id optionally restricts the result to one member so single-member callers (performance daily drawer, corrections, employee profile) do not compute the whole roster.';


--
-- Name: get_member_day_status_base_before_first_day_grace(uuid, date, date, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_member_day_status_base_before_first_day_grace(p_location_id uuid, p_start_date date, p_end_date date, p_segment text DEFAULT 'employees'::text) RETURNS TABLE(membership_id uuid, organization_id uuid, location_id uuid, work_date date, full_name text, email text, phone text, employee_id text, department text, designation text, role public.membership_role, is_owner boolean, raw_day_status text, day_status text, expected_work_fraction numeric, worked_fraction numeric, absence_fraction numeric, approved_leave_fraction numeric, half_day_fraction numeric, is_weekend boolean, is_holiday boolean, has_attendance boolean, check_in_mode public.check_in_mode, check_in_at timestamp with time zone, check_out_at timestamp with time zone, late_by_minutes integer, late_review_status public.late_review_status, remote_approval_status public.remote_approval_status, missing_checkout_status public.missing_checkout_status, expected_minutes integer, tracked_minutes integer, correction_id uuid, correction_reason text, is_corrected boolean, detail jsonb)
    LANGUAGE sql STABLE
    AS $$
with selected_location as (
  select *
  from public.locations
  where id = p_location_id
),
date_range as (
  select generate_series(p_start_date, p_end_date, interval '1 day')::date as work_date
),
eligible_members as (
  select
    m.*,
    u.full_name,
    u.email,
    u.phone
  from public.memberships m
  join public.app_users u on u.id = m.user_id
  where m.location_id = p_location_id
    and m.status in ('active', 'deactivated')
    and m.approved_at is not null
    and m.is_owner = false
    and (
      p_segment = 'all'
      or (p_segment = 'employees' and m.role = 'employee')
      or (p_segment = 'managers' and m.role = 'manager')
    )
),
base as (
  select
    m.id as membership_id,
    m.organization_id,
    m.location_id,
    d.work_date,

    m.full_name,
    m.email,
    m.phone,

    m.employee_id,
    m.department,
    m.designation,
    m.role,
    m.is_owner,

    l.timezone,
    l.office_start_time,
    l.office_end_time,
    l.weekend_days,

    h.id as holiday_id,
    h.title as holiday_title,

    lr.id as leave_request_id,
    lr.leave_type,

    hd.id as half_day_request_id,
    hd.half,

    a.id as attendance_record_id,
    a.check_in_mode,
    a.check_in_at,
    a.check_out_at,
    a.late_by_minutes,
    a.late_review_status,
    a.remote_approval_status,
    a.missing_checkout_status,

    rc.id as correction_id,
    rc.reason as correction_reason,
    rc.before_payload,
    rc.after_payload,

    (
      m.approved_at::date <= d.work_date
      and (
        m.deactivated_at is null
        or m.deactivated_at::date > d.work_date
      )
    ) as active_for_date,

    (
      extract(dow from d.work_date)::smallint = any(l.weekend_days)
    ) as is_weekend,

    case
      when hd.id is not null and hd.half = 'first_half'
        then l.office_start_time + ((l.office_end_time - l.office_start_time) / 2)
      else l.office_start_time
    end as expected_start_time,

    case
      when hd.id is not null and hd.half = 'second_half'
        then l.office_start_time + ((l.office_end_time - l.office_start_time) / 2)
      else l.office_end_time
    end as expected_end_time

  from eligible_members m
  cross join date_range d
  join selected_location l on l.id = m.location_id

  left join lateral (
    select oh.*
    from public.office_holidays oh
    where oh.location_id = m.location_id
      and oh.holiday_date = d.work_date
      and oh.is_active = true
    limit 1
  ) h on true

  left join lateral (
    select leave_requests.*
    from public.leave_requests
    where leave_requests.requester_membership_id = m.id
      and leave_requests.status = 'approved'
      and d.work_date between leave_requests.start_date and leave_requests.end_date
    order by leave_requests.reviewed_at desc nulls last
    limit 1
  ) lr on true

  left join lateral (
    select half_day_requests.*
    from public.half_day_requests
    where half_day_requests.requester_membership_id = m.id
      and half_day_requests.status = 'approved'
      and half_day_requests.request_date = d.work_date
    order by half_day_requests.reviewed_at desc nulls last
    limit 1
  ) hd on true

  left join public.attendance_records a
    on a.membership_id = m.id
   and a.attendance_date = d.work_date

  left join public.record_corrections rc
    on rc.membership_id = m.id
   and rc.correction_date = d.work_date
   and rc.correction_scope = 'performance_day'
),
prepared as (
  select
    base.*,

    ((base.work_date::text || ' ' || base.expected_start_time::text)::timestamp at time zone base.timezone) as expected_start_ts,
    ((base.work_date::text || ' ' || base.expected_end_time::text)::timestamp at time zone base.timezone) as expected_end_ts,

    (
      base.attendance_record_id is not null
      and (
        base.check_in_mode = 'office'
        or (
          base.check_in_mode = 'remote'
          and base.remote_approval_status in ('not_required', 'approved')
        )
      )
    ) as has_valid_attendance,

    (
      base.attendance_record_id is not null
      and base.check_in_mode = 'remote'
      and base.remote_approval_status = 'pending'
    ) as has_remote_pending,

    (
      base.attendance_record_id is not null
      and base.check_in_mode = 'remote'
      and base.remote_approval_status = 'rejected'
    ) as has_remote_rejected
  from base
),
raw_status as (
  select
    prepared.*,

    case
      when not active_for_date then 'not_active'
      when holiday_id is not null then 'holiday'
      when is_weekend then 'weekend'
      when leave_request_id is not null then 'approved_leave'
      when half_day_request_id is not null and has_valid_attendance then 'half_day_present'
      when half_day_request_id is not null and has_remote_pending then 'remote_pending'
      when half_day_request_id is not null and has_remote_rejected then 'remote_rejected'
      when half_day_request_id is not null then 'half_day_absent'
      when attendance_record_id is null then 'absent'
      when has_remote_pending then 'remote_pending'
      when has_remote_rejected then 'remote_rejected'
      when late_by_minutes > 0 and late_review_status = 'pending' then 'late_pending'
      when late_by_minutes > 0 and late_review_status = 'excused' then 'late_excused'
      when late_by_minutes > 0 then 'late'
      when has_valid_attendance and check_out_at is null then 'missing_checkout'
      when has_valid_attendance and check_in_mode = 'remote' and remote_approval_status = 'approved' then 'remote_approved'
      when has_valid_attendance and check_in_mode = 'remote' then 'remote'
      when has_valid_attendance then 'present'
      else 'absent'
    end as computed_day_status,

    case
      when not active_for_date then 0::numeric
      when holiday_id is not null then 0::numeric
      when is_weekend then 0::numeric
      when leave_request_id is not null then 0::numeric
      when half_day_request_id is not null then 0.5::numeric
      else 1::numeric
    end as computed_expected_work_fraction,

    case
      when not active_for_date then 0::numeric
      when holiday_id is not null then 0::numeric
      when is_weekend then 0::numeric
      when leave_request_id is not null then 0::numeric
      when has_valid_attendance and half_day_request_id is not null then 0.5::numeric
      when has_valid_attendance then 1::numeric
      else 0::numeric
    end as computed_worked_fraction,

    case
      when not active_for_date then 0::numeric
      when holiday_id is not null then 0::numeric
      when is_weekend then 0::numeric
      when leave_request_id is not null then 1::numeric
      else 0::numeric
    end as computed_approved_leave_fraction,

    case
      when half_day_request_id is not null
        and active_for_date
        and holiday_id is null
        and not is_weekend
        and leave_request_id is null
      then 0.5::numeric
      else 0::numeric
    end as computed_half_day_fraction,

    greatest(
      0,
      floor(
        extract(epoch from (expected_end_ts - expected_start_ts)) / 60
      )::integer
    ) as computed_expected_minutes,

    case
      when has_valid_attendance then
        greatest(
          0,
          floor(
            extract(
              epoch from (
                least(coalesce(check_out_at, expected_end_ts), expected_end_ts)
                - greatest(check_in_at, expected_start_ts)
              )
            ) / 60
          )::integer
        )
      else 0
    end as computed_tracked_minutes
  from prepared
),
with_absence as (
  select
    raw_status.*,

    greatest(
      0::numeric,
      computed_expected_work_fraction - computed_worked_fraction
    ) as computed_absence_fraction
  from raw_status
),
corrected as (
  select
    with_absence.*,

    coalesce(after_payload ->> 'day_status', computed_day_status) as final_day_status,

    coalesce(
      nullif(after_payload ->> 'expected_work_fraction', '')::numeric,
      computed_expected_work_fraction
    ) as final_expected_work_fraction,

    coalesce(
      nullif(after_payload ->> 'worked_fraction', '')::numeric,
      computed_worked_fraction
    ) as final_worked_fraction,

    coalesce(
      nullif(after_payload ->> 'absence_fraction', '')::numeric,
      computed_absence_fraction
    ) as final_absence_fraction,

    coalesce(
      nullif(after_payload ->> 'approved_leave_fraction', '')::numeric,
      computed_approved_leave_fraction
    ) as final_approved_leave_fraction,

    coalesce(
      nullif(after_payload ->> 'half_day_fraction', '')::numeric,
      computed_half_day_fraction
    ) as final_half_day_fraction,

    coalesce(
      nullif(after_payload ->> 'tracked_minutes', '')::integer,
      computed_tracked_minutes
    ) as final_tracked_minutes,

    coalesce(
      nullif(after_payload ->> 'expected_minutes', '')::integer,
      computed_expected_minutes
    ) as final_expected_minutes
  from with_absence
)
select
  corrected.membership_id,
  corrected.organization_id,
  corrected.location_id,
  corrected.work_date,

  corrected.full_name,
  corrected.email,
  corrected.phone,

  corrected.employee_id,
  corrected.department,
  corrected.designation,
  corrected.role,
  corrected.is_owner,

  corrected.computed_day_status as raw_day_status,
  corrected.final_day_status as day_status,

  corrected.final_expected_work_fraction as expected_work_fraction,
  corrected.final_worked_fraction as worked_fraction,
  corrected.final_absence_fraction as absence_fraction,
  corrected.final_approved_leave_fraction as approved_leave_fraction,
  corrected.final_half_day_fraction as half_day_fraction,

  corrected.is_weekend,
  corrected.holiday_id is not null as is_holiday,
  corrected.attendance_record_id is not null as has_attendance,

  corrected.check_in_mode,
  corrected.check_in_at,
  corrected.check_out_at,

  corrected.late_by_minutes,
  corrected.late_review_status,

  corrected.remote_approval_status,
  corrected.missing_checkout_status,

  corrected.final_expected_minutes as expected_minutes,
  corrected.final_tracked_minutes as tracked_minutes,

  corrected.correction_id,
  corrected.correction_reason,
  corrected.correction_id is not null as is_corrected,

  jsonb_build_object(
    'holiday_id', corrected.holiday_id,
    'holiday_title', corrected.holiday_title,
    'leave_request_id', corrected.leave_request_id,
    'leave_type', corrected.leave_type,
    'half_day_request_id', corrected.half_day_request_id,
    'half', corrected.half,
    'attendance_record_id', corrected.attendance_record_id,
    'before_payload', corrected.before_payload,
    'after_payload', corrected.after_payload
  ) as detail

from corrected
order by corrected.work_date asc, corrected.full_name asc;
$$;


--
-- Name: get_performance_index(uuid, date, date, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_performance_index(p_location_id uuid, p_start_date date, p_end_date date, p_segment text DEFAULT 'employees'::text) RETURNS TABLE(membership_id uuid, full_name text, email text, phone text, employee_id text, department text, designation text, role public.membership_role, expected_days numeric, worked_days numeric, present_days numeric, approved_leave_days numeric, half_days numeric, absent_days numeric, late_days numeric, late_excused_days numeric, remote_days numeric, remote_pending_days numeric, remote_rejected_days numeric, no_show_days numeric, missing_checkout_days numeric, corrected_days numeric, pending_review_days numeric, expected_minutes integer, tracked_minutes numeric, attendance_score numeric, attendance_points numeric, attendance_percentage numeric, punctuality_score numeric, work_time_score numeric, final_score numeric, explanation jsonb)
    LANGUAGE sql STABLE
    AS $$
with daily as (
  select
    d.*,
    case
      when d.is_corrected then d.tracked_minutes::numeric
      when coalesce(d.detail->>'first_day_grace', 'false') = 'true' then d.expected_minutes::numeric
      when ar.check_in_at is not null and ar.check_out_at is not null and ar.check_out_at > ar.check_in_at
        then round((extract(epoch from (ar.check_out_at - ar.check_in_at)) / 60)::numeric, 2)
      else d.tracked_minutes::numeric
    end as performance_tracked_minutes
  from public.get_member_day_status(p_location_id, p_start_date, p_end_date, p_segment) d
  left join public.attendance_records ar
    on ar.membership_id = d.membership_id
   and ar.attendance_date = d.work_date
  where d.day_status != 'not_active'
),
agg as (
  select
    membership_id,
    max(full_name) as full_name,
    max(email) as email,
    max(phone) as phone,
    max(employee_id) as employee_id,
    max(department) as department,
    max(designation) as designation,
    max(role) as role,
    coalesce(sum(least(1::numeric, expected_work_fraction + half_day_fraction) + approved_leave_fraction), 0)::numeric as expected_days,
    coalesce(sum(worked_fraction), 0)::numeric as worked_days,
    coalesce(sum(case when worked_fraction > 0 then worked_fraction else 0 end), 0)::numeric as present_days,
    coalesce(sum(approved_leave_fraction), 0)::numeric as approved_leave_days,
    coalesce(sum(half_day_fraction), 0)::numeric as half_days,
    coalesce(sum(absence_fraction), 0)::numeric as absent_days,
    coalesce(sum(case when day_status in ('late', 'late_pending', 'late_excused') then 1 else 0 end), 0)::numeric as late_days,
    coalesce(sum(case when day_status = 'late_excused' then 1 else 0 end), 0)::numeric as late_excused_days,
    coalesce(sum(case when day_status in ('remote', 'remote_approved') then worked_fraction else 0 end), 0)::numeric as remote_days,
    coalesce(sum(case when day_status = 'remote_pending' then 1 else 0 end), 0)::numeric as remote_pending_days,
    coalesce(sum(case when day_status = 'remote_rejected' then 1 else 0 end), 0)::numeric as remote_rejected_days,
    coalesce(sum(case when day_status = 'absent' then 1 else 0 end), 0)::numeric as no_show_days,
    coalesce(sum(case when day_status = 'missing_checkout' or missing_checkout_status = 'pending' then 1 else 0 end), 0)::numeric as missing_checkout_days,
    coalesce(sum(case when is_corrected then 1 else 0 end), 0)::numeric as corrected_days,
    coalesce(sum(case when day_status in ('late_pending', 'remote_pending') or missing_checkout_status = 'pending' then 1 else 0 end), 0)::numeric as pending_review_days,
    coalesce(sum(
      case
        when expected_work_fraction > 0 then round((expected_minutes::numeric / expected_work_fraction) * least(1::numeric, expected_work_fraction + half_day_fraction))
        else 0
      end
    ), 0)::integer as expected_minutes,
    coalesce(sum(performance_tracked_minutes), 0)::numeric as tracked_minutes
  from daily
  group by membership_id
),
scores as (
  select
    agg.*,
    greatest(expected_days - approved_leave_days, 0::numeric) as effective_expected_days,
    floor(greatest(late_days - late_excused_days, 0::numeric) / 3)::numeric as late_penalty,
    round(greatest(worked_days - floor(greatest(late_days - late_excused_days, 0::numeric) / 3)::numeric - no_show_days, 0::numeric), 2) as display_worked_days,
    round((worked_days - floor(greatest(late_days - late_excused_days, 0::numeric) / 3)::numeric - absent_days - no_show_days), 2) as point_attendance_score,
    case
      when expected_minutes <= 0 then 0::numeric
      else round((tracked_minutes::numeric / expected_minutes::numeric) * 100, 2)
    end as productivity_index
  from agg
),
percentages as (
  select
    *,
    case
      when effective_expected_days <= 0 then 0::numeric
      else round((display_worked_days / effective_expected_days) * 100, 2)
    end as point_attendance_percentage
  from scores
),
finalized as (
  select
    *,
    round((point_attendance_percentage + productivity_index) / 2, 2) as performance_index
  from percentages
)
select
  membership_id,
  full_name,
  email,
  phone,
  employee_id,
  department,
  designation,
  role,
  expected_days,
  display_worked_days as worked_days,
  present_days,
  approved_leave_days,
  half_days,
  absent_days,
  late_days,
  late_excused_days,
  remote_days,
  remote_pending_days,
  remote_rejected_days,
  no_show_days,
  missing_checkout_days,
  corrected_days,
  pending_review_days,
  expected_minutes,
  tracked_minutes,
  point_attendance_percentage as attendance_score,
  point_attendance_score as attendance_points,
  point_attendance_percentage as attendance_percentage,
  late_penalty as punctuality_score,
  productivity_index as work_time_score,
  performance_index as final_score,
  jsonb_build_object(
    'formula', 'point_based_penalty_system',
    'date_range', jsonb_build_object('start_date', p_start_date, 'end_date', p_end_date),
    'expected_working_days', expected_days,
    'visible_days', display_worked_days,
    'raw_worked_days', worked_days,
    'approved_leave_days', approved_leave_days,
    'unapproved_leave_days', absent_days,
    'no_show_days', no_show_days,
    'late_penalty', late_penalty,
    'total_hours_decimal', round(tracked_minutes::numeric / 60, 2),
    'effective_expected_days', effective_expected_days,
    'expected_minutes', expected_minutes,
    'tracked_minutes', tracked_minutes,
    'attendance_score', point_attendance_score,
    'attendance_points', point_attendance_score,
    'attendance_percentage', point_attendance_percentage,
    'productivity_index', productivity_index,
    'performance_index', performance_index
  ) as explanation
from finalized
order by final_score desc, full_name asc;
$$;


--
-- Name: FUNCTION get_performance_index(p_location_id uuid, p_start_date date, p_end_date date, p_segment text); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.get_performance_index(p_location_id uuid, p_start_date date, p_end_date date, p_segment text) IS 'Office Ledger Performance Index using the point-based penalty system: attendance points, attendance percentage, productivity index, and their average. Attendance percentage uses late/no-show-penalized displayed worked days over effective expected days (expected days minus approved leave). The daily first_day_grace credit is checked before the raw check-in/check-out recompute so a graced new hire keeps full expected credit even after checking out.';


--
-- Name: is_active_member_of_location(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_active_member_of_location(p_location_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (
    select 1
    from public.app_users au
    join public.memberships m on m.id = au.active_membership_id
    where au.auth_user_id = auth.uid()
      and m.location_id = p_location_id
      and m.status = 'active'
  )
$$;


--
-- Name: is_active_member_of_org(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_active_member_of_org(p_organization_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (
    select 1
    from public.app_users au
    join public.memberships m on m.id = au.active_membership_id
    where au.auth_user_id = auth.uid()
      and m.organization_id = p_organization_id
      and m.status = 'active'
  )
$$;


--
-- Name: is_manager_of_location(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_manager_of_location(p_location_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (
    select 1
    from public.app_users au
    join public.memberships m on m.id = au.active_membership_id
    where au.auth_user_id = auth.uid()
      and m.location_id = p_location_id
      and m.status = 'active'
      and m.role = 'manager'
  )
$$;


--
-- Name: is_owner_of_org(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_owner_of_org(p_organization_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (
    select 1
    from public.app_users au
    join public.memberships m on m.id = au.active_membership_id
    where au.auth_user_id = auth.uid()
      and m.organization_id = p_organization_id
      and m.status = 'active'
      and m.role = 'manager'
      and m.is_owner = true
  )
$$;


--
-- Name: is_public_client_ip(inet); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_public_client_ip(p_ip inet) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    AS $$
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


--
-- Name: is_self_membership(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_self_membership(p_membership_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (
    select 1
    from public.memberships m
    where m.id = p_membership_id
      and m.user_id = public.current_app_user_id()
  )
$$;


--
-- Name: is_superadmin(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_superadmin() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (
    select 1
    from public.app_users au
    where au.auth_user_id = auth.uid()
      and au.system_role = 'superadmin'
  )
$$;


--
-- Name: is_valid_allowed_office_network(cidr); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_valid_allowed_office_network(p_network cidr) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    AS $$
  select case
    when p_network is null then false
    when family(p_network::inet) = 4 then public.is_public_client_ip(host(p_network)::inet) and masklen(p_network) between 24 and 32
    when family(p_network::inet) = 6 then public.is_public_client_ip(host(p_network)::inet) and masklen(p_network) between 120 and 128
    else false
  end;
$$;


--
-- Name: match_location_allowed_network(uuid, inet); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.match_location_allowed_network(p_location_id uuid, p_client_ip inet) RETURNS TABLE(allowed boolean, network_id uuid, network_label text)
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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


--
-- Name: FUNCTION match_location_allowed_network(p_location_id uuid, p_client_ip inet); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.match_location_allowed_network(p_location_id uuid, p_client_ip inet) IS 'Returns the active approved office network that contains the supplied client IP for a location.';


--
-- Name: notify_subscription_lifecycle_email(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.notify_subscription_lifecycle_email() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  recipient_membership_id uuid;
  recipient_location_id uuid;
  notification_title text;
  notification_message text;
begin
  -- `update of status` also fires when a later update merely re-lists the column
  -- (provider_response writes), so require an actual transition into 'sent'.
  if tg_op = 'UPDATE' and old.status is not distinct from new.status then
    return new;
  end if;

  if new.status <> 'sent'
     or new.event_type not in (
       'subscription_ends_in_3_days',
       'subscription_ends_today',
       'subscription_shutdown'
     ) then
    return new;
  end if;

  -- location_id matters: the client's realtime subscription filters notifications
  -- with location_id=eq.<workspace>, so a null here is delivered to nobody live.
  select membership.id, membership.location_id
    into recipient_membership_id, recipient_location_id
    from public.memberships as membership
   where membership.organization_id = new.organization_id
     and membership.user_id = new.user_id
     and membership.status = 'active'
     and membership.is_owner = true
   order by membership.created_at
   limit 1;

  if recipient_membership_id is null then
    return new;
  end if;

  notification_title := case new.event_type
    when 'subscription_shutdown' then 'Workspace services paused'
    else 'Subscription renewal reminder'
  end;
  notification_message := case new.event_type
    when 'subscription_ends_in_3_days' then 'Your subscription is ending soon. Renew it to avoid interruption.'
    when 'subscription_ends_today' then 'Your subscription period has ended. Renew during the grace period to keep access.'
    else 'The subscription grace period ended and workspace services are paused until renewal.'
  end;

  insert into public.notifications (
    organization_id,
    location_id,
    recipient_membership_id,
    source_type,
    source_id,
    title,
    message,
    href
  ) values (
    new.organization_id,
    recipient_location_id,
    recipient_membership_id,
    'subscription_lifecycle_email',
    new.id,
    notification_title,
    notification_message,
    '/billing'
  );

  return new;
exception when others then
  raise warning 'Could not create lifecycle notification for email event %: %', new.id, sqlerrm;
  return new;
end;
$$;


--
-- Name: observe_subscription_email_cron(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.observe_subscription_email_cron() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  observed_count integer;
begin
  update public.cron_health as health
     set responded_at = response.created,
         status_code = response.status_code,
         timed_out = response.timed_out,
         error_message = response.error_msg,
         response_body = left(response.content, 4000)
    from net._http_response as response
   where health.request_id = response.id
     and health.responded_at is null;

  get diagnostics observed_count = row_count;
  return observed_count;
end;
$$;


--
-- Name: prevent_append_only_update_delete(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.prevent_append_only_update_delete() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  raise exception 'This table is append-only. Updates and deletes are not allowed.';
end;
$$;


--
-- Name: purge_organization(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.purge_organization(p_org_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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


--
-- Name: FUNCTION purge_organization(p_org_id uuid); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.purge_organization(p_org_id uuid) IS 'Service-role-only organization purge. Audit-log anonymization uses a transaction-local flag that bypasses mutation guards only while the effective role is this function owner; it does not disable triggers or block unrelated tenant audit inserts.';


--
-- Name: rls_auto_enable(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.rls_auto_enable() RETURNS event_trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
  cmd record;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        EXECUTE format('alter table if exists %s enable row level security', cmd.object_identity);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$$;


--
-- Name: set_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  new.updated_at = now();
  return new;
end;
$$;


--
-- Name: update_office_network_with_active_guard(uuid, uuid, text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_office_network_with_active_guard(p_location_id uuid, p_network_id uuid, p_new_status text, p_patch jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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


--
-- Name: upsert_eod_manager_note(uuid, date, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.upsert_eod_manager_note(p_location_id uuid, p_summary_date date, p_manager_note text) RETURNS TABLE(id uuid, organization_id uuid, location_id uuid, summary_date date, snapshot jsonb, manager_note text, is_locked boolean, locked_at timestamp with time zone, updated_at timestamp with time zone)
    LANGUAGE plpgsql
    AS $$
#variable_conflict use_column
declare
  v_location public.locations%rowtype;
  v_lock_time timestamptz;
  v_snapshot jsonb;
begin
  select *
  into v_location
  from public.locations
  where public.locations.id = p_location_id;

  if not found then
    raise exception 'Location not found.';
  end if;

  v_lock_time :=
    ((p_summary_date::text || ' ' || v_location.office_end_time::text)::timestamp at time zone v_location.timezone);

  if now() >= v_lock_time then
    raise exception 'EOD manager note cannot be edited after the day is locked.';
  end if;

  v_snapshot := public.build_eod_snapshot(p_location_id, p_summary_date);

  insert into public.eod_summaries (
    organization_id,
    location_id,
    summary_date,
    snapshot,
    manager_note,
    locked_at
  )
  values (
    v_location.organization_id,
    p_location_id,
    p_summary_date,
    v_snapshot,
    p_manager_note,
    null
  )
  on conflict (location_id, summary_date)
  do update set
    snapshot = excluded.snapshot,
    manager_note = excluded.manager_note,
    updated_at = now()
  where public.eod_summaries.locked_at is null;

  return query
  select
    e.id,
    e.organization_id,
    e.location_id,
    e.summary_date,
    e.snapshot,
    e.manager_note,
    e.locked_at is not null as is_locked,
    e.locked_at,
    e.updated_at
  from public.eod_summaries e
  where e.location_id = p_location_id
    and e.summary_date = p_summary_date;
end;
$$;


--
-- Name: announcements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.announcements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    location_id uuid NOT NULL,
    created_by_membership_id uuid NOT NULL,
    title text NOT NULL,
    content text NOT NULL,
    audience public.announcement_audience DEFAULT 'all'::public.announcement_audience NOT NULL,
    department text,
    is_pinned boolean DEFAULT false NOT NULL,
    expires_at timestamp with time zone,
    archived_at timestamp with time zone,
    archived_by_membership_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT announcements_archive_fields_valid CHECK (((archived_at IS NULL) OR (archived_by_membership_id IS NOT NULL))),
    CONSTRAINT announcements_content_not_blank CHECK ((length(TRIM(BOTH FROM content)) > 0)),
    CONSTRAINT announcements_department_audience_valid CHECK (((audience <> 'department'::public.announcement_audience) OR ((department IS NOT NULL) AND (length(TRIM(BOTH FROM department)) > 0)))),
    CONSTRAINT announcements_title_not_blank CHECK ((length(TRIM(BOTH FROM title)) > 0))
);


--
-- Name: app_users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.app_users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    auth_user_id uuid NOT NULL,
    full_name text NOT NULL,
    email text NOT NULL,
    phone text NOT NULL,
    system_role public.system_role,
    active_membership_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT app_users_email_basic_format CHECK ((POSITION(('@'::text) IN (email)) > 1)),
    CONSTRAINT app_users_email_not_blank CHECK ((length(TRIM(BOTH FROM email)) > 0)),
    CONSTRAINT app_users_full_name_not_blank CHECK ((length(TRIM(BOTH FROM full_name)) > 0)),
    CONSTRAINT app_users_phone_not_blank CHECK ((length(TRIM(BOTH FROM phone)) > 0))
);


--
-- Name: attendance_checkin_attempts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.attendance_checkin_attempts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    location_id uuid NOT NULL,
    membership_id uuid NOT NULL,
    attempted_mode text NOT NULL,
    client_ip inet,
    client_ip_masked text,
    allowed boolean DEFAULT false NOT NULL,
    reason_code text NOT NULL,
    reason_message text NOT NULL,
    user_agent text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT attendance_checkin_attempts_mode_check CHECK ((attempted_mode = ANY (ARRAY['office'::text, 'remote'::text])))
);


--
-- Name: TABLE attendance_checkin_attempts; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.attendance_checkin_attempts IS 'Audit-friendly log of allowed and blocked attendance check-in attempts.';


--
-- Name: attendance_records; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.attendance_records (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    location_id uuid NOT NULL,
    membership_id uuid NOT NULL,
    attendance_date date NOT NULL,
    check_in_mode public.check_in_mode NOT NULL,
    check_in_at timestamp with time zone NOT NULL,
    check_out_at timestamp with time zone,
    late_by_minutes integer DEFAULT 0 NOT NULL,
    late_reason text,
    late_review_status public.late_review_status DEFAULT 'not_required'::public.late_review_status NOT NULL,
    late_reviewed_by_membership_id uuid,
    late_reviewed_at timestamp with time zone,
    remote_reason text,
    remote_approval_status public.remote_approval_status DEFAULT 'not_required'::public.remote_approval_status NOT NULL,
    remote_reviewed_by_membership_id uuid,
    remote_reviewed_at timestamp with time zone,
    remote_rejection_note text,
    missing_checkout_status public.missing_checkout_status DEFAULT 'not_required'::public.missing_checkout_status NOT NULL,
    missing_checkout_reviewed_by_membership_id uuid,
    missing_checkout_reviewed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    check_in_ip inet,
    check_in_ip_masked text,
    office_network_id uuid,
    network_verification_status text DEFAULT 'not_checked'::text NOT NULL,
    network_verification_message text,
    check_in_user_agent text,
    CONSTRAINT attendance_checkout_after_checkin CHECK (((check_out_at IS NULL) OR (check_out_at > check_in_at))),
    CONSTRAINT attendance_late_minutes_valid CHECK ((late_by_minutes >= 0)),
    CONSTRAINT attendance_late_review_fields_valid CHECK (((late_review_status <> ALL (ARRAY['excused'::public.late_review_status, 'kept_late'::public.late_review_status])) OR ((late_reviewed_by_membership_id IS NOT NULL) AND (late_reviewed_at IS NOT NULL)))),
    CONSTRAINT attendance_missing_checkout_review_fields_valid CHECK (((missing_checkout_status <> 'reviewed'::public.missing_checkout_status) OR ((missing_checkout_reviewed_by_membership_id IS NOT NULL) AND (missing_checkout_reviewed_at IS NOT NULL)))),
    CONSTRAINT attendance_office_has_no_remote_review CHECK (((check_in_mode = 'remote'::public.check_in_mode) OR (remote_approval_status = 'not_required'::public.remote_approval_status))),
    CONSTRAINT attendance_records_network_verification_status_check CHECK ((network_verification_status = ANY (ARRAY['not_checked'::text, 'approved_office_network'::text, 'not_approved_office_network'::text, 'unusable_client_ip'::text, 'protection_disabled'::text, 'remote_allowed'::text, 'remote_blocked'::text, 'owner_exempt'::text]))),
    CONSTRAINT attendance_remote_review_fields_valid CHECK (((remote_approval_status <> ALL (ARRAY['approved'::public.remote_approval_status, 'rejected'::public.remote_approval_status])) OR ((remote_reviewed_by_membership_id IS NOT NULL) AND (remote_reviewed_at IS NOT NULL))))
);


--
-- Name: audit_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid,
    location_id uuid,
    actor_membership_id uuid,
    actor_user_id uuid,
    action text NOT NULL,
    target_type text NOT NULL,
    target_id uuid,
    before_payload jsonb,
    after_payload jsonb,
    reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    actor_label text,
    CONSTRAINT audit_logs_action_not_blank CHECK ((length(TRIM(BOTH FROM action)) > 0)),
    CONSTRAINT audit_logs_after_payload_object CHECK (((after_payload IS NULL) OR (jsonb_typeof(after_payload) = 'object'::text))),
    CONSTRAINT audit_logs_before_payload_object CHECK (((before_payload IS NULL) OR (jsonb_typeof(before_payload) = 'object'::text))),
    CONSTRAINT audit_logs_target_type_not_blank CHECK ((length(TRIM(BOTH FROM target_type)) > 0))
);


--
-- Name: COLUMN audit_logs.actor_label; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.audit_logs.actor_label IS 'Stable non-user principal label for platform actions whose actor has no app_users row.';


--
-- Name: billing_plans; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.billing_plans (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    description text,
    amount numeric(12,2) NOT NULL,
    currency text DEFAULT 'BDT'::text NOT NULL,
    "interval" text DEFAULT 'month'::text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT billing_plans_amount_positive_check CHECK ((amount > (0)::numeric)),
    CONSTRAINT billing_plans_currency_check CHECK ((currency = 'BDT'::text)),
    CONSTRAINT billing_plans_interval_check CHECK (("interval" = ANY (ARRAY['month'::text, 'year'::text])))
);


--
-- Name: TABLE billing_plans; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.billing_plans IS 'Workspace subscription plans available through SSLCommerz.';


--
-- Name: complaints; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.complaints (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    location_id uuid NOT NULL,
    created_by_membership_id uuid NOT NULL,
    title text NOT NULL,
    description text NOT NULL,
    category public.complaint_category DEFAULT 'general'::public.complaint_category NOT NULL,
    is_anonymous boolean DEFAULT false NOT NULL,
    status public.complaint_status DEFAULT 'new'::public.complaint_status NOT NULL,
    reviewed_by_membership_id uuid,
    reviewed_at timestamp with time zone,
    resolution_note text,
    resolved_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT complaints_description_not_blank CHECK ((length(TRIM(BOTH FROM description)) > 0)),
    CONSTRAINT complaints_resolved_fields_valid CHECK (((status <> 'resolved'::public.complaint_status) OR (resolved_at IS NOT NULL))),
    CONSTRAINT complaints_review_fields_valid CHECK (((status = 'new'::public.complaint_status) OR ((reviewed_by_membership_id IS NOT NULL) AND (reviewed_at IS NOT NULL)))),
    CONSTRAINT complaints_title_not_blank CHECK ((length(TRIM(BOTH FROM title)) > 0))
);


--
-- Name: cron_health; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cron_health (
    request_id bigint NOT NULL,
    job_name text NOT NULL,
    requested_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    responded_at timestamp with time zone,
    status_code integer,
    timed_out boolean,
    error_message text,
    response_body text
);


--
-- Name: deletion_cleanup_tasks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.deletion_cleanup_tasks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    resource_type text NOT NULL,
    resource_id text,
    config jsonb DEFAULT '{}'::jsonb,
    status text DEFAULT 'pending'::text,
    retry_count integer DEFAULT 0,
    max_retries integer DEFAULT 3,
    last_error text,
    created_at timestamp with time zone DEFAULT now(),
    completed_at timestamp with time zone,
    CONSTRAINT deletion_cleanup_tasks_resource_type_check CHECK ((resource_type = ANY (ARRAY['auth_user'::text, 's3_prefix'::text, 'stripe_customer'::text, 'other'::text]))),
    CONSTRAINT deletion_cleanup_tasks_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'processing'::text, 'completed'::text, 'failed'::text])))
);


--
-- Name: TABLE deletion_cleanup_tasks; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.deletion_cleanup_tasks IS 'Outbox for async post-purge cleanup tasks (auth user flagging, etc.). Rows survive org deletion via plain uuid column.';


--
-- Name: email_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.email_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_type text NOT NULL,
    recipient_email text NOT NULL,
    recipient_name text,
    subject text NOT NULL,
    idempotency_key text NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    organization_id uuid,
    user_id uuid,
    transaction_id uuid,
    subscription_id uuid,
    provider_response jsonb,
    error_message text,
    sent_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT email_events_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'sent'::text, 'failed'::text, 'skipped'::text])))
);


--
-- Name: TABLE email_events; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.email_events IS 'Server-only transactional email audit log and idempotency ledger.';


--
-- Name: eod_summaries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.eod_summaries (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    location_id uuid NOT NULL,
    summary_date date NOT NULL,
    snapshot jsonb DEFAULT '{}'::jsonb NOT NULL,
    manager_note text,
    locked_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT eod_snapshot_is_object CHECK ((jsonb_typeof(snapshot) = 'object'::text))
);


--
-- Name: half_day_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.half_day_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    location_id uuid NOT NULL,
    requester_membership_id uuid NOT NULL,
    request_date date NOT NULL,
    half public.half_day_period NOT NULL,
    reason text NOT NULL,
    status public.request_status DEFAULT 'pending'::public.request_status NOT NULL,
    reviewed_by_membership_id uuid,
    reviewed_at timestamp with time zone,
    review_note text,
    rejection_note text,
    cancelled_by_membership_id uuid,
    cancelled_at timestamp with time zone,
    cancellation_note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT half_day_cancel_fields_valid CHECK (((status <> 'cancelled'::public.request_status) OR ((cancelled_by_membership_id IS NOT NULL) AND (cancelled_at IS NOT NULL)))),
    CONSTRAINT half_day_reason_not_blank CHECK ((length(TRIM(BOTH FROM reason)) > 0)),
    CONSTRAINT half_day_rejection_note_valid CHECK (((status <> 'rejected'::public.request_status) OR (rejection_note IS NOT NULL))),
    CONSTRAINT half_day_review_fields_valid CHECK (((status <> ALL (ARRAY['approved'::public.request_status, 'rejected'::public.request_status])) OR ((reviewed_by_membership_id IS NOT NULL) AND (reviewed_at IS NOT NULL))))
);


--
-- Name: holiday_change_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.holiday_change_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    location_id uuid NOT NULL,
    holiday_id uuid,
    action public.holiday_change_action NOT NULL,
    requested_date date,
    requested_title text,
    requested_note text,
    status public.request_status DEFAULT 'pending'::public.request_status NOT NULL,
    requested_by_membership_id uuid NOT NULL,
    reviewed_by_membership_id uuid,
    reviewed_at timestamp with time zone,
    rejection_note text,
    cancelled_by_membership_id uuid,
    cancelled_at timestamp with time zone,
    cancellation_note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT holiday_change_action_target_valid CHECK ((((action = 'create'::public.holiday_change_action) AND (holiday_id IS NULL)) OR ((action = ANY (ARRAY['edit'::public.holiday_change_action, 'remove'::public.holiday_change_action])) AND (holiday_id IS NOT NULL)))),
    CONSTRAINT holiday_change_cancel_fields_valid CHECK (((status <> 'cancelled'::public.request_status) OR ((cancelled_by_membership_id IS NOT NULL) AND (cancelled_at IS NOT NULL)))),
    CONSTRAINT holiday_change_create_edit_data_valid CHECK (((action = 'remove'::public.holiday_change_action) OR ((requested_date IS NOT NULL) AND (requested_title IS NOT NULL) AND (length(TRIM(BOTH FROM requested_title)) > 0)))),
    CONSTRAINT holiday_change_rejection_note_valid CHECK (((status <> 'rejected'::public.request_status) OR (rejection_note IS NOT NULL))),
    CONSTRAINT holiday_change_review_fields_valid CHECK (((status <> ALL (ARRAY['approved'::public.request_status, 'rejected'::public.request_status])) OR ((reviewed_by_membership_id IS NOT NULL) AND (reviewed_at IS NOT NULL))))
);


--
-- Name: leave_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.leave_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    location_id uuid NOT NULL,
    requester_membership_id uuid NOT NULL,
    leave_type public.leave_type NOT NULL,
    start_date date NOT NULL,
    end_date date NOT NULL,
    reason text NOT NULL,
    status public.request_status DEFAULT 'pending'::public.request_status NOT NULL,
    requested_day_count numeric(6,2) DEFAULT 0 NOT NULL,
    reviewed_by_membership_id uuid,
    reviewed_at timestamp with time zone,
    review_note text,
    rejection_note text,
    cancelled_by_membership_id uuid,
    cancelled_at timestamp with time zone,
    cancellation_note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT leave_cancel_fields_valid CHECK (((status <> 'cancelled'::public.request_status) OR ((cancelled_by_membership_id IS NOT NULL) AND (cancelled_at IS NOT NULL)))),
    CONSTRAINT leave_dates_valid CHECK ((end_date >= start_date)),
    CONSTRAINT leave_reason_not_blank CHECK ((length(TRIM(BOTH FROM reason)) > 0)),
    CONSTRAINT leave_rejection_note_valid CHECK (((status <> 'rejected'::public.request_status) OR (rejection_note IS NOT NULL))),
    CONSTRAINT leave_requested_day_count_valid CHECK ((requested_day_count >= (0)::numeric)),
    CONSTRAINT leave_review_fields_valid CHECK (((status <> ALL (ARRAY['approved'::public.request_status, 'rejected'::public.request_status])) OR ((reviewed_by_membership_id IS NOT NULL) AND (reviewed_at IS NOT NULL))))
);


--
-- Name: location_allowed_networks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.location_allowed_networks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    location_id uuid NOT NULL,
    label text NOT NULL,
    network_cidr cidr NOT NULL,
    source text DEFAULT 'current_ip'::text NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    created_by_membership_id uuid,
    last_verified_at timestamp with time zone,
    last_verified_ip inet,
    note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT location_allowed_networks_source_check CHECK ((source = ANY (ARRAY['current_ip'::text, 'manual'::text]))),
    CONSTRAINT location_allowed_networks_status_check CHECK ((status = ANY (ARRAY['active'::text, 'disabled'::text, 'deleted'::text]))),
    CONSTRAINT location_allowed_networks_valid_cidr_check CHECK (((status = 'deleted'::text) OR public.is_valid_allowed_office_network(network_cidr)))
);


--
-- Name: TABLE location_allowed_networks; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.location_allowed_networks IS 'Approved public IP addresses or CIDR ranges that allow office check-in for a location.';


--
-- Name: locations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.locations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    name text NOT NULL,
    address text NOT NULL,
    timezone text DEFAULT 'Asia/Dhaka'::text NOT NULL,
    office_start_time time without time zone NOT NULL,
    office_end_time time without time zone NOT NULL,
    weekend_days smallint[] DEFAULT ARRAY[(5)::smallint, (6)::smallint] NOT NULL,
    late_threshold_minutes integer DEFAULT 15 NOT NULL,
    require_late_reason boolean DEFAULT false NOT NULL,
    remote_work_allowed boolean DEFAULT false NOT NULL,
    remote_days_per_week integer DEFAULT 0 NOT NULL,
    require_remote_approval boolean DEFAULT false NOT NULL,
    require_remote_reason boolean DEFAULT false NOT NULL,
    paid_sick_leaves_per_year integer DEFAULT 0 NOT NULL,
    paid_casual_leaves_per_year integer DEFAULT 0 NOT NULL,
    invite_code text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    office_network_checkin_enabled boolean DEFAULT false NOT NULL,
    scheduled_breaks jsonb DEFAULT '[]'::jsonb NOT NULL,
    CONSTRAINT locations_address_not_blank CHECK ((length(TRIM(BOTH FROM address)) > 0)),
    CONSTRAINT locations_invite_code_not_blank CHECK ((length(TRIM(BOTH FROM invite_code)) > 0)),
    CONSTRAINT locations_late_threshold_valid CHECK ((late_threshold_minutes >= 0)),
    CONSTRAINT locations_leave_policy_valid CHECK (((paid_sick_leaves_per_year >= 0) AND (paid_casual_leaves_per_year >= 0))),
    CONSTRAINT locations_name_not_blank CHECK ((length(TRIM(BOTH FROM name)) > 0)),
    CONSTRAINT locations_office_time_valid CHECK ((office_end_time > office_start_time)),
    CONSTRAINT locations_remote_days_valid CHECK (((remote_days_per_week >= 0) AND (remote_days_per_week <= 7))),
    CONSTRAINT locations_timezone_not_blank CHECK ((length(TRIM(BOTH FROM timezone)) > 0)),
    CONSTRAINT locations_weekend_days_valid CHECK (((weekend_days <@ ARRAY[(0)::smallint, (1)::smallint, (2)::smallint, (3)::smallint, (4)::smallint, (5)::smallint, (6)::smallint]) AND (cardinality(weekend_days) <= 7)))
);


--
-- Name: COLUMN locations.office_network_checkin_enabled; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.locations.office_network_checkin_enabled IS 'When true, office check-in must come from an active approved office network for this location.';


--
-- Name: meetings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.meetings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    location_id uuid NOT NULL,
    created_by_membership_id uuid NOT NULL,
    title text NOT NULL,
    meeting_date date NOT NULL,
    start_time time without time zone NOT NULL,
    end_time time without time zone NOT NULL,
    description text,
    meeting_link text,
    status public.meeting_status DEFAULT 'scheduled'::public.meeting_status NOT NULL,
    cancelled_at timestamp with time zone,
    cancelled_by_membership_id uuid,
    cancellation_note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT meetings_cancel_fields_valid CHECK (((status <> 'cancelled'::public.meeting_status) OR ((cancelled_at IS NOT NULL) AND (cancelled_by_membership_id IS NOT NULL)))),
    CONSTRAINT meetings_time_valid CHECK ((end_time > start_time)),
    CONSTRAINT meetings_title_not_blank CHECK ((length(TRIM(BOTH FROM title)) > 0))
);


--
-- Name: memberships; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.memberships (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    organization_id uuid NOT NULL,
    location_id uuid NOT NULL,
    employee_id text,
    department text,
    designation text,
    joining_date date,
    role public.membership_role DEFAULT 'employee'::public.membership_role NOT NULL,
    is_owner boolean DEFAULT false NOT NULL,
    status public.membership_status DEFAULT 'pending'::public.membership_status NOT NULL,
    invite_code_used text,
    approved_by_membership_id uuid,
    approved_at timestamp with time zone,
    rejected_by_membership_id uuid,
    rejected_at timestamp with time zone,
    rejection_note text,
    deactivated_by_membership_id uuid,
    deactivated_at timestamp with time zone,
    deactivation_note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    address text,
    blood_group text,
    CONSTRAINT memberships_active_requires_approved_at CHECK (((status <> 'active'::public.membership_status) OR (approved_at IS NOT NULL))),
    CONSTRAINT memberships_blood_group_check CHECK (((blood_group IS NULL) OR (blood_group = ANY (ARRAY['A+'::text, 'A-'::text, 'B+'::text, 'B-'::text, 'AB+'::text, 'AB-'::text, 'O+'::text, 'O-'::text])))),
    CONSTRAINT memberships_deactivated_requires_deactivated_at CHECK (((status <> 'deactivated'::public.membership_status) OR (deactivated_at IS NOT NULL))),
    CONSTRAINT memberships_department_not_blank CHECK (((department IS NULL) OR (length(TRIM(BOTH FROM department)) > 0))),
    CONSTRAINT memberships_designation_not_blank CHECK (((designation IS NULL) OR (length(TRIM(BOTH FROM designation)) > 0))),
    CONSTRAINT memberships_employee_id_not_blank CHECK (((employee_id IS NULL) OR (length(TRIM(BOTH FROM employee_id)) > 0))),
    CONSTRAINT memberships_owner_must_be_manager CHECK (((is_owner = false) OR (role = 'manager'::public.membership_role))),
    CONSTRAINT memberships_rejected_requires_rejected_at CHECK (((status <> 'rejected'::public.membership_status) OR (rejected_at IS NOT NULL)))
);


--
-- Name: notifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    location_id uuid NOT NULL,
    recipient_membership_id uuid NOT NULL,
    source_type text NOT NULL,
    source_id uuid,
    title text NOT NULL,
    message text NOT NULL,
    href text,
    read_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT notifications_message_not_blank CHECK ((length(TRIM(BOTH FROM message)) > 0)),
    CONSTRAINT notifications_source_type_not_blank CHECK ((length(TRIM(BOTH FROM source_type)) > 0)),
    CONSTRAINT notifications_title_not_blank CHECK ((length(TRIM(BOTH FROM title)) > 0))
);


--
-- Name: office_holidays; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.office_holidays (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    location_id uuid NOT NULL,
    holiday_date date NOT NULL,
    title text NOT NULL,
    note text,
    is_active boolean DEFAULT true NOT NULL,
    created_by_membership_id uuid NOT NULL,
    approved_by_membership_id uuid,
    approved_at timestamp with time zone,
    removed_by_membership_id uuid,
    removed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT holidays_removed_fields_valid CHECK (((is_active = true) OR ((removed_by_membership_id IS NOT NULL) AND (removed_at IS NOT NULL)))),
    CONSTRAINT holidays_title_not_blank CHECK ((length(TRIM(BOTH FROM title)) > 0))
);


--
-- Name: organization_subscriptions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.organization_subscriptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    plan_id uuid NOT NULL,
    status text DEFAULT 'inactive'::text NOT NULL,
    current_period_start timestamp with time zone,
    current_period_end timestamp with time zone,
    latest_transaction_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT organization_subscriptions_status_check CHECK ((status = ANY (ARRAY['inactive'::text, 'active'::text, 'past_due'::text, 'cancelled'::text])))
);


--
-- Name: TABLE organization_subscriptions; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.organization_subscriptions IS 'Current billing state for each organization.';


--
-- Name: organization_support_notes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.organization_support_notes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    note text NOT NULL,
    tags text[] DEFAULT '{}'::text[] NOT NULL,
    created_by_user_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE organization_support_notes; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.organization_support_notes IS 'Internal-only superadmin support notes for tenant operations.';


--
-- Name: organizations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.organizations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    billing_email text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_by_user_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    platform_status text DEFAULT 'active'::text NOT NULL,
    suspended_at timestamp with time zone,
    suspended_by_user_id uuid,
    suspension_reason text,
    internal_tags text[] DEFAULT '{}'::text[] NOT NULL,
    internal_note text,
    suspended_by_actor_label text,
    CONSTRAINT organizations_billing_email_basic_format CHECK ((POSITION(('@'::text) IN (billing_email)) > 1)),
    CONSTRAINT organizations_billing_email_not_blank CHECK ((length(TRIM(BOTH FROM billing_email)) > 0)),
    CONSTRAINT organizations_name_not_blank CHECK ((length(TRIM(BOTH FROM name)) > 0)),
    CONSTRAINT organizations_platform_status_check CHECK ((platform_status = ANY (ARRAY['active'::text, 'suspended'::text, 'deleted'::text, 'purging'::text])))
);


--
-- Name: COLUMN organizations.platform_status; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.organizations.platform_status IS 'Internal platform lifecycle status: active, suspended, deleted, or purging.';


--
-- Name: COLUMN organizations.internal_tags; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.organizations.internal_tags IS 'Internal-only tags for support and operations filtering.';


--
-- Name: COLUMN organizations.suspended_by_actor_label; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.organizations.suspended_by_actor_label IS 'Stable non-user principal label that last suspended this organization.';


--
-- Name: payment_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid,
    transaction_id uuid,
    event_type text NOT NULL,
    payload jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE payment_events; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.payment_events IS 'Append-only callback/IPN/payment lifecycle events.';


--
-- Name: payment_transactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_transactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid,
    plan_id uuid,
    initiated_by_membership_id uuid,
    tran_id text NOT NULL,
    session_key text,
    val_id text,
    amount numeric(12,2) NOT NULL,
    currency text DEFAULT 'BDT'::text NOT NULL,
    status text DEFAULT 'initiated'::text NOT NULL,
    gateway_page_url text,
    sslcommerz_payload jsonb,
    callback_payload jsonb,
    validated_payload jsonb,
    failure_reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    validated_at timestamp with time zone,
    CONSTRAINT payment_transactions_amount_positive_check CHECK ((amount > (0)::numeric)),
    CONSTRAINT payment_transactions_currency_check CHECK ((currency = 'BDT'::text)),
    CONSTRAINT payment_transactions_status_check CHECK ((status = ANY (ARRAY['initiated'::text, 'pending'::text, 'valid'::text, 'validated'::text, 'failed'::text, 'cancelled'::text, 'expired'::text, 'mismatched'::text, 'risk_hold'::text])))
);


--
-- Name: TABLE payment_transactions; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.payment_transactions IS 'SSLCommerz transaction records and validation payloads.';


--
-- Name: record_corrections; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.record_corrections (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    location_id uuid NOT NULL,
    membership_id uuid NOT NULL,
    correction_date date NOT NULL,
    correction_scope public.correction_scope DEFAULT 'performance_day'::public.correction_scope NOT NULL,
    source_type public.correction_source_type DEFAULT 'manual'::public.correction_source_type NOT NULL,
    source_id uuid,
    before_payload jsonb NOT NULL,
    after_payload jsonb NOT NULL,
    reason text NOT NULL,
    created_by_membership_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT record_corrections_payloads_are_objects CHECK (((jsonb_typeof(before_payload) = 'object'::text) AND (jsonb_typeof(after_payload) = 'object'::text))),
    CONSTRAINT record_corrections_reason_not_blank CHECK ((length(TRIM(BOTH FROM reason)) > 0))
);


--
-- Name: tasks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tasks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    location_id uuid NOT NULL,
    title text NOT NULL,
    description text,
    status public.task_status DEFAULT 'todo'::public.task_status NOT NULL,
    priority public.task_priority DEFAULT 'medium'::public.task_priority NOT NULL,
    deadline date,
    assigned_to_membership_id uuid,
    assigned_by_membership_id uuid NOT NULL,
    archived_at timestamp with time zone,
    archived_by_membership_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT tasks_archive_fields_valid CHECK (((archived_at IS NULL) OR (archived_by_membership_id IS NOT NULL))),
    CONSTRAINT tasks_title_not_blank CHECK ((length(TRIM(BOTH FROM title)) > 0))
);


--
-- Name: used_purge_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.used_purge_tokens (
    token_hash text NOT NULL,
    organization_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    used_at timestamp with time zone DEFAULT now()
);


--
-- Name: TABLE used_purge_tokens; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.used_purge_tokens IS 'HMAC-SHA256 token hashes for replay protection during the double-confirmation purge flow.';


--
-- Name: announcements announcements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.announcements
    ADD CONSTRAINT announcements_pkey PRIMARY KEY (id);


--
-- Name: app_users app_users_auth_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_users
    ADD CONSTRAINT app_users_auth_user_id_key UNIQUE (auth_user_id);


--
-- Name: app_users app_users_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_users
    ADD CONSTRAINT app_users_email_key UNIQUE (email);


--
-- Name: app_users app_users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_users
    ADD CONSTRAINT app_users_pkey PRIMARY KEY (id);


--
-- Name: attendance_checkin_attempts attendance_checkin_attempts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_checkin_attempts
    ADD CONSTRAINT attendance_checkin_attempts_pkey PRIMARY KEY (id);


--
-- Name: attendance_records attendance_one_record_per_member_date; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_records
    ADD CONSTRAINT attendance_one_record_per_member_date UNIQUE (membership_id, attendance_date);


--
-- Name: attendance_records attendance_records_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_records
    ADD CONSTRAINT attendance_records_pkey PRIMARY KEY (id);


--
-- Name: audit_logs audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_pkey PRIMARY KEY (id);


--
-- Name: billing_plans billing_plans_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.billing_plans
    ADD CONSTRAINT billing_plans_code_key UNIQUE (code);


--
-- Name: billing_plans billing_plans_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.billing_plans
    ADD CONSTRAINT billing_plans_pkey PRIMARY KEY (id);


--
-- Name: complaints complaints_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.complaints
    ADD CONSTRAINT complaints_pkey PRIMARY KEY (id);


--
-- Name: cron_health cron_health_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cron_health
    ADD CONSTRAINT cron_health_pkey PRIMARY KEY (request_id);


--
-- Name: deletion_cleanup_tasks deletion_cleanup_tasks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deletion_cleanup_tasks
    ADD CONSTRAINT deletion_cleanup_tasks_pkey PRIMARY KEY (id);


--
-- Name: email_events email_events_idempotency_key_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_events
    ADD CONSTRAINT email_events_idempotency_key_unique UNIQUE (idempotency_key);


--
-- Name: email_events email_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_events
    ADD CONSTRAINT email_events_pkey PRIMARY KEY (id);


--
-- Name: email_otps email_otps_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_otps
    ADD CONSTRAINT email_otps_pkey PRIMARY KEY (id);


--
-- Name: eod_summaries eod_summaries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eod_summaries
    ADD CONSTRAINT eod_summaries_pkey PRIMARY KEY (id);


--
-- Name: half_day_requests half_day_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.half_day_requests
    ADD CONSTRAINT half_day_requests_pkey PRIMARY KEY (id);


--
-- Name: holiday_change_requests holiday_change_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.holiday_change_requests
    ADD CONSTRAINT holiday_change_requests_pkey PRIMARY KEY (id);


--
-- Name: leave_requests leave_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leave_requests
    ADD CONSTRAINT leave_requests_pkey PRIMARY KEY (id);


--
-- Name: location_allowed_networks location_allowed_networks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.location_allowed_networks
    ADD CONSTRAINT location_allowed_networks_pkey PRIMARY KEY (id);


--
-- Name: locations locations_org_id_pair_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.locations
    ADD CONSTRAINT locations_org_id_pair_unique UNIQUE (organization_id, id);


--
-- Name: locations locations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.locations
    ADD CONSTRAINT locations_pkey PRIMARY KEY (id);


--
-- Name: meetings meetings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.meetings
    ADD CONSTRAINT meetings_pkey PRIMARY KEY (id);


--
-- Name: memberships memberships_org_location_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT memberships_org_location_id_unique UNIQUE (organization_id, location_id, id);


--
-- Name: memberships memberships_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT memberships_pkey PRIMARY KEY (id);


--
-- Name: notifications notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);


--
-- Name: office_holidays office_holidays_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.office_holidays
    ADD CONSTRAINT office_holidays_pkey PRIMARY KEY (id);


--
-- Name: organization_subscriptions organization_subscriptions_org_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organization_subscriptions
    ADD CONSTRAINT organization_subscriptions_org_unique UNIQUE (organization_id);


--
-- Name: organization_subscriptions organization_subscriptions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organization_subscriptions
    ADD CONSTRAINT organization_subscriptions_pkey PRIMARY KEY (id);


--
-- Name: organization_support_notes organization_support_notes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organization_support_notes
    ADD CONSTRAINT organization_support_notes_pkey PRIMARY KEY (id);


--
-- Name: organizations organizations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organizations
    ADD CONSTRAINT organizations_pkey PRIMARY KEY (id);


--
-- Name: payment_events payment_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_events
    ADD CONSTRAINT payment_events_pkey PRIMARY KEY (id);


--
-- Name: payment_transactions payment_transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_transactions
    ADD CONSTRAINT payment_transactions_pkey PRIMARY KEY (id);


--
-- Name: payment_transactions payment_transactions_tran_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_transactions
    ADD CONSTRAINT payment_transactions_tran_id_key UNIQUE (tran_id);


--
-- Name: record_corrections record_corrections_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.record_corrections
    ADD CONSTRAINT record_corrections_pkey PRIMARY KEY (id);


--
-- Name: tasks tasks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_pkey PRIMARY KEY (id);


--
-- Name: used_purge_tokens used_purge_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.used_purge_tokens
    ADD CONSTRAINT used_purge_tokens_pkey PRIMARY KEY (token_hash);


--
-- Name: announcements_active_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX announcements_active_idx ON public.announcements USING btree (location_id, archived_at, expires_at);


--
-- Name: announcements_audience_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX announcements_audience_idx ON public.announcements USING btree (location_id, audience);


--
-- Name: announcements_location_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX announcements_location_created_idx ON public.announcements USING btree (location_id, created_at DESC);


--
-- Name: attendance_checkin_attempts_location_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX attendance_checkin_attempts_location_created_idx ON public.attendance_checkin_attempts USING btree (location_id, created_at DESC);


--
-- Name: attendance_checkin_attempts_member_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX attendance_checkin_attempts_member_created_idx ON public.attendance_checkin_attempts USING btree (membership_id, created_at DESC);


--
-- Name: attendance_late_pending_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX attendance_late_pending_idx ON public.attendance_records USING btree (location_id, late_review_status) WHERE (late_review_status = 'pending'::public.late_review_status);


--
-- Name: attendance_location_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX attendance_location_date_idx ON public.attendance_records USING btree (location_id, attendance_date);


--
-- Name: attendance_membership_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX attendance_membership_date_idx ON public.attendance_records USING btree (membership_id, attendance_date);


--
-- Name: attendance_missing_checkout_pending_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX attendance_missing_checkout_pending_idx ON public.attendance_records USING btree (location_id, missing_checkout_status) WHERE (missing_checkout_status = 'pending'::public.missing_checkout_status);


--
-- Name: attendance_records_office_network_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX attendance_records_office_network_idx ON public.attendance_records USING btree (office_network_id);


--
-- Name: attendance_remote_pending_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX attendance_remote_pending_idx ON public.attendance_records USING btree (location_id, remote_approval_status) WHERE (remote_approval_status = 'pending'::public.remote_approval_status);


--
-- Name: audit_logs_action_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX audit_logs_action_idx ON public.audit_logs USING btree (action, created_at DESC);


--
-- Name: audit_logs_actor_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX audit_logs_actor_idx ON public.audit_logs USING btree (actor_membership_id, created_at DESC);


--
-- Name: audit_logs_location_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX audit_logs_location_created_idx ON public.audit_logs USING btree (location_id, created_at DESC);


--
-- Name: audit_logs_org_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX audit_logs_org_created_idx ON public.audit_logs USING btree (organization_id, created_at DESC);


--
-- Name: audit_logs_target_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX audit_logs_target_idx ON public.audit_logs USING btree (target_type, target_id);


--
-- Name: complaints_creator_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX complaints_creator_idx ON public.complaints USING btree (created_by_membership_id, created_at DESC);


--
-- Name: complaints_location_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX complaints_location_status_idx ON public.complaints USING btree (location_id, status);


--
-- Name: complaints_open_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX complaints_open_idx ON public.complaints USING btree (location_id, created_at) WHERE (status = ANY (ARRAY['new'::public.complaint_status, 'reviewing'::public.complaint_status]));


--
-- Name: cron_health_job_responded_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cron_health_job_responded_idx ON public.cron_health USING btree (job_name, responded_at DESC);


--
-- Name: email_events_event_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX email_events_event_created_idx ON public.email_events USING btree (event_type, created_at DESC);


--
-- Name: email_events_org_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX email_events_org_created_idx ON public.email_events USING btree (organization_id, created_at DESC);


--
-- Name: email_events_status_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX email_events_status_created_idx ON public.email_events USING btree (status, created_at DESC);


--
-- Name: email_otps_active_email_purpose_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX email_otps_active_email_purpose_idx ON public.email_otps USING btree (email, purpose) WHERE (consumed_at IS NULL);


--
-- Name: email_otps_active_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX email_otps_active_idx ON public.email_otps USING btree (email, purpose, expires_at DESC) WHERE (consumed_at IS NULL);


--
-- Name: email_otps_email_purpose_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX email_otps_email_purpose_created_idx ON public.email_otps USING btree (email, purpose, created_at DESC);


--
-- Name: eod_location_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX eod_location_date_idx ON public.eod_summaries USING btree (location_id, summary_date DESC);


--
-- Name: eod_locked_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX eod_locked_idx ON public.eod_summaries USING btree (location_id, locked_at) WHERE (locked_at IS NOT NULL);


--
-- Name: eod_one_summary_per_location_date; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX eod_one_summary_per_location_date ON public.eod_summaries USING btree (location_id, summary_date);


--
-- Name: half_day_location_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX half_day_location_status_idx ON public.half_day_requests USING btree (location_id, status);


--
-- Name: half_day_one_open_request_per_member_date; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX half_day_one_open_request_per_member_date ON public.half_day_requests USING btree (requester_membership_id, request_date) WHERE (status = ANY (ARRAY['pending'::public.request_status, 'approved'::public.request_status]));


--
-- Name: half_day_pending_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX half_day_pending_idx ON public.half_day_requests USING btree (location_id, created_at) WHERE (status = 'pending'::public.request_status);


--
-- Name: half_day_requester_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX half_day_requester_status_idx ON public.half_day_requests USING btree (requester_membership_id, status);


--
-- Name: holiday_change_location_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX holiday_change_location_status_idx ON public.holiday_change_requests USING btree (location_id, status);


--
-- Name: holiday_change_pending_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX holiday_change_pending_idx ON public.holiday_change_requests USING btree (location_id, created_at) WHERE (status = 'pending'::public.request_status);


--
-- Name: holidays_active_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX holidays_active_idx ON public.office_holidays USING btree (location_id, is_active, holiday_date);


--
-- Name: holidays_location_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX holidays_location_date_idx ON public.office_holidays USING btree (location_id, holiday_date);


--
-- Name: holidays_one_active_per_location_date; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX holidays_one_active_per_location_date ON public.office_holidays USING btree (location_id, holiday_date) WHERE (is_active = true);


--
-- Name: idx_deletion_cleanup_org; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_deletion_cleanup_org ON public.deletion_cleanup_tasks USING btree (organization_id);


--
-- Name: idx_deletion_cleanup_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_deletion_cleanup_status ON public.deletion_cleanup_tasks USING btree (status) WHERE (status = ANY (ARRAY['pending'::text, 'failed'::text]));


--
-- Name: idx_used_purge_tokens_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_used_purge_tokens_created ON public.used_purge_tokens USING btree (created_at);


--
-- Name: leave_date_range_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX leave_date_range_idx ON public.leave_requests USING btree (location_id, start_date, end_date);


--
-- Name: leave_location_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX leave_location_status_idx ON public.leave_requests USING btree (location_id, status);


--
-- Name: leave_pending_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX leave_pending_idx ON public.leave_requests USING btree (location_id, created_at) WHERE (status = 'pending'::public.request_status);


--
-- Name: leave_requester_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX leave_requester_status_idx ON public.leave_requests USING btree (requester_membership_id, status);


--
-- Name: location_allowed_networks_lookup_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX location_allowed_networks_lookup_idx ON public.location_allowed_networks USING btree (location_id, status);


--
-- Name: location_allowed_networks_organization_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX location_allowed_networks_organization_idx ON public.location_allowed_networks USING btree (organization_id, location_id);


--
-- Name: location_allowed_networks_unique_active; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX location_allowed_networks_unique_active ON public.location_allowed_networks USING btree (location_id, network_cidr) WHERE (status = 'active'::text);


--
-- Name: locations_invite_code_unique_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX locations_invite_code_unique_idx ON public.locations USING btree (upper(TRIM(BOTH FROM invite_code)));


--
-- Name: locations_one_active_location_per_org; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX locations_one_active_location_per_org ON public.locations USING btree (organization_id) WHERE (is_active = true);


--
-- Name: locations_org_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX locations_org_idx ON public.locations USING btree (organization_id);


--
-- Name: meetings_location_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX meetings_location_date_idx ON public.meetings USING btree (location_id, meeting_date);


--
-- Name: meetings_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX meetings_status_idx ON public.meetings USING btree (location_id, status);


--
-- Name: memberships_approved_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX memberships_approved_at_idx ON public.memberships USING btree (approved_at);


--
-- Name: memberships_deactivated_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX memberships_deactivated_at_idx ON public.memberships USING btree (deactivated_at);


--
-- Name: memberships_location_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX memberships_location_status_idx ON public.memberships USING btree (location_id, status);


--
-- Name: memberships_one_open_membership_per_user; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX memberships_one_open_membership_per_user ON public.memberships USING btree (user_id) WHERE (status = ANY (ARRAY['pending'::public.membership_status, 'active'::public.membership_status]));


--
-- Name: memberships_org_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX memberships_org_status_idx ON public.memberships USING btree (organization_id, status);


--
-- Name: memberships_role_owner_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX memberships_role_owner_status_idx ON public.memberships USING btree (organization_id, role, is_owner, status);


--
-- Name: memberships_unique_active_employee_id_per_org; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX memberships_unique_active_employee_id_per_org ON public.memberships USING btree (organization_id, upper(TRIM(BOTH FROM employee_id))) WHERE ((status = 'active'::public.membership_status) AND (employee_id IS NOT NULL));


--
-- Name: memberships_user_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX memberships_user_status_idx ON public.memberships USING btree (user_id, status);


--
-- Name: notifications_recipient_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX notifications_recipient_created_idx ON public.notifications USING btree (recipient_membership_id, created_at DESC);


--
-- Name: notifications_source_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX notifications_source_idx ON public.notifications USING btree (source_type, source_id);


--
-- Name: notifications_unread_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX notifications_unread_idx ON public.notifications USING btree (recipient_membership_id, created_at DESC) WHERE (read_at IS NULL);


--
-- Name: organization_subscriptions_org_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX organization_subscriptions_org_status_idx ON public.organization_subscriptions USING btree (organization_id, status);


--
-- Name: organization_support_notes_org_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX organization_support_notes_org_created_idx ON public.organization_support_notes USING btree (organization_id, created_at DESC);


--
-- Name: organizations_platform_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX organizations_platform_status_idx ON public.organizations USING btree (platform_status, created_at DESC);


--
-- Name: payment_events_transaction_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payment_events_transaction_created_idx ON public.payment_events USING btree (transaction_id, created_at DESC);


--
-- Name: payment_transactions_org_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payment_transactions_org_created_idx ON public.payment_transactions USING btree (organization_id, created_at DESC);


--
-- Name: payment_transactions_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payment_transactions_status_idx ON public.payment_transactions USING btree (status);


--
-- Name: record_corrections_location_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX record_corrections_location_date_idx ON public.record_corrections USING btree (location_id, correction_date);


--
-- Name: record_corrections_member_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX record_corrections_member_date_idx ON public.record_corrections USING btree (membership_id, correction_date);


--
-- Name: record_corrections_one_per_member_date_scope; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX record_corrections_one_per_member_date_scope ON public.record_corrections USING btree (membership_id, correction_date, correction_scope);


--
-- Name: tasks_active_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tasks_active_idx ON public.tasks USING btree (location_id, archived_at, created_at);


--
-- Name: tasks_assignee_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tasks_assignee_idx ON public.tasks USING btree (assigned_to_membership_id, status);


--
-- Name: tasks_deadline_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tasks_deadline_idx ON public.tasks USING btree (location_id, deadline) WHERE (archived_at IS NULL);


--
-- Name: tasks_location_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tasks_location_status_idx ON public.tasks USING btree (location_id, status);


--
-- Name: email_events notify_subscription_lifecycle_email; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER notify_subscription_lifecycle_email AFTER INSERT OR UPDATE OF status ON public.email_events FOR EACH ROW EXECUTE FUNCTION public.notify_subscription_lifecycle_email();


--
-- Name: audit_logs prevent_audit_logs_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER prevent_audit_logs_delete BEFORE DELETE ON public.audit_logs FOR EACH ROW WHEN (((current_setting('app.purge_in_progress'::text, true) IS DISTINCT FROM 'on'::text) OR (CURRENT_USER <> 'postgres'::name))) EXECUTE FUNCTION public.prevent_append_only_update_delete();


--
-- Name: audit_logs prevent_audit_logs_update; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER prevent_audit_logs_update BEFORE UPDATE ON public.audit_logs FOR EACH ROW WHEN (((current_setting('app.purge_in_progress'::text, true) IS DISTINCT FROM 'on'::text) OR (CURRENT_USER <> 'postgres'::name))) EXECUTE FUNCTION public.prevent_append_only_update_delete();


--
-- Name: record_corrections prevent_record_corrections_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER prevent_record_corrections_delete BEFORE DELETE ON public.record_corrections FOR EACH ROW EXECUTE FUNCTION public.prevent_append_only_update_delete();


--
-- Name: record_corrections prevent_record_corrections_update; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER prevent_record_corrections_update BEFORE UPDATE ON public.record_corrections FOR EACH ROW EXECUTE FUNCTION public.prevent_append_only_update_delete();


--
-- Name: announcements set_announcements_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_announcements_updated_at BEFORE UPDATE ON public.announcements FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: app_users set_app_users_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_app_users_updated_at BEFORE UPDATE ON public.app_users FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: attendance_records set_attendance_records_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_attendance_records_updated_at BEFORE UPDATE ON public.attendance_records FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: complaints set_complaints_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_complaints_updated_at BEFORE UPDATE ON public.complaints FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: eod_summaries set_eod_summaries_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_eod_summaries_updated_at BEFORE UPDATE ON public.eod_summaries FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: half_day_requests set_half_day_requests_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_half_day_requests_updated_at BEFORE UPDATE ON public.half_day_requests FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: holiday_change_requests set_holiday_change_requests_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_holiday_change_requests_updated_at BEFORE UPDATE ON public.holiday_change_requests FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: leave_requests set_leave_requests_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_leave_requests_updated_at BEFORE UPDATE ON public.leave_requests FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: locations set_locations_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_locations_updated_at BEFORE UPDATE ON public.locations FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: meetings set_meetings_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_meetings_updated_at BEFORE UPDATE ON public.meetings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: memberships set_memberships_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_memberships_updated_at BEFORE UPDATE ON public.memberships FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: office_holidays set_office_holidays_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_office_holidays_updated_at BEFORE UPDATE ON public.office_holidays FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: organizations set_organizations_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_organizations_updated_at BEFORE UPDATE ON public.organizations FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: tasks set_tasks_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_tasks_updated_at BEFORE UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: announcements announcements_archived_by_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.announcements
    ADD CONSTRAINT announcements_archived_by_membership_id_fkey FOREIGN KEY (archived_by_membership_id) REFERENCES public.memberships(id) ON DELETE SET NULL;


--
-- Name: announcements announcements_archiver_belongs_to_location; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.announcements
    ADD CONSTRAINT announcements_archiver_belongs_to_location FOREIGN KEY (organization_id, location_id, archived_by_membership_id) REFERENCES public.memberships(organization_id, location_id, id) ON DELETE SET NULL;


--
-- Name: announcements announcements_created_by_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.announcements
    ADD CONSTRAINT announcements_created_by_membership_id_fkey FOREIGN KEY (created_by_membership_id) REFERENCES public.memberships(id) ON DELETE RESTRICT;


--
-- Name: announcements announcements_creator_belongs_to_location; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.announcements
    ADD CONSTRAINT announcements_creator_belongs_to_location FOREIGN KEY (organization_id, location_id, created_by_membership_id) REFERENCES public.memberships(organization_id, location_id, id) ON DELETE RESTRICT;


--
-- Name: announcements announcements_location_belongs_to_org; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.announcements
    ADD CONSTRAINT announcements_location_belongs_to_org FOREIGN KEY (organization_id, location_id) REFERENCES public.locations(organization_id, id) ON DELETE CASCADE;


--
-- Name: announcements announcements_location_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.announcements
    ADD CONSTRAINT announcements_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(id) ON DELETE CASCADE;


--
-- Name: announcements announcements_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.announcements
    ADD CONSTRAINT announcements_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: app_users app_users_active_membership_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_users
    ADD CONSTRAINT app_users_active_membership_fk FOREIGN KEY (active_membership_id) REFERENCES public.memberships(id) ON DELETE SET NULL;


--
-- Name: app_users app_users_auth_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_users
    ADD CONSTRAINT app_users_auth_user_id_fkey FOREIGN KEY (auth_user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: attendance_checkin_attempts attendance_checkin_attempts_location_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_checkin_attempts
    ADD CONSTRAINT attendance_checkin_attempts_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(id) ON DELETE CASCADE;


--
-- Name: attendance_checkin_attempts attendance_checkin_attempts_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_checkin_attempts
    ADD CONSTRAINT attendance_checkin_attempts_membership_id_fkey FOREIGN KEY (membership_id) REFERENCES public.memberships(id) ON DELETE CASCADE;


--
-- Name: attendance_checkin_attempts attendance_checkin_attempts_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_checkin_attempts
    ADD CONSTRAINT attendance_checkin_attempts_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: attendance_records attendance_location_belongs_to_org; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_records
    ADD CONSTRAINT attendance_location_belongs_to_org FOREIGN KEY (organization_id, location_id) REFERENCES public.locations(organization_id, id) ON DELETE CASCADE;


--
-- Name: attendance_records attendance_membership_belongs_to_location; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_records
    ADD CONSTRAINT attendance_membership_belongs_to_location FOREIGN KEY (organization_id, location_id, membership_id) REFERENCES public.memberships(organization_id, location_id, id) ON DELETE CASCADE;


--
-- Name: attendance_records attendance_records_late_reviewed_by_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_records
    ADD CONSTRAINT attendance_records_late_reviewed_by_membership_id_fkey FOREIGN KEY (late_reviewed_by_membership_id) REFERENCES public.memberships(id) ON DELETE SET NULL;


--
-- Name: attendance_records attendance_records_location_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_records
    ADD CONSTRAINT attendance_records_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(id) ON DELETE CASCADE;


--
-- Name: attendance_records attendance_records_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_records
    ADD CONSTRAINT attendance_records_membership_id_fkey FOREIGN KEY (membership_id) REFERENCES public.memberships(id) ON DELETE CASCADE;


--
-- Name: attendance_records attendance_records_missing_checkout_reviewed_by_membership_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_records
    ADD CONSTRAINT attendance_records_missing_checkout_reviewed_by_membership_fkey FOREIGN KEY (missing_checkout_reviewed_by_membership_id) REFERENCES public.memberships(id) ON DELETE SET NULL;


--
-- Name: attendance_records attendance_records_office_network_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_records
    ADD CONSTRAINT attendance_records_office_network_id_fkey FOREIGN KEY (office_network_id) REFERENCES public.location_allowed_networks(id) ON DELETE SET NULL;


--
-- Name: attendance_records attendance_records_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_records
    ADD CONSTRAINT attendance_records_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: attendance_records attendance_records_remote_reviewed_by_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_records
    ADD CONSTRAINT attendance_records_remote_reviewed_by_membership_id_fkey FOREIGN KEY (remote_reviewed_by_membership_id) REFERENCES public.memberships(id) ON DELETE SET NULL;


--
-- Name: audit_logs audit_logs_actor_belongs_to_location; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_actor_belongs_to_location FOREIGN KEY (organization_id, location_id, actor_membership_id) REFERENCES public.memberships(organization_id, location_id, id) ON DELETE SET NULL;


--
-- Name: audit_logs audit_logs_actor_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_actor_membership_id_fkey FOREIGN KEY (actor_membership_id) REFERENCES public.memberships(id) ON DELETE SET NULL;


--
-- Name: audit_logs audit_logs_actor_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES public.app_users(id) ON DELETE SET NULL;


--
-- Name: audit_logs audit_logs_location_belongs_to_org; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_location_belongs_to_org FOREIGN KEY (organization_id, location_id) REFERENCES public.locations(organization_id, id) ON DELETE CASCADE;


--
-- Name: audit_logs audit_logs_location_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(id) ON DELETE CASCADE;


--
-- Name: audit_logs audit_logs_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: complaints complaints_created_by_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.complaints
    ADD CONSTRAINT complaints_created_by_membership_id_fkey FOREIGN KEY (created_by_membership_id) REFERENCES public.memberships(id) ON DELETE CASCADE;


--
-- Name: complaints complaints_creator_belongs_to_location; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.complaints
    ADD CONSTRAINT complaints_creator_belongs_to_location FOREIGN KEY (organization_id, location_id, created_by_membership_id) REFERENCES public.memberships(organization_id, location_id, id) ON DELETE CASCADE;


--
-- Name: complaints complaints_location_belongs_to_org; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.complaints
    ADD CONSTRAINT complaints_location_belongs_to_org FOREIGN KEY (organization_id, location_id) REFERENCES public.locations(organization_id, id) ON DELETE CASCADE;


--
-- Name: complaints complaints_location_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.complaints
    ADD CONSTRAINT complaints_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(id) ON DELETE CASCADE;


--
-- Name: complaints complaints_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.complaints
    ADD CONSTRAINT complaints_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: complaints complaints_reviewed_by_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.complaints
    ADD CONSTRAINT complaints_reviewed_by_membership_id_fkey FOREIGN KEY (reviewed_by_membership_id) REFERENCES public.memberships(id) ON DELETE SET NULL;


--
-- Name: complaints complaints_reviewer_belongs_to_location; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.complaints
    ADD CONSTRAINT complaints_reviewer_belongs_to_location FOREIGN KEY (organization_id, location_id, reviewed_by_membership_id) REFERENCES public.memberships(organization_id, location_id, id) ON DELETE SET NULL;


--
-- Name: email_events email_events_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_events
    ADD CONSTRAINT email_events_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: email_events email_events_subscription_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_events
    ADD CONSTRAINT email_events_subscription_id_fkey FOREIGN KEY (subscription_id) REFERENCES public.organization_subscriptions(id) ON DELETE SET NULL;


--
-- Name: email_events email_events_transaction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_events
    ADD CONSTRAINT email_events_transaction_id_fkey FOREIGN KEY (transaction_id) REFERENCES public.payment_transactions(id) ON DELETE SET NULL;


--
-- Name: email_events email_events_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_events
    ADD CONSTRAINT email_events_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE SET NULL;


--
-- Name: eod_summaries eod_location_belongs_to_org; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eod_summaries
    ADD CONSTRAINT eod_location_belongs_to_org FOREIGN KEY (organization_id, location_id) REFERENCES public.locations(organization_id, id) ON DELETE CASCADE;


--
-- Name: eod_summaries eod_summaries_location_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eod_summaries
    ADD CONSTRAINT eod_summaries_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(id) ON DELETE CASCADE;


--
-- Name: eod_summaries eod_summaries_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eod_summaries
    ADD CONSTRAINT eod_summaries_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: half_day_requests half_day_location_belongs_to_org; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.half_day_requests
    ADD CONSTRAINT half_day_location_belongs_to_org FOREIGN KEY (organization_id, location_id) REFERENCES public.locations(organization_id, id) ON DELETE CASCADE;


--
-- Name: half_day_requests half_day_requester_belongs_to_location; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.half_day_requests
    ADD CONSTRAINT half_day_requester_belongs_to_location FOREIGN KEY (organization_id, location_id, requester_membership_id) REFERENCES public.memberships(organization_id, location_id, id) ON DELETE CASCADE;


--
-- Name: half_day_requests half_day_requests_cancelled_by_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.half_day_requests
    ADD CONSTRAINT half_day_requests_cancelled_by_membership_id_fkey FOREIGN KEY (cancelled_by_membership_id) REFERENCES public.memberships(id) ON DELETE SET NULL;


--
-- Name: half_day_requests half_day_requests_location_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.half_day_requests
    ADD CONSTRAINT half_day_requests_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(id) ON DELETE CASCADE;


--
-- Name: half_day_requests half_day_requests_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.half_day_requests
    ADD CONSTRAINT half_day_requests_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: half_day_requests half_day_requests_requester_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.half_day_requests
    ADD CONSTRAINT half_day_requests_requester_membership_id_fkey FOREIGN KEY (requester_membership_id) REFERENCES public.memberships(id) ON DELETE CASCADE;


--
-- Name: half_day_requests half_day_requests_reviewed_by_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.half_day_requests
    ADD CONSTRAINT half_day_requests_reviewed_by_membership_id_fkey FOREIGN KEY (reviewed_by_membership_id) REFERENCES public.memberships(id) ON DELETE SET NULL;


--
-- Name: holiday_change_requests holiday_change_location_belongs_to_org; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.holiday_change_requests
    ADD CONSTRAINT holiday_change_location_belongs_to_org FOREIGN KEY (organization_id, location_id) REFERENCES public.locations(organization_id, id) ON DELETE CASCADE;


--
-- Name: holiday_change_requests holiday_change_requester_belongs_to_location; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.holiday_change_requests
    ADD CONSTRAINT holiday_change_requester_belongs_to_location FOREIGN KEY (organization_id, location_id, requested_by_membership_id) REFERENCES public.memberships(organization_id, location_id, id) ON DELETE CASCADE;


--
-- Name: holiday_change_requests holiday_change_requests_cancelled_by_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.holiday_change_requests
    ADD CONSTRAINT holiday_change_requests_cancelled_by_membership_id_fkey FOREIGN KEY (cancelled_by_membership_id) REFERENCES public.memberships(id) ON DELETE SET NULL;


--
-- Name: holiday_change_requests holiday_change_requests_holiday_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.holiday_change_requests
    ADD CONSTRAINT holiday_change_requests_holiday_id_fkey FOREIGN KEY (holiday_id) REFERENCES public.office_holidays(id) ON DELETE CASCADE;


--
-- Name: holiday_change_requests holiday_change_requests_location_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.holiday_change_requests
    ADD CONSTRAINT holiday_change_requests_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(id) ON DELETE CASCADE;


--
-- Name: holiday_change_requests holiday_change_requests_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.holiday_change_requests
    ADD CONSTRAINT holiday_change_requests_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: holiday_change_requests holiday_change_requests_requested_by_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.holiday_change_requests
    ADD CONSTRAINT holiday_change_requests_requested_by_membership_id_fkey FOREIGN KEY (requested_by_membership_id) REFERENCES public.memberships(id) ON DELETE CASCADE;


--
-- Name: holiday_change_requests holiday_change_requests_reviewed_by_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.holiday_change_requests
    ADD CONSTRAINT holiday_change_requests_reviewed_by_membership_id_fkey FOREIGN KEY (reviewed_by_membership_id) REFERENCES public.memberships(id) ON DELETE SET NULL;


--
-- Name: office_holidays holidays_location_belongs_to_org; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.office_holidays
    ADD CONSTRAINT holidays_location_belongs_to_org FOREIGN KEY (organization_id, location_id) REFERENCES public.locations(organization_id, id) ON DELETE CASCADE;


--
-- Name: leave_requests leave_location_belongs_to_org; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leave_requests
    ADD CONSTRAINT leave_location_belongs_to_org FOREIGN KEY (organization_id, location_id) REFERENCES public.locations(organization_id, id) ON DELETE CASCADE;


--
-- Name: leave_requests leave_requester_belongs_to_location; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leave_requests
    ADD CONSTRAINT leave_requester_belongs_to_location FOREIGN KEY (organization_id, location_id, requester_membership_id) REFERENCES public.memberships(organization_id, location_id, id) ON DELETE CASCADE;


--
-- Name: leave_requests leave_requests_cancelled_by_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leave_requests
    ADD CONSTRAINT leave_requests_cancelled_by_membership_id_fkey FOREIGN KEY (cancelled_by_membership_id) REFERENCES public.memberships(id) ON DELETE SET NULL;


--
-- Name: leave_requests leave_requests_location_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leave_requests
    ADD CONSTRAINT leave_requests_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(id) ON DELETE CASCADE;


--
-- Name: leave_requests leave_requests_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leave_requests
    ADD CONSTRAINT leave_requests_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: leave_requests leave_requests_requester_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leave_requests
    ADD CONSTRAINT leave_requests_requester_membership_id_fkey FOREIGN KEY (requester_membership_id) REFERENCES public.memberships(id) ON DELETE CASCADE;


--
-- Name: leave_requests leave_requests_reviewed_by_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leave_requests
    ADD CONSTRAINT leave_requests_reviewed_by_membership_id_fkey FOREIGN KEY (reviewed_by_membership_id) REFERENCES public.memberships(id) ON DELETE SET NULL;


--
-- Name: location_allowed_networks location_allowed_networks_created_by_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.location_allowed_networks
    ADD CONSTRAINT location_allowed_networks_created_by_membership_id_fkey FOREIGN KEY (created_by_membership_id) REFERENCES public.memberships(id) ON DELETE SET NULL;


--
-- Name: location_allowed_networks location_allowed_networks_location_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.location_allowed_networks
    ADD CONSTRAINT location_allowed_networks_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(id) ON DELETE CASCADE;


--
-- Name: location_allowed_networks location_allowed_networks_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.location_allowed_networks
    ADD CONSTRAINT location_allowed_networks_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: locations locations_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.locations
    ADD CONSTRAINT locations_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: meetings meetings_cancelled_by_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.meetings
    ADD CONSTRAINT meetings_cancelled_by_membership_id_fkey FOREIGN KEY (cancelled_by_membership_id) REFERENCES public.memberships(id) ON DELETE SET NULL;


--
-- Name: meetings meetings_canceller_belongs_to_location; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.meetings
    ADD CONSTRAINT meetings_canceller_belongs_to_location FOREIGN KEY (organization_id, location_id, cancelled_by_membership_id) REFERENCES public.memberships(organization_id, location_id, id) ON DELETE SET NULL;


--
-- Name: meetings meetings_created_by_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.meetings
    ADD CONSTRAINT meetings_created_by_membership_id_fkey FOREIGN KEY (created_by_membership_id) REFERENCES public.memberships(id) ON DELETE RESTRICT;


--
-- Name: meetings meetings_creator_belongs_to_location; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.meetings
    ADD CONSTRAINT meetings_creator_belongs_to_location FOREIGN KEY (organization_id, location_id, created_by_membership_id) REFERENCES public.memberships(organization_id, location_id, id) ON DELETE RESTRICT;


--
-- Name: meetings meetings_location_belongs_to_org; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.meetings
    ADD CONSTRAINT meetings_location_belongs_to_org FOREIGN KEY (organization_id, location_id) REFERENCES public.locations(organization_id, id) ON DELETE CASCADE;


--
-- Name: meetings meetings_location_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.meetings
    ADD CONSTRAINT meetings_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(id) ON DELETE CASCADE;


--
-- Name: meetings meetings_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.meetings
    ADD CONSTRAINT meetings_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: memberships memberships_approved_by_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT memberships_approved_by_membership_id_fkey FOREIGN KEY (approved_by_membership_id) REFERENCES public.memberships(id) ON DELETE SET NULL;


--
-- Name: memberships memberships_deactivated_by_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT memberships_deactivated_by_membership_id_fkey FOREIGN KEY (deactivated_by_membership_id) REFERENCES public.memberships(id) ON DELETE SET NULL;


--
-- Name: memberships memberships_location_belongs_to_org; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT memberships_location_belongs_to_org FOREIGN KEY (organization_id, location_id) REFERENCES public.locations(organization_id, id) ON DELETE CASCADE;


--
-- Name: memberships memberships_location_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT memberships_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(id) ON DELETE CASCADE;


--
-- Name: memberships memberships_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT memberships_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: memberships memberships_rejected_by_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT memberships_rejected_by_membership_id_fkey FOREIGN KEY (rejected_by_membership_id) REFERENCES public.memberships(id) ON DELETE SET NULL;


--
-- Name: memberships memberships_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT memberships_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE CASCADE;


--
-- Name: notifications notifications_location_belongs_to_org; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_location_belongs_to_org FOREIGN KEY (organization_id, location_id) REFERENCES public.locations(organization_id, id) ON DELETE CASCADE;


--
-- Name: notifications notifications_location_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(id) ON DELETE CASCADE;


--
-- Name: notifications notifications_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: notifications notifications_recipient_belongs_to_location; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_recipient_belongs_to_location FOREIGN KEY (organization_id, location_id, recipient_membership_id) REFERENCES public.memberships(organization_id, location_id, id) ON DELETE CASCADE;


--
-- Name: notifications notifications_recipient_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_recipient_membership_id_fkey FOREIGN KEY (recipient_membership_id) REFERENCES public.memberships(id) ON DELETE CASCADE;


--
-- Name: office_holidays office_holidays_approved_by_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.office_holidays
    ADD CONSTRAINT office_holidays_approved_by_membership_id_fkey FOREIGN KEY (approved_by_membership_id) REFERENCES public.memberships(id) ON DELETE SET NULL;


--
-- Name: office_holidays office_holidays_created_by_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.office_holidays
    ADD CONSTRAINT office_holidays_created_by_membership_id_fkey FOREIGN KEY (created_by_membership_id) REFERENCES public.memberships(id) ON DELETE RESTRICT;


--
-- Name: office_holidays office_holidays_location_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.office_holidays
    ADD CONSTRAINT office_holidays_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(id) ON DELETE CASCADE;


--
-- Name: office_holidays office_holidays_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.office_holidays
    ADD CONSTRAINT office_holidays_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: office_holidays office_holidays_removed_by_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.office_holidays
    ADD CONSTRAINT office_holidays_removed_by_membership_id_fkey FOREIGN KEY (removed_by_membership_id) REFERENCES public.memberships(id) ON DELETE SET NULL;


--
-- Name: organization_subscriptions organization_subscriptions_latest_transaction_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organization_subscriptions
    ADD CONSTRAINT organization_subscriptions_latest_transaction_fk FOREIGN KEY (latest_transaction_id) REFERENCES public.payment_transactions(id) ON DELETE SET NULL;


--
-- Name: organization_subscriptions organization_subscriptions_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organization_subscriptions
    ADD CONSTRAINT organization_subscriptions_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: organization_subscriptions organization_subscriptions_plan_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organization_subscriptions
    ADD CONSTRAINT organization_subscriptions_plan_id_fkey FOREIGN KEY (plan_id) REFERENCES public.billing_plans(id) ON DELETE RESTRICT;


--
-- Name: organization_support_notes organization_support_notes_created_by_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organization_support_notes
    ADD CONSTRAINT organization_support_notes_created_by_user_id_fkey FOREIGN KEY (created_by_user_id) REFERENCES public.app_users(id) ON DELETE SET NULL;


--
-- Name: organization_support_notes organization_support_notes_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organization_support_notes
    ADD CONSTRAINT organization_support_notes_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: organizations organizations_created_by_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organizations
    ADD CONSTRAINT organizations_created_by_user_id_fkey FOREIGN KEY (created_by_user_id) REFERENCES public.app_users(id) ON DELETE SET NULL;


--
-- Name: organizations organizations_suspended_by_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organizations
    ADD CONSTRAINT organizations_suspended_by_user_id_fkey FOREIGN KEY (suspended_by_user_id) REFERENCES public.app_users(id) ON DELETE SET NULL;


--
-- Name: payment_events payment_events_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_events
    ADD CONSTRAINT payment_events_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: payment_events payment_events_transaction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_events
    ADD CONSTRAINT payment_events_transaction_id_fkey FOREIGN KEY (transaction_id) REFERENCES public.payment_transactions(id) ON DELETE CASCADE;


--
-- Name: payment_transactions payment_transactions_initiated_by_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_transactions
    ADD CONSTRAINT payment_transactions_initiated_by_membership_id_fkey FOREIGN KEY (initiated_by_membership_id) REFERENCES public.memberships(id) ON DELETE SET NULL;


--
-- Name: payment_transactions payment_transactions_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_transactions
    ADD CONSTRAINT payment_transactions_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: payment_transactions payment_transactions_plan_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_transactions
    ADD CONSTRAINT payment_transactions_plan_id_fkey FOREIGN KEY (plan_id) REFERENCES public.billing_plans(id) ON DELETE SET NULL;


--
-- Name: record_corrections record_corrections_created_by_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.record_corrections
    ADD CONSTRAINT record_corrections_created_by_membership_id_fkey FOREIGN KEY (created_by_membership_id) REFERENCES public.memberships(id) ON DELETE RESTRICT;


--
-- Name: record_corrections record_corrections_creator_belongs_to_location; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.record_corrections
    ADD CONSTRAINT record_corrections_creator_belongs_to_location FOREIGN KEY (organization_id, location_id, created_by_membership_id) REFERENCES public.memberships(organization_id, location_id, id) ON DELETE RESTRICT;


--
-- Name: record_corrections record_corrections_location_belongs_to_org; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.record_corrections
    ADD CONSTRAINT record_corrections_location_belongs_to_org FOREIGN KEY (organization_id, location_id) REFERENCES public.locations(organization_id, id) ON DELETE CASCADE;


--
-- Name: record_corrections record_corrections_location_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.record_corrections
    ADD CONSTRAINT record_corrections_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(id) ON DELETE CASCADE;


--
-- Name: record_corrections record_corrections_member_belongs_to_location; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.record_corrections
    ADD CONSTRAINT record_corrections_member_belongs_to_location FOREIGN KEY (organization_id, location_id, membership_id) REFERENCES public.memberships(organization_id, location_id, id) ON DELETE CASCADE;


--
-- Name: record_corrections record_corrections_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.record_corrections
    ADD CONSTRAINT record_corrections_membership_id_fkey FOREIGN KEY (membership_id) REFERENCES public.memberships(id) ON DELETE CASCADE;


--
-- Name: record_corrections record_corrections_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.record_corrections
    ADD CONSTRAINT record_corrections_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: tasks tasks_archived_by_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_archived_by_membership_id_fkey FOREIGN KEY (archived_by_membership_id) REFERENCES public.memberships(id) ON DELETE SET NULL;


--
-- Name: tasks tasks_archiver_belongs_to_location; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_archiver_belongs_to_location FOREIGN KEY (organization_id, location_id, archived_by_membership_id) REFERENCES public.memberships(organization_id, location_id, id) ON DELETE SET NULL;


--
-- Name: tasks tasks_assigned_by_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_assigned_by_membership_id_fkey FOREIGN KEY (assigned_by_membership_id) REFERENCES public.memberships(id) ON DELETE RESTRICT;


--
-- Name: tasks tasks_assigned_to_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_assigned_to_membership_id_fkey FOREIGN KEY (assigned_to_membership_id) REFERENCES public.memberships(id) ON DELETE SET NULL;


--
-- Name: tasks tasks_assignee_belongs_to_location; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_assignee_belongs_to_location FOREIGN KEY (organization_id, location_id, assigned_to_membership_id) REFERENCES public.memberships(organization_id, location_id, id) ON DELETE SET NULL;


--
-- Name: tasks tasks_assigner_belongs_to_location; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_assigner_belongs_to_location FOREIGN KEY (organization_id, location_id, assigned_by_membership_id) REFERENCES public.memberships(organization_id, location_id, id) ON DELETE RESTRICT;


--
-- Name: tasks tasks_location_belongs_to_org; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_location_belongs_to_org FOREIGN KEY (organization_id, location_id) REFERENCES public.locations(organization_id, id) ON DELETE CASCADE;


--
-- Name: tasks tasks_location_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(id) ON DELETE CASCADE;


--
-- Name: tasks tasks_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: announcements; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;

--
-- Name: announcements announcements_select_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY announcements_select_policy ON public.announcements FOR SELECT TO authenticated USING (((archived_at IS NULL) AND (public.can_read_announcement(location_id, audience, department) OR public.is_superadmin())));


--
-- Name: app_users; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.app_users ENABLE ROW LEVEL SECURITY;

--
-- Name: app_users app_users_select_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY app_users_select_policy ON public.app_users FOR SELECT TO authenticated USING (((auth_user_id = auth.uid()) OR public.is_superadmin() OR (EXISTS ( SELECT 1
   FROM public.memberships m
  WHERE ((m.user_id = app_users.id) AND (public.is_manager_of_location(m.location_id) OR public.is_owner_of_org(m.organization_id)))))));


--
-- Name: app_users app_users_update_own_profile_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY app_users_update_own_profile_policy ON public.app_users FOR UPDATE TO authenticated USING ((auth_user_id = auth.uid())) WITH CHECK ((auth_user_id = auth.uid()));


--
-- Name: attendance_checkin_attempts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.attendance_checkin_attempts ENABLE ROW LEVEL SECURITY;

--
-- Name: attendance_records; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;

--
-- Name: attendance_records attendance_records_select_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY attendance_records_select_policy ON public.attendance_records FOR SELECT TO authenticated USING ((public.is_self_membership(membership_id) OR public.can_review_member(membership_id) OR public.is_superadmin()));


--
-- Name: audit_logs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

--
-- Name: audit_logs audit_logs_select_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY audit_logs_select_policy ON public.audit_logs FOR SELECT TO authenticated USING ((public.is_superadmin() OR ((organization_id IS NOT NULL) AND public.is_owner_of_org(organization_id))));


--
-- Name: billing_plans; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.billing_plans ENABLE ROW LEVEL SECURITY;

--
-- Name: complaints; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.complaints ENABLE ROW LEVEL SECURITY;

--
-- Name: complaints complaints_select_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY complaints_select_policy ON public.complaints FOR SELECT TO authenticated USING ((public.is_self_membership(created_by_membership_id) OR public.is_manager_of_location(location_id) OR public.is_superadmin()));


--
-- Name: cron_health; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cron_health ENABLE ROW LEVEL SECURITY;

--
-- Name: deletion_cleanup_tasks; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.deletion_cleanup_tasks ENABLE ROW LEVEL SECURITY;

--
-- Name: email_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.email_events ENABLE ROW LEVEL SECURITY;

--
-- Name: email_otps; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.email_otps ENABLE ROW LEVEL SECURITY;

--
-- Name: eod_summaries; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.eod_summaries ENABLE ROW LEVEL SECURITY;

--
-- Name: eod_summaries eod_summaries_select_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY eod_summaries_select_policy ON public.eod_summaries FOR SELECT TO authenticated USING ((public.is_manager_of_location(location_id) OR public.is_superadmin()));


--
-- Name: half_day_requests; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.half_day_requests ENABLE ROW LEVEL SECURITY;

--
-- Name: half_day_requests half_day_requests_select_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY half_day_requests_select_policy ON public.half_day_requests FOR SELECT TO authenticated USING ((public.is_self_membership(requester_membership_id) OR public.can_review_member(requester_membership_id) OR public.is_superadmin()));


--
-- Name: holiday_change_requests; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.holiday_change_requests ENABLE ROW LEVEL SECURITY;

--
-- Name: holiday_change_requests holiday_change_requests_select_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY holiday_change_requests_select_policy ON public.holiday_change_requests FOR SELECT TO authenticated USING ((public.is_manager_of_location(location_id) OR public.is_superadmin()));


--
-- Name: leave_requests; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.leave_requests ENABLE ROW LEVEL SECURITY;

--
-- Name: leave_requests leave_requests_select_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY leave_requests_select_policy ON public.leave_requests FOR SELECT TO authenticated USING ((public.is_self_membership(requester_membership_id) OR public.can_review_member(requester_membership_id) OR public.is_superadmin()));


--
-- Name: location_allowed_networks; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.location_allowed_networks ENABLE ROW LEVEL SECURITY;

--
-- Name: locations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.locations ENABLE ROW LEVEL SECURITY;

--
-- Name: locations locations_select_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY locations_select_policy ON public.locations FOR SELECT TO authenticated USING ((public.is_active_member_of_location(id) OR public.is_superadmin()));


--
-- Name: meetings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.meetings ENABLE ROW LEVEL SECURITY;

--
-- Name: meetings meetings_select_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY meetings_select_policy ON public.meetings FOR SELECT TO authenticated USING ((public.is_active_member_of_location(location_id) OR public.is_superadmin()));


--
-- Name: memberships; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.memberships ENABLE ROW LEVEL SECURITY;

--
-- Name: memberships memberships_select_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY memberships_select_policy ON public.memberships FOR SELECT TO authenticated USING (((user_id = public.current_app_user_id()) OR public.is_manager_of_location(location_id) OR public.is_superadmin()));


--
-- Name: notifications; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

--
-- Name: notifications notifications_select_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY notifications_select_policy ON public.notifications FOR SELECT TO authenticated USING ((public.is_self_membership(recipient_membership_id) OR public.is_superadmin()));


--
-- Name: notifications notifications_update_read_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY notifications_update_read_policy ON public.notifications FOR UPDATE TO authenticated USING (public.is_self_membership(recipient_membership_id)) WITH CHECK (public.is_self_membership(recipient_membership_id));


--
-- Name: office_holidays; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.office_holidays ENABLE ROW LEVEL SECURITY;

--
-- Name: office_holidays office_holidays_select_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY office_holidays_select_policy ON public.office_holidays FOR SELECT TO authenticated USING ((public.is_active_member_of_location(location_id) OR public.is_superadmin()));


--
-- Name: organization_subscriptions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.organization_subscriptions ENABLE ROW LEVEL SECURITY;

--
-- Name: organization_support_notes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.organization_support_notes ENABLE ROW LEVEL SECURITY;

--
-- Name: organizations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;

--
-- Name: organizations organizations_select_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY organizations_select_policy ON public.organizations FOR SELECT TO authenticated USING ((public.is_active_member_of_org(id) OR public.is_superadmin()));


--
-- Name: payment_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.payment_events ENABLE ROW LEVEL SECURITY;

--
-- Name: payment_transactions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;

--
-- Name: record_corrections; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.record_corrections ENABLE ROW LEVEL SECURITY;

--
-- Name: record_corrections record_corrections_select_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY record_corrections_select_policy ON public.record_corrections FOR SELECT TO authenticated USING ((public.can_review_member(membership_id) OR public.is_superadmin()));


--
-- Name: tasks; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;

--
-- Name: tasks tasks_select_policy; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tasks_select_policy ON public.tasks FOR SELECT TO authenticated USING ((public.is_manager_of_location(location_id) OR public.is_self_membership(assigned_to_membership_id) OR public.is_self_membership(assigned_by_membership_id) OR public.is_superadmin()));


--
-- Name: used_purge_tokens; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.used_purge_tokens ENABLE ROW LEVEL SECURITY;

--
-- Name: SCHEMA public; Type: ACL; Schema: -; Owner: -
--

GRANT USAGE ON SCHEMA public TO postgres;
GRANT USAGE ON SCHEMA public TO anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA public TO service_role;


--
-- Name: FUNCTION assert_subscription_email_cron_healthy(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.assert_subscription_email_cron_healthy() FROM PUBLIC;
GRANT ALL ON FUNCTION public.assert_subscription_email_cron_healthy() TO service_role;


--
-- Name: FUNCTION build_eod_snapshot(p_location_id uuid, p_summary_date date); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.build_eod_snapshot(p_location_id uuid, p_summary_date date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.build_eod_snapshot(p_location_id uuid, p_summary_date date) TO service_role;


--
-- Name: FUNCTION can_read_announcement(p_location_id uuid, p_audience public.announcement_audience, p_department text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.can_read_announcement(p_location_id uuid, p_audience public.announcement_audience, p_department text) TO anon;
GRANT ALL ON FUNCTION public.can_read_announcement(p_location_id uuid, p_audience public.announcement_audience, p_department text) TO authenticated;
GRANT ALL ON FUNCTION public.can_read_announcement(p_location_id uuid, p_audience public.announcement_audience, p_department text) TO service_role;


--
-- Name: FUNCTION can_review_member(p_target_membership_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.can_review_member(p_target_membership_id uuid) TO anon;
GRANT ALL ON FUNCTION public.can_review_member(p_target_membership_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.can_review_member(p_target_membership_id uuid) TO service_role;


--
-- Name: TABLE email_otps; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.email_otps TO service_role;


--
-- Name: FUNCTION claim_email_otp_attempt(p_otp_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.claim_email_otp_attempt(p_otp_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.claim_email_otp_attempt(p_otp_id uuid) TO service_role;


--
-- Name: FUNCTION current_active_membership_id(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.current_active_membership_id() TO anon;
GRANT ALL ON FUNCTION public.current_active_membership_id() TO authenticated;
GRANT ALL ON FUNCTION public.current_active_membership_id() TO service_role;


--
-- Name: FUNCTION current_app_user_id(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.current_app_user_id() TO anon;
GRANT ALL ON FUNCTION public.current_app_user_id() TO authenticated;
GRANT ALL ON FUNCTION public.current_app_user_id() TO service_role;


--
-- Name: FUNCTION enable_office_network_policy_with_active_guard(p_location_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.enable_office_network_policy_with_active_guard(p_location_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.enable_office_network_policy_with_active_guard(p_location_id uuid) TO service_role;


--
-- Name: FUNCTION enqueue_subscription_email_cron(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.enqueue_subscription_email_cron() FROM PUBLIC;
GRANT ALL ON FUNCTION public.enqueue_subscription_email_cron() TO service_role;


--
-- Name: FUNCTION get_eod_summary(p_location_id uuid, p_summary_date date); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.get_eod_summary(p_location_id uuid, p_summary_date date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.get_eod_summary(p_location_id uuid, p_summary_date date) TO service_role;


--
-- Name: FUNCTION get_member_day_status(p_location_id uuid, p_start_date date, p_end_date date, p_segment text, p_membership_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.get_member_day_status(p_location_id uuid, p_start_date date, p_end_date date, p_segment text, p_membership_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.get_member_day_status(p_location_id uuid, p_start_date date, p_end_date date, p_segment text, p_membership_id uuid) TO service_role;


--
-- Name: FUNCTION get_member_day_status_base_before_first_day_grace(p_location_id uuid, p_start_date date, p_end_date date, p_segment text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.get_member_day_status_base_before_first_day_grace(p_location_id uuid, p_start_date date, p_end_date date, p_segment text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.get_member_day_status_base_before_first_day_grace(p_location_id uuid, p_start_date date, p_end_date date, p_segment text) TO service_role;


--
-- Name: FUNCTION get_performance_index(p_location_id uuid, p_start_date date, p_end_date date, p_segment text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.get_performance_index(p_location_id uuid, p_start_date date, p_end_date date, p_segment text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.get_performance_index(p_location_id uuid, p_start_date date, p_end_date date, p_segment text) TO service_role;


--
-- Name: FUNCTION is_active_member_of_location(p_location_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.is_active_member_of_location(p_location_id uuid) TO anon;
GRANT ALL ON FUNCTION public.is_active_member_of_location(p_location_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.is_active_member_of_location(p_location_id uuid) TO service_role;


--
-- Name: FUNCTION is_active_member_of_org(p_organization_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.is_active_member_of_org(p_organization_id uuid) TO anon;
GRANT ALL ON FUNCTION public.is_active_member_of_org(p_organization_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.is_active_member_of_org(p_organization_id uuid) TO service_role;


--
-- Name: FUNCTION is_manager_of_location(p_location_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.is_manager_of_location(p_location_id uuid) TO anon;
GRANT ALL ON FUNCTION public.is_manager_of_location(p_location_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.is_manager_of_location(p_location_id uuid) TO service_role;


--
-- Name: FUNCTION is_owner_of_org(p_organization_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.is_owner_of_org(p_organization_id uuid) TO anon;
GRANT ALL ON FUNCTION public.is_owner_of_org(p_organization_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.is_owner_of_org(p_organization_id uuid) TO service_role;


--
-- Name: FUNCTION is_public_client_ip(p_ip inet); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_public_client_ip(p_ip inet) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_public_client_ip(p_ip inet) TO service_role;


--
-- Name: FUNCTION is_self_membership(p_membership_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.is_self_membership(p_membership_id uuid) TO anon;
GRANT ALL ON FUNCTION public.is_self_membership(p_membership_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.is_self_membership(p_membership_id uuid) TO service_role;


--
-- Name: FUNCTION is_superadmin(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.is_superadmin() TO anon;
GRANT ALL ON FUNCTION public.is_superadmin() TO authenticated;
GRANT ALL ON FUNCTION public.is_superadmin() TO service_role;


--
-- Name: FUNCTION is_valid_allowed_office_network(p_network cidr); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_valid_allowed_office_network(p_network cidr) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_valid_allowed_office_network(p_network cidr) TO service_role;


--
-- Name: FUNCTION match_location_allowed_network(p_location_id uuid, p_client_ip inet); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.match_location_allowed_network(p_location_id uuid, p_client_ip inet) FROM PUBLIC;
GRANT ALL ON FUNCTION public.match_location_allowed_network(p_location_id uuid, p_client_ip inet) TO service_role;


--
-- Name: FUNCTION notify_subscription_lifecycle_email(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.notify_subscription_lifecycle_email() FROM PUBLIC;
GRANT ALL ON FUNCTION public.notify_subscription_lifecycle_email() TO service_role;


--
-- Name: FUNCTION observe_subscription_email_cron(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.observe_subscription_email_cron() FROM PUBLIC;
GRANT ALL ON FUNCTION public.observe_subscription_email_cron() TO service_role;


--
-- Name: FUNCTION prevent_append_only_update_delete(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.prevent_append_only_update_delete() TO anon;
GRANT ALL ON FUNCTION public.prevent_append_only_update_delete() TO authenticated;
GRANT ALL ON FUNCTION public.prevent_append_only_update_delete() TO service_role;


--
-- Name: FUNCTION purge_organization(p_org_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.purge_organization(p_org_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.purge_organization(p_org_id uuid) TO service_role;


--
-- Name: FUNCTION rls_auto_enable(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.rls_auto_enable() TO anon;
GRANT ALL ON FUNCTION public.rls_auto_enable() TO authenticated;
GRANT ALL ON FUNCTION public.rls_auto_enable() TO service_role;


--
-- Name: FUNCTION set_updated_at(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.set_updated_at() TO anon;
GRANT ALL ON FUNCTION public.set_updated_at() TO authenticated;
GRANT ALL ON FUNCTION public.set_updated_at() TO service_role;


--
-- Name: FUNCTION update_office_network_with_active_guard(p_location_id uuid, p_network_id uuid, p_new_status text, p_patch jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.update_office_network_with_active_guard(p_location_id uuid, p_network_id uuid, p_new_status text, p_patch jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.update_office_network_with_active_guard(p_location_id uuid, p_network_id uuid, p_new_status text, p_patch jsonb) TO service_role;


--
-- Name: FUNCTION upsert_eod_manager_note(p_location_id uuid, p_summary_date date, p_manager_note text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.upsert_eod_manager_note(p_location_id uuid, p_summary_date date, p_manager_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.upsert_eod_manager_note(p_location_id uuid, p_summary_date date, p_manager_note text) TO service_role;


--
-- Name: TABLE announcements; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.announcements TO anon;
GRANT ALL ON TABLE public.announcements TO authenticated;
GRANT ALL ON TABLE public.announcements TO service_role;


--
-- Name: TABLE app_users; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.app_users TO anon;
GRANT SELECT,INSERT,REFERENCES,DELETE,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.app_users TO authenticated;
GRANT ALL ON TABLE public.app_users TO service_role;


--
-- Name: COLUMN app_users.full_name; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(full_name) ON TABLE public.app_users TO authenticated;


--
-- Name: COLUMN app_users.phone; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(phone) ON TABLE public.app_users TO authenticated;


--
-- Name: TABLE attendance_checkin_attempts; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.attendance_checkin_attempts TO service_role;


--
-- Name: TABLE attendance_records; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.attendance_records TO anon;
GRANT ALL ON TABLE public.attendance_records TO authenticated;
GRANT ALL ON TABLE public.attendance_records TO service_role;


--
-- Name: TABLE audit_logs; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.audit_logs TO anon;
GRANT ALL ON TABLE public.audit_logs TO authenticated;
GRANT ALL ON TABLE public.audit_logs TO service_role;


--
-- Name: TABLE billing_plans; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.billing_plans TO service_role;


--
-- Name: TABLE complaints; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.complaints TO anon;
GRANT ALL ON TABLE public.complaints TO authenticated;
GRANT ALL ON TABLE public.complaints TO service_role;


--
-- Name: TABLE cron_health; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cron_health TO service_role;


--
-- Name: TABLE deletion_cleanup_tasks; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.deletion_cleanup_tasks TO service_role;


--
-- Name: TABLE email_events; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.email_events TO service_role;


--
-- Name: TABLE eod_summaries; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.eod_summaries TO anon;
GRANT ALL ON TABLE public.eod_summaries TO authenticated;
GRANT ALL ON TABLE public.eod_summaries TO service_role;


--
-- Name: TABLE half_day_requests; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.half_day_requests TO anon;
GRANT ALL ON TABLE public.half_day_requests TO authenticated;
GRANT ALL ON TABLE public.half_day_requests TO service_role;


--
-- Name: TABLE holiday_change_requests; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.holiday_change_requests TO anon;
GRANT ALL ON TABLE public.holiday_change_requests TO authenticated;
GRANT ALL ON TABLE public.holiday_change_requests TO service_role;


--
-- Name: TABLE leave_requests; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.leave_requests TO anon;
GRANT ALL ON TABLE public.leave_requests TO authenticated;
GRANT ALL ON TABLE public.leave_requests TO service_role;


--
-- Name: TABLE location_allowed_networks; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.location_allowed_networks TO service_role;


--
-- Name: TABLE locations; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.locations TO anon;
GRANT ALL ON TABLE public.locations TO authenticated;
GRANT ALL ON TABLE public.locations TO service_role;


--
-- Name: TABLE meetings; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.meetings TO anon;
GRANT ALL ON TABLE public.meetings TO authenticated;
GRANT ALL ON TABLE public.meetings TO service_role;


--
-- Name: TABLE memberships; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.memberships TO anon;
GRANT ALL ON TABLE public.memberships TO authenticated;
GRANT ALL ON TABLE public.memberships TO service_role;


--
-- Name: TABLE notifications; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.notifications TO anon;
GRANT ALL ON TABLE public.notifications TO authenticated;
GRANT ALL ON TABLE public.notifications TO service_role;


--
-- Name: COLUMN notifications.read_at; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(read_at) ON TABLE public.notifications TO authenticated;


--
-- Name: TABLE office_holidays; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.office_holidays TO anon;
GRANT ALL ON TABLE public.office_holidays TO authenticated;
GRANT ALL ON TABLE public.office_holidays TO service_role;


--
-- Name: TABLE organization_subscriptions; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.organization_subscriptions TO service_role;


--
-- Name: TABLE organization_support_notes; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.organization_support_notes TO service_role;


--
-- Name: TABLE organizations; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.organizations TO anon;
GRANT ALL ON TABLE public.organizations TO authenticated;
GRANT ALL ON TABLE public.organizations TO service_role;


--
-- Name: TABLE payment_events; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.payment_events TO service_role;


--
-- Name: TABLE payment_transactions; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.payment_transactions TO service_role;


--
-- Name: TABLE record_corrections; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.record_corrections TO anon;
GRANT ALL ON TABLE public.record_corrections TO authenticated;
GRANT ALL ON TABLE public.record_corrections TO service_role;


--
-- Name: TABLE tasks; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.tasks TO anon;
GRANT ALL ON TABLE public.tasks TO authenticated;
GRANT ALL ON TABLE public.tasks TO service_role;


--
-- Name: TABLE used_purge_tokens; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.used_purge_tokens TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--

-- The `FOR ROLE supabase_admin` default-ACL statements below are Supabase
-- PLATFORM defaults, not Office Ledger schema. Every project already has them,
-- and the `postgres` role cannot set them (it is not a member of supabase_admin),
-- so running them aborts the script. Left commented out as a record.
-- ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres;
-- ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO anon;
-- ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated;
-- ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--

-- ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres;
-- ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon;
-- ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO authenticated;
-- ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--

-- ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO postgres;
-- ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO anon;
-- ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
-- ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO service_role;


--
-- PostgreSQL database dump complete
--



--
-- ============================================================================
-- Post-dump section: objects a schema-scoped pg_dump cannot carry.
-- ============================================================================
--

SET search_path = public, pg_catalog;


--
-- Multi-duration billing plans (supabase/migrations/202606230001).
--
-- NOT PRESENT IN PRODUCTION as of 2026-08-13: this migration was never applied
-- to the live project, so the dump above has the old 10-column billing_plans.
-- src/server/services/billing.ts reads interval_count / interval_unit /
-- grace_period_seconds / reminder_before_seconds with `?? default` fallbacks,
-- so production silently runs on the defaults instead of per-plan values.
-- Included here so a database built from this file matches what the app expects.
--

ALTER TABLE public.billing_plans
  ADD COLUMN IF NOT EXISTS interval_count integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS interval_unit text,
  ADD COLUMN IF NOT EXISTS grace_period_seconds integer NOT NULL DEFAULT 259200,
  ADD COLUMN IF NOT EXISTS reminder_before_seconds integer NOT NULL DEFAULT 259200;

UPDATE public.billing_plans
   SET interval_unit = coalesce(interval_unit, "interval")
 WHERE interval_unit IS NULL;

ALTER TABLE public.billing_plans
  DROP CONSTRAINT IF EXISTS billing_plans_interval_check,
  DROP CONSTRAINT IF EXISTS billing_plans_interval_unit_check,
  DROP CONSTRAINT IF EXISTS billing_plans_interval_count_check,
  DROP CONSTRAINT IF EXISTS billing_plans_grace_reminder_check;

ALTER TABLE public.billing_plans
  ADD CONSTRAINT billing_plans_interval_check
    CHECK ("interval" IN ('minute', 'day', 'month', 'year')),
  ADD CONSTRAINT billing_plans_interval_unit_check
    CHECK (interval_unit IN ('minute', 'day', 'month', 'year')),
  ADD CONSTRAINT billing_plans_interval_count_check
    CHECK (interval_count > 0),
  ADD CONSTRAINT billing_plans_grace_reminder_check
    CHECK (grace_period_seconds >= 0 AND reminder_before_seconds >= 0);


--
-- Realtime publication membership (migrations 202605190001, 202608140030).
--
-- Publication membership is not part of a --schema=public dump, and a fresh
-- Supabase project already owns an empty `supabase_realtime`. Conditional per
-- table because `alter publication ... add table` errors on an existing member.
--

DO $$
DECLARE
  target_table text;
BEGIN
  FOREACH target_table IN ARRAY ARRAY[
    'attendance_records',
    'notifications',
    'tasks',
    'meetings',
    'complaints',
    'announcements',
    'memberships',
    'leave_requests',
    'half_day_requests',
    'holiday_change_requests'
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = target_table
    ) THEN
      EXECUTE format('alter publication supabase_realtime add table public.%I', target_table);
    END IF;
  END LOOP;
END $$;


--
-- Daily subscription-lifecycle email job (migration 202607230002).
--
-- cron.job rows are data in the `cron` schema, so no public-schema dump carries
-- them. The `where exists (... vault.decrypted_secrets ...)` guard makes the job
-- a safe no-op until the Vault secret is stored, so it never fires an
-- unauthenticated request. See the footer for that one-time manual step.
--

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'subscription-emails-daily') THEN
    PERFORM cron.unschedule('subscription-emails-daily');
  END IF;
END $$;

SELECT cron.schedule(
  'subscription-emails-daily',
  '0 0 * * *',
  $job$
  select net.http_post(
    url := 'https://office-ledger.com/api/cron/subscription-emails',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    body := '{}'::jsonb
  )
  where exists (select 1 from vault.decrypted_secrets where name = 'cron_secret');
  $job$
);


--
-- Seed: billing plans (migrations 202606100003, 202606230001, 202607230003).
--
-- workspace_test_5m ships inactive, per 202607230003: it is the cheapest plan,
-- so while active it sorted first as the default checkout selection and a real
-- customer could buy it and lose access ~7 minutes later. Enable it only to
-- exercise the billing lifecycle quickly.
--

INSERT INTO public.billing_plans
  (code, name, description, amount, currency, "interval",
   interval_count, interval_unit, grace_period_seconds, reminder_before_seconds, is_active)
VALUES
  ('workspace_monthly', 'Workspace Monthly',
   'Monthly Office Ledger workspace subscription.',
   1000.00, 'BDT', 'month', 1, 'month', 259200, 259200, true),
  ('workspace_15_days', 'Workspace 15 Days',
   '15-day Office Ledger workspace subscription.',
   500.00, 'BDT', 'day', 15, 'day', 259200, 259200, true),
  ('workspace_test_5m', 'Workspace Test - 5 Minutes',
   'Short test subscription. Valid for 5 minutes, warns at minute 4, then gives 2 minutes of grace.',
   10.00, 'BDT', 'minute', 5, 'minute', 120, 60, false)
ON CONFLICT (code) DO UPDATE SET
  name                    = excluded.name,
  description             = excluded.description,
  amount                  = excluded.amount,
  currency                = excluded.currency,
  "interval"              = excluded."interval",
  interval_count          = excluded.interval_count,
  interval_unit           = excluded.interval_unit,
  grace_period_seconds    = excluded.grace_period_seconds,
  reminder_before_seconds = excluded.reminder_before_seconds,
  is_active               = excluded.is_active,
  updated_at              = now();



--
-- Privilege reconciliation -- DO NOT DROP THIS SECTION.
--
-- pg_dump writes ACLs as a DELTA from a freshly-created object's built-in defaults.
-- But a Supabase project ships `alter default privileges ... grant all on tables /
-- functions to anon, authenticated`, so every object created above is auto-granted
-- to those roles at CREATE time. The dump's `revoke ... from public` does not remove
-- an explicit role grant, so without this section a fresh database ends up strictly
-- MORE OPEN than production: billing_plans readable by anon, and purge_organization
-- executable by anon -- the exact hole migration 202607270001 exists to close.
--
-- Functions: revoked one by one rather than with a blanket
-- `revoke all on all functions`, so this mirrors migration 202607270001's name list
-- exactly. The 13 RLS helper functions NOT listed here keep their explicit
-- anon/authenticated grants, matching production -- the base schema's policies,
-- column defaults and check constraints call them, and they are privilege-checked
-- at query time for the calling role, so a blanket revoke would break the browser
-- client's direct reads. (A blanket revoke leaves effective access identical today
-- via PUBLIC, but silently diverges from production the moment anyone revokes
-- PUBLIC -- so keep this list.)
--
-- Tables: production is a deliberate mix -- the 17 original base tables keep the
-- default grants, while the newer billing / office-network / email / purge tables
-- were revoked. So reset both roles and restore only what production actually has.
--

REVOKE ALL ON FUNCTION public.assert_subscription_email_cron_healthy() FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.build_eod_snapshot(p_location_id uuid, p_summary_date date) FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_email_otp_attempt(p_otp_id uuid) FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.enable_office_network_policy_with_active_guard(p_location_id uuid) FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.enqueue_subscription_email_cron() FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.get_eod_summary(p_location_id uuid, p_summary_date date) FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.get_member_day_status(p_location_id uuid, p_start_date date, p_end_date date, p_segment text, p_membership_id uuid) FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.get_member_day_status_base_before_first_day_grace(p_location_id uuid, p_start_date date, p_end_date date, p_segment text) FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.get_performance_index(p_location_id uuid, p_start_date date, p_end_date date, p_segment text) FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.is_public_client_ip(p_ip inet) FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.is_valid_allowed_office_network(p_network cidr) FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.match_location_allowed_network(p_location_id uuid, p_client_ip inet) FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_subscription_lifecycle_email() FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.observe_subscription_email_cron() FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.purge_organization(p_org_id uuid) FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.update_office_network_with_active_guard(p_location_id uuid, p_network_id uuid, p_new_status text, p_patch jsonb) FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.upsert_eod_manager_note(p_location_id uuid, p_summary_date date, p_manager_note text) FROM anon, authenticated;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;

GRANT ALL ON TABLE public.announcements TO anon;
GRANT ALL ON TABLE public.announcements TO authenticated;
GRANT ALL ON TABLE public.app_users TO anon;
GRANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,TRUNCATE ON TABLE public.app_users TO authenticated;
GRANT ALL ON TABLE public.attendance_records TO anon;
GRANT ALL ON TABLE public.attendance_records TO authenticated;
GRANT ALL ON TABLE public.audit_logs TO anon;
GRANT ALL ON TABLE public.audit_logs TO authenticated;
GRANT ALL ON TABLE public.complaints TO anon;
GRANT ALL ON TABLE public.complaints TO authenticated;
GRANT ALL ON TABLE public.eod_summaries TO anon;
GRANT ALL ON TABLE public.eod_summaries TO authenticated;
GRANT ALL ON TABLE public.half_day_requests TO anon;
GRANT ALL ON TABLE public.half_day_requests TO authenticated;
GRANT ALL ON TABLE public.holiday_change_requests TO anon;
GRANT ALL ON TABLE public.holiday_change_requests TO authenticated;
GRANT ALL ON TABLE public.leave_requests TO anon;
GRANT ALL ON TABLE public.leave_requests TO authenticated;
GRANT ALL ON TABLE public.locations TO anon;
GRANT ALL ON TABLE public.locations TO authenticated;
GRANT ALL ON TABLE public.meetings TO anon;
GRANT ALL ON TABLE public.meetings TO authenticated;
GRANT ALL ON TABLE public.memberships TO anon;
GRANT ALL ON TABLE public.memberships TO authenticated;
GRANT ALL ON TABLE public.notifications TO anon;
GRANT ALL ON TABLE public.notifications TO authenticated;
GRANT ALL ON TABLE public.office_holidays TO anon;
GRANT ALL ON TABLE public.office_holidays TO authenticated;
GRANT ALL ON TABLE public.organizations TO anon;
GRANT ALL ON TABLE public.organizations TO authenticated;
GRANT ALL ON TABLE public.record_corrections TO anon;
GRANT ALL ON TABLE public.record_corrections TO authenticated;
GRANT ALL ON TABLE public.tasks TO anon;
GRANT ALL ON TABLE public.tasks TO authenticated;

-- Column-level grants. These are how the browser client is allowed to touch
-- specific columns without table-wide UPDATE: authenticated can mark a
-- notification read and edit its own name/phone, and nothing else. They are
-- invisible to information_schema.role_table_grants and to
-- has_table_privilege(), so they are easy to drop by accident -- dropping them
-- breaks profile edits and read-receipts while every table-level check still
-- looks correct.
GRANT UPDATE(full_name) ON TABLE public.app_users TO authenticated;
GRANT UPDATE(phone) ON TABLE public.app_users TO authenticated;
GRANT UPDATE(read_at) ON TABLE public.notifications TO authenticated;

--
-- ============================================================================
-- Manual steps this file cannot perform
-- ============================================================================
--
-- 1. Store the cron bearer token in Supabase Vault (never commit the value):
--
--      delete from vault.secrets where name = 'cron_secret';
--      select vault.create_secret('<CRON_SECRET value>', 'cron_secret',
--        'Bearer token for /api/cron/subscription-emails');
--
--    Until this exists the daily job runs and does nothing.
--
-- 2. Point the app at the project. See .env.example for the full list;
--    at minimum NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY,
--    SUPABASE_SERVICE_ROLE_KEY, CRON_SECRET (same value as above).
--
-- 3. If the cron job should call a host other than office-ledger.com, edit the
--    url in the cron.schedule block above before running this file.
--
