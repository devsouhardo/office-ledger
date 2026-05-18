-- Office Ledger reporting patch
-- Adds first active working day grace without rewriting the original resolver by hand.
-- The original public.get_member_day_status is renamed once and wrapped by a corrected resolver.
-- This migration expects the current Office Ledger schema and reporting functions to already exist.

begin;

do $$
begin
  if to_regprocedure('public.get_member_day_status(uuid,date,date,text)') is not null
     and to_regprocedure('public.get_member_day_status_base_before_first_day_grace(uuid,date,date,text)') is null then
    alter function public.get_member_day_status(uuid, date, date, text)
      rename to get_member_day_status_base_before_first_day_grace;
  end if;
end $$;

create or replace function public.get_member_day_status(
  p_location_id uuid,
  p_start_date date,
  p_end_date date,
  p_segment text default 'employees'
)
returns table (
  membership_id uuid,
  organization_id uuid,
  location_id uuid,
  work_date date,

  full_name text,
  email text,
  phone text,

  employee_id text,
  department text,
  designation text,
  role public.membership_role,
  is_owner boolean,

  raw_day_status text,
  day_status text,

  expected_work_fraction numeric,
  worked_fraction numeric,
  absence_fraction numeric,
  approved_leave_fraction numeric,
  half_day_fraction numeric,

  is_weekend boolean,
  is_holiday boolean,
  has_attendance boolean,

  check_in_mode public.check_in_mode,
  check_in_at timestamptz,
  check_out_at timestamptz,

  late_by_minutes integer,
  late_review_status public.late_review_status,

  remote_approval_status public.remote_approval_status,
  missing_checkout_status public.missing_checkout_status,

  expected_minutes integer,
  tracked_minutes integer,

  correction_id uuid,
  correction_reason text,
  is_corrected boolean,

  detail jsonb
)
language sql
stable
as $$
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
    from generate_series(b.approved_at::date, b.work_date, interval '1 day') as gs(day_value)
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
  ) fw on b.approved_at is not null and b.approved_at::date <= b.work_date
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

revoke execute on function public.get_member_day_status(uuid, date, date, text) from anon, authenticated;

comment on function public.get_member_day_status(uuid, date, date, text) is
'Office Ledger day resolver with first active working day grace. On the first valid working day on or after approved_at, any non-rejected check-in counts as present with full expected credit. Raw records remain preserved.';


