-- Switch Performance Index to the point-based penalty system.

begin;

drop function if exists public.get_performance_index(uuid, date, date, text);

create function public.get_performance_index(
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
      when ar.check_in_at is not null and ar.check_out_at is not null and ar.check_out_at > ar.check_in_at
        then round((extract(epoch from (ar.check_out_at - ar.check_in_at)) / 60)::numeric, 2)
      when coalesce(d.detail->>'first_day_grace', 'false') = 'true' then d.expected_minutes::numeric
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
      when expected_days <= 0 then 0::numeric
      else round((greatest(worked_days - no_show_days, 0::numeric) / expected_days) * 100, 2)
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

revoke execute on function public.get_performance_index(uuid, date, date, text) from anon, authenticated;

comment on function public.get_performance_index(uuid, date, date, text) is
'Office Ledger Performance Index using the point-based penalty system: attendance points, attendance percentage, productivity index, and their average.';

commit;
