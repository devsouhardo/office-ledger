-- #100: get_member_day_status computes every member of the location even when only
-- one membership is needed (performance daily drawer, corrections). Add an optional
-- membership filter and push it into the base CTE so the per-row lateral grace-day
-- lookup only runs for the members actually requested.
--
-- #181/#182: get_performance_index (point-based) has two independent bugs in the
-- same function -- fixed together since both migrations would otherwise touch the
-- same CREATE OR REPLACE body.
--   #181: point_attendance_percentage divides by expected_days, which still counts
--   approved leave days in the denominator, so leave silently deflates attendance.
--   effective_expected_days (expected_days - approved_leave_days) already exists in
--   the same CTE but was never plugged into the percentage.
--   #182: the first_day_grace credit in the `daily` CTE is checked after the raw
--   check-in/check-out recompute, so a graced new hire who actually checks out gets
--   real hours instead of full expected credit -- the ranking then contradicts the
--   daily breakdown for the same day.

begin;

-- CREATE OR REPLACE cannot add a parameter: Postgres resolves overloads by argument
-- *types*, and (uuid,date,date,text,uuid) is a distinct signature from
-- (uuid,date,date,text), not a replacement of it. Without this drop, both versions
-- would exist afterward and every 4-argument call (including get_performance_index's
-- own body, below) becomes ambiguous between them.
drop function if exists public.get_member_day_status(uuid, date, date, text);

create function public.get_member_day_status(
  p_location_id uuid,
  p_start_date date,
  p_end_date date,
  p_segment text default 'employees',
  p_membership_id uuid default null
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

comment on function public.get_member_day_status(uuid, date, date, text, uuid) is
'Office Ledger day resolver with first active working day grace. On the first valid working day on or after approved_at, any non-rejected check-in counts as present with full expected credit. Raw records remain preserved. p_membership_id optionally restricts the result to one member so single-member callers (performance daily drawer, corrections, employee profile) do not compute the whole roster.';

-- The drop above created a brand-new catalog object, so it does not inherit the
-- anon/authenticated revoke + service_role grant that 202607270001 applied to the old
-- one. `alter default privileges revoke execute on functions from public` (also from
-- that migration) already keeps anon/authenticated off by default; re-grant the
-- service-role access the app's server client actually needs.
revoke all on function public.get_member_day_status(uuid, date, date, text, uuid) from public, anon, authenticated;
grant execute on function public.get_member_day_status(uuid, date, date, text, uuid) to service_role;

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
  no_show_days numeric,
  missing_checkout_days numeric,
  corrected_days numeric,
  pending_review_days numeric,
  expected_minutes integer,
  tracked_minutes numeric,
  attendance_score numeric,
  attendance_points numeric,
  attendance_percentage numeric,
  punctuality_score numeric,
  work_time_score numeric,
  final_score numeric,
  explanation jsonb
)
language sql
stable
as $$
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
      when greatest(expected_days - approved_leave_days, 0::numeric) <= 0 then 0::numeric
      else round((greatest(worked_days - no_show_days, 0::numeric) / greatest(expected_days - approved_leave_days, 0::numeric)) * 100, 2)
    end as point_attendance_percentage,
    case
      when expected_minutes <= 0 then 0::numeric
      else round((tracked_minutes::numeric / expected_minutes::numeric) * 100, 2)
    end as productivity_index
  from agg
),
finalized as (
  select
    *,
    round((point_attendance_percentage + productivity_index) / 2, 2) as performance_index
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

comment on function public.get_performance_index(uuid, date, date, text) is
'Office Ledger Performance Index using the point-based penalty system: attendance points, attendance percentage, productivity index, and their average. Attendance percentage divides by effective_expected_days (expected_days minus approved leave) so compliant approved leave does not deflate the ratio. The daily first_day_grace credit is checked before the raw check-in/check-out recompute so a graced new hire keeps full expected credit even after checking out.';

commit;