create or replace function public.get_performance_index(
  p_location_id uuid,
  p_start_date date,
  p_end_date date,
  p_segment text default 'employees'
)
returns table (
  membership_id uuid,
  full_name text,
  email text,
  phone text,
  employee_id text,
  department text,
  designation text,
  role public.membership_role,
  expected_days numeric,
  worked_days numeric,
  present_days numeric,
  approved_leave_days numeric,
  half_days numeric,
  absent_days numeric,
  late_days numeric,
  late_excused_days numeric,
  remote_days numeric,
  remote_pending_days numeric,
  remote_rejected_days numeric,
  missing_checkout_days numeric,
  corrected_days numeric,
  pending_review_days numeric,
  expected_minutes integer,
  tracked_minutes integer,
  attendance_score numeric,
  punctuality_score numeric,
  work_time_score numeric,
  final_score numeric,
  explanation jsonb
)
language sql
stable
as $$
with daily as (
  select *
  from public.get_member_day_status(p_location_id, p_start_date, p_end_date, p_segment)
  where day_status != 'not_active'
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
    coalesce(sum(expected_work_fraction), 0)::numeric as expected_days,
    coalesce(sum(worked_fraction), 0)::numeric as worked_days,
    coalesce(sum(case when worked_fraction > 0 then worked_fraction else 0 end), 0)::numeric as present_days,
    coalesce(sum(approved_leave_fraction), 0)::numeric as approved_leave_days,
    coalesce(sum(half_day_fraction), 0)::numeric as half_days,
    coalesce(sum(absence_fraction), 0)::numeric as absent_days,
    coalesce(sum(case when day_status in ('late', 'late_pending') then 1 else 0 end), 0)::numeric as late_days,
    coalesce(sum(case when day_status = 'late_excused' then 1 else 0 end), 0)::numeric as late_excused_days,
    coalesce(sum(case when day_status in ('remote', 'remote_approved') then worked_fraction else 0 end), 0)::numeric as remote_days,
    coalesce(sum(case when day_status = 'remote_pending' then 1 else 0 end), 0)::numeric as remote_pending_days,
    coalesce(sum(case when day_status = 'remote_rejected' then 1 else 0 end), 0)::numeric as remote_rejected_days,
    coalesce(sum(case when day_status = 'missing_checkout' or missing_checkout_status = 'pending' then 1 else 0 end), 0)::numeric as missing_checkout_days,
    coalesce(sum(case when is_corrected then 1 else 0 end), 0)::numeric as corrected_days,
    coalesce(sum(case when day_status in ('late_pending', 'remote_pending') or missing_checkout_status = 'pending' then 1 else 0 end), 0)::numeric as pending_review_days,
    coalesce(sum(expected_minutes), 0)::integer as expected_minutes,
    coalesce(sum(tracked_minutes), 0)::integer as tracked_minutes
  from daily
  group by membership_id
),
scores as (
  select
    agg.*,
    case when expected_days <= 0 then 100::numeric else round(least(100::numeric, greatest(0::numeric, (worked_days / expected_days) * 100)), 2) end as attendance_score,
    case when worked_days <= 0 then case when expected_days <= 0 then 100::numeric else 0::numeric end else round(least(100::numeric, greatest(0::numeric, ((worked_days - late_days) / worked_days) * 100)), 2) end as punctuality_score,
    case when expected_minutes <= 0 then 100::numeric else round(least(100::numeric, greatest(0::numeric, (tracked_minutes::numeric / expected_minutes::numeric) * 100)), 2) end as work_time_score
  from agg
),
finalized as (
  select *, round((attendance_score * 0.50 + punctuality_score * 0.30 + work_time_score * 0.20), 2) as final_score
  from scores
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
  worked_days,
  present_days,
  approved_leave_days,
  half_days,
  absent_days,
  late_days,
  late_excused_days,
  remote_days,
  remote_pending_days,
  remote_rejected_days,
  missing_checkout_days,
  corrected_days,
  pending_review_days,
  expected_minutes,
  tracked_minutes,
  attendance_score,
  punctuality_score,
  work_time_score,
  final_score,
  jsonb_build_object(
    'date_range', jsonb_build_object('start_date', p_start_date, 'end_date', p_end_date),
    'weights', jsonb_build_object('attendance_score', 0.50, 'punctuality_score', 0.30, 'work_time_score', 0.20),
    'expected_days', expected_days,
    'worked_days', worked_days,
    'approved_leave_days', approved_leave_days,
    'half_days', half_days,
    'absent_days', absent_days,
    'late_days', late_days,
    'late_excused_days', late_excused_days,
    'remote_days', remote_days,
    'remote_pending_days', remote_pending_days,
    'remote_rejected_days', remote_rejected_days,
    'missing_checkout_days', missing_checkout_days,
    'corrected_days', corrected_days,
    'pending_review_days', pending_review_days,
    'expected_minutes', expected_minutes,
    'tracked_minutes', tracked_minutes,
    'attendance_score', attendance_score,
    'punctuality_score', punctuality_score,
    'work_time_score', work_time_score,
    'final_score', final_score
  ) as explanation
from finalized
order by final_score desc, full_name asc;
$$;

revoke execute on function public.get_performance_index(uuid, date, date, text) from anon, authenticated;

create or replace function public.build_eod_snapshot(
  p_location_id uuid,
  p_summary_date date
)
returns jsonb
language sql
stable
as $$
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

commit;
