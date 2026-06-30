-- Office Ledger initial schema
-- Auto-generated from production Supabase introspection on 2026-06-30
-- Contains base tables, enums, and foreign key constraints.
-- Functions and indexes are in subsequent migration files.

begin;

-- ============================================================
-- ENUMS
-- ============================================================

create type public.system_role as enum ('superadmin');
create type public.membership_role as enum ('employee', 'manager');
create type public.membership_status as enum ('pending', 'active', 'rejected', 'deactivated');
create type public.check_in_mode as enum ('office', 'remote');
create type public.remote_approval_status as enum ('not_required', 'pending', 'approved', 'rejected');
create type public.late_review_status as enum ('not_required', 'pending', 'excused', 'kept_late');
create type public.missing_checkout_status as enum ('not_required', 'pending', 'reviewed');
create type public.leave_type as enum ('sick', 'casual');
create type public.request_status as enum ('pending', 'approved', 'rejected', 'cancelled');
create type public.half_day_period as enum ('first_half', 'second_half');
create type public.holiday_change_action as enum ('create', 'edit', 'remove');
create type public.task_status as enum ('backlog', 'todo', 'in_progress', 'done');
create type public.task_priority as enum ('low', 'medium', 'high', 'urgent');
create type public.meeting_status as enum ('scheduled', 'cancelled');
create type public.announcement_audience as enum ('all', 'employees', 'managers', 'department');
create type public.complaint_category as enum ('general', 'hr', 'technical', 'office', 'other');
create type public.complaint_status as enum ('new', 'reviewing', 'resolved');
create type public.correction_scope as enum ('performance_day');
create type public.correction_source_type as enum ('attendance', 'leave', 'half_day', 'holiday', 'remote', 'late', 'missing_checkout', 'manual');

-- ============================================================
-- TABLES
-- ============================================================

-- Application users -- identity records linked to auth.users.
create table if not exists public.app_users (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null,
  full_name text not null,
  email text not null,
  phone text not null,
  system_role public.system_role,
  active_membership_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Top-level tenant record. All data belongs to an organization.
create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  billing_email text not null,
  is_active boolean not null default true,
  created_by_user_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Physical or virtual office locations within an organization.
create table if not exists public.locations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  name text not null,
  address text not null,
  timezone text not null default 'Asia/Dhaka',
  office_start_time time not null,
  office_end_time time not null,
  weekend_days smallint[] not null,
  late_threshold_minutes integer not null default 15,
  require_late_reason boolean not null,
  remote_work_allowed boolean not null,
  remote_days_per_week integer not null,
  require_remote_approval boolean not null,
  require_remote_reason boolean not null,
  paid_sick_leaves_per_year integer not null,
  paid_casual_leaves_per_year integer not null,
  invite_code text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Links a user to an organization/location with a role and status.
create table if not exists public.memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  organization_id uuid not null,
  location_id uuid not null,
  employee_id text,
  department text,
  designation text,
  joining_date date,
  role public.membership_role not null default 'employee',
  is_owner boolean not null,
  status public.membership_status not null default 'pending',
  invite_code_used text,
  approved_by_membership_id uuid,
  approved_at timestamptz,
  rejected_by_membership_id uuid,
  rejected_at timestamptz,
  rejection_note text,
  deactivated_by_membership_id uuid,
  deactivated_at timestamptz,
  deactivation_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Daily check-in/check-out records for each membership.
create table if not exists public.attendance_records (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  location_id uuid not null,
  membership_id uuid not null,
  attendance_date date not null,
  check_in_mode public.check_in_mode not null,
  check_in_at timestamptz not null,
  check_out_at timestamptz,
  late_by_minutes integer not null,
  late_reason text,
  late_review_status public.late_review_status not null default 'not_required',
  late_reviewed_by_membership_id uuid,
  late_reviewed_at timestamptz,
  remote_reason text,
  remote_approval_status public.remote_approval_status not null default 'not_required',
  remote_reviewed_by_membership_id uuid,
  remote_reviewed_at timestamptz,
  remote_rejection_note text,
  missing_checkout_status public.missing_checkout_status not null default 'not_required',
  missing_checkout_reviewed_by_membership_id uuid,
  missing_checkout_reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Leave (sick/casual) requests by members.
create table if not exists public.leave_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  location_id uuid not null,
  requester_membership_id uuid not null,
  leave_type public.leave_type not null,
  start_date date not null,
  end_date date not null,
  reason text not null,
  status public.request_status not null default 'pending',
  requested_day_count numeric not null,
  reviewed_by_membership_id uuid,
  reviewed_at timestamptz,
  review_note text,
  rejection_note text,
  cancelled_by_membership_id uuid,
  cancelled_at timestamptz,
  cancellation_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Half-day requests (first or second half).
create table if not exists public.half_day_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  location_id uuid not null,
  requester_membership_id uuid not null,
  request_date date not null,
  half public.half_day_period not null,
  reason text not null,
  status public.request_status not null default 'pending',
  reviewed_by_membership_id uuid,
  reviewed_at timestamptz,
  review_note text,
  rejection_note text,
  cancelled_by_membership_id uuid,
  cancelled_at timestamptz,
  cancellation_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Office-declared holidays (non-working days).
create table if not exists public.office_holidays (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  location_id uuid not null,
  holiday_date date not null,
  title text not null,
  note text,
  is_active boolean not null default true,
  created_by_membership_id uuid not null,
  approved_by_membership_id uuid,
  approved_at timestamptz,
  removed_by_membership_id uuid,
  removed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Requests to create, edit, or remove a holiday.
create table if not exists public.holiday_change_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  location_id uuid not null,
  holiday_id uuid,
  action public.holiday_change_action not null,
  requested_date date,
  requested_title text,
  requested_note text,
  status public.request_status not null default 'pending',
  requested_by_membership_id uuid not null,
  reviewed_by_membership_id uuid,
  reviewed_at timestamptz,
  rejection_note text,
  cancelled_by_membership_id uuid,
  cancelled_at timestamptz,
  cancellation_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Assigned tasks with status, priority, and deadline.
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  location_id uuid not null,
  title text not null,
  description text,
  status public.task_status not null default 'todo',
  priority public.task_priority not null default 'medium',
  deadline date,
  assigned_to_membership_id uuid,
  assigned_by_membership_id uuid not null,
  archived_at timestamptz,
  archived_by_membership_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Scheduled meetings for a location.
create table if not exists public.meetings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  location_id uuid not null,
  created_by_membership_id uuid not null,
  title text not null,
  meeting_date date not null,
  start_time time not null,
  end_time time not null,
  description text,
  meeting_link text,
  status public.meeting_status not null default 'scheduled',
  cancelled_at timestamptz,
  cancelled_by_membership_id uuid,
  cancellation_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Location-scoped announcements.
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  location_id uuid not null,
  created_by_membership_id uuid not null,
  title text not null,
  content text not null,
  audience public.announcement_audience not null default 'all',
  department text,
  is_pinned boolean not null,
  expires_at timestamptz,
  archived_at timestamptz,
  archived_by_membership_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Complaints filed by members.
create table if not exists public.complaints (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  location_id uuid not null,
  created_by_membership_id uuid not null,
  title text not null,
  description text not null,
  category public.complaint_category not null default 'general',
  is_anonymous boolean not null,
  status public.complaint_status not null default 'new',
  reviewed_by_membership_id uuid,
  reviewed_at timestamptz,
  resolution_note text,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Corrections applied to attendance or other records.
create table if not exists public.record_corrections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  location_id uuid not null,
  membership_id uuid not null,
  correction_date date not null,
  correction_scope public.correction_scope not null default 'performance_day',
  source_type public.correction_source_type not null default 'manual',
  source_id uuid,
  before_payload jsonb not null,
  after_payload jsonb not null,
  reason text not null,
  created_by_membership_id uuid not null,
  created_at timestamptz not null default now()
);

-- In-app notifications delivered to members.
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  location_id uuid not null,
  recipient_membership_id uuid not null,
  source_type text not null,
  source_id uuid,
  title text not null,
  message text not null,
  href text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

-- Append-only platform audit trail.
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid,
  location_id uuid,
  actor_membership_id uuid,
  actor_user_id uuid,
  action text not null,
  target_type text not null,
  target_id uuid,
  before_payload jsonb,
  after_payload jsonb,
  reason text,
  created_at timestamptz not null default now()
);

-- Pre-computed end-of-day summary snapshots.
create table if not exists public.eod_summaries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  location_id uuid not null,
  summary_date date not null,
  snapshot jsonb not null,
  manager_note text,
  locked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============================================================
-- FOREIGN KEY CONSTRAINTS
-- ============================================================

alter table only public.app_users
  add constraint app_users_auth_user_id_fkey
  foreign key (auth_user_id) references auth.users(id)
  on delete cascade;

alter table only public.app_users
  add constraint app_users_active_membership_id_fkey
  foreign key (active_membership_id) references public.memberships(id)
  on delete set null;

alter table only public.organizations
  add constraint organizations_created_by_user_id_fkey
  foreign key (created_by_user_id) references public.app_users(id)
  on delete cascade;

alter table only public.locations
  add constraint locations_organization_id_fkey
  foreign key (organization_id) references public.organizations(id)
  on delete cascade;

alter table only public.memberships
  add constraint memberships_user_id_fkey
  foreign key (user_id) references public.app_users(id)
  on delete cascade;

alter table only public.memberships
  add constraint memberships_organization_id_fkey
  foreign key (organization_id) references public.organizations(id)
  on delete cascade;

alter table only public.memberships
  add constraint memberships_location_id_fkey
  foreign key (location_id) references public.locations(id)
  on delete cascade;

alter table only public.memberships
  add constraint memberships_approved_by_membership_id_fkey
  foreign key (approved_by_membership_id) references public.memberships(id)
  on delete set null;

alter table only public.memberships
  add constraint memberships_rejected_by_membership_id_fkey
  foreign key (rejected_by_membership_id) references public.memberships(id)
  on delete set null;

alter table only public.memberships
  add constraint memberships_deactivated_by_membership_id_fkey
  foreign key (deactivated_by_membership_id) references public.memberships(id)
  on delete set null;

alter table only public.attendance_records
  add constraint attendance_records_organization_id_fkey
  foreign key (organization_id) references public.organizations(id)
  on delete cascade;

alter table only public.attendance_records
  add constraint attendance_records_location_id_fkey
  foreign key (location_id) references public.locations(id)
  on delete cascade;

alter table only public.attendance_records
  add constraint attendance_records_membership_id_fkey
  foreign key (membership_id) references public.memberships(id)
  on delete cascade;

alter table only public.attendance_records
  add constraint attendance_records_late_reviewed_by_membership_id_fkey
  foreign key (late_reviewed_by_membership_id) references public.memberships(id)
  on delete set null;

alter table only public.attendance_records
  add constraint attendance_records_remote_reviewed_by_membership_id_fkey
  foreign key (remote_reviewed_by_membership_id) references public.memberships(id)
  on delete set null;

alter table only public.attendance_records
  add constraint attendance_records_missing_checkout_reviewed_by_membership_id_fkey
  foreign key (missing_checkout_reviewed_by_membership_id) references public.memberships(id)
  on delete set null;

alter table only public.leave_requests
  add constraint leave_requests_organization_id_fkey
  foreign key (organization_id) references public.organizations(id)
  on delete cascade;

alter table only public.leave_requests
  add constraint leave_requests_location_id_fkey
  foreign key (location_id) references public.locations(id)
  on delete cascade;

alter table only public.leave_requests
  add constraint leave_requests_requester_membership_id_fkey
  foreign key (requester_membership_id) references public.memberships(id)
  on delete cascade;

alter table only public.leave_requests
  add constraint leave_requests_reviewed_by_membership_id_fkey
  foreign key (reviewed_by_membership_id) references public.memberships(id)
  on delete set null;

alter table only public.leave_requests
  add constraint leave_requests_cancelled_by_membership_id_fkey
  foreign key (cancelled_by_membership_id) references public.memberships(id)
  on delete set null;

alter table only public.half_day_requests
  add constraint half_day_requests_organization_id_fkey
  foreign key (organization_id) references public.organizations(id)
  on delete cascade;

alter table only public.half_day_requests
  add constraint half_day_requests_location_id_fkey
  foreign key (location_id) references public.locations(id)
  on delete cascade;

alter table only public.half_day_requests
  add constraint half_day_requests_requester_membership_id_fkey
  foreign key (requester_membership_id) references public.memberships(id)
  on delete cascade;

alter table only public.half_day_requests
  add constraint half_day_requests_reviewed_by_membership_id_fkey
  foreign key (reviewed_by_membership_id) references public.memberships(id)
  on delete set null;

alter table only public.half_day_requests
  add constraint half_day_requests_cancelled_by_membership_id_fkey
  foreign key (cancelled_by_membership_id) references public.memberships(id)
  on delete set null;

alter table only public.office_holidays
  add constraint office_holidays_organization_id_fkey
  foreign key (organization_id) references public.organizations(id)
  on delete cascade;

alter table only public.office_holidays
  add constraint office_holidays_location_id_fkey
  foreign key (location_id) references public.locations(id)
  on delete cascade;

alter table only public.office_holidays
  add constraint office_holidays_created_by_membership_id_fkey
  foreign key (created_by_membership_id) references public.memberships(id)
  on delete cascade;

alter table only public.office_holidays
  add constraint office_holidays_approved_by_membership_id_fkey
  foreign key (approved_by_membership_id) references public.memberships(id)
  on delete set null;

alter table only public.office_holidays
  add constraint office_holidays_removed_by_membership_id_fkey
  foreign key (removed_by_membership_id) references public.memberships(id)
  on delete set null;

alter table only public.holiday_change_requests
  add constraint holiday_change_requests_organization_id_fkey
  foreign key (organization_id) references public.organizations(id)
  on delete cascade;

alter table only public.holiday_change_requests
  add constraint holiday_change_requests_location_id_fkey
  foreign key (location_id) references public.locations(id)
  on delete cascade;

alter table only public.holiday_change_requests
  add constraint holiday_change_requests_holiday_id_fkey
  foreign key (holiday_id) references public.office_holidays(id)
  on delete set null;

alter table only public.holiday_change_requests
  add constraint holiday_change_requests_requested_by_membership_id_fkey
  foreign key (requested_by_membership_id) references public.memberships(id)
  on delete cascade;

alter table only public.holiday_change_requests
  add constraint holiday_change_requests_reviewed_by_membership_id_fkey
  foreign key (reviewed_by_membership_id) references public.memberships(id)
  on delete set null;

alter table only public.holiday_change_requests
  add constraint holiday_change_requests_cancelled_by_membership_id_fkey
  foreign key (cancelled_by_membership_id) references public.memberships(id)
  on delete set null;

alter table only public.tasks
  add constraint tasks_organization_id_fkey
  foreign key (organization_id) references public.organizations(id)
  on delete cascade;

alter table only public.tasks
  add constraint tasks_location_id_fkey
  foreign key (location_id) references public.locations(id)
  on delete cascade;

alter table only public.tasks
  add constraint tasks_assigned_to_membership_id_fkey
  foreign key (assigned_to_membership_id) references public.memberships(id)
  on delete set null;

alter table only public.tasks
  add constraint tasks_assigned_by_membership_id_fkey
  foreign key (assigned_by_membership_id) references public.memberships(id)
  on delete cascade;

alter table only public.tasks
  add constraint tasks_archived_by_membership_id_fkey
  foreign key (archived_by_membership_id) references public.memberships(id)
  on delete set null;

alter table only public.meetings
  add constraint meetings_organization_id_fkey
  foreign key (organization_id) references public.organizations(id)
  on delete cascade;

alter table only public.meetings
  add constraint meetings_location_id_fkey
  foreign key (location_id) references public.locations(id)
  on delete cascade;

alter table only public.meetings
  add constraint meetings_created_by_membership_id_fkey
  foreign key (created_by_membership_id) references public.memberships(id)
  on delete cascade;

alter table only public.meetings
  add constraint meetings_cancelled_by_membership_id_fkey
  foreign key (cancelled_by_membership_id) references public.memberships(id)
  on delete set null;

alter table only public.announcements
  add constraint announcements_organization_id_fkey
  foreign key (organization_id) references public.organizations(id)
  on delete cascade;

alter table only public.announcements
  add constraint announcements_location_id_fkey
  foreign key (location_id) references public.locations(id)
  on delete cascade;

alter table only public.announcements
  add constraint announcements_created_by_membership_id_fkey
  foreign key (created_by_membership_id) references public.memberships(id)
  on delete cascade;

alter table only public.announcements
  add constraint announcements_archived_by_membership_id_fkey
  foreign key (archived_by_membership_id) references public.memberships(id)
  on delete set null;

alter table only public.complaints
  add constraint complaints_organization_id_fkey
  foreign key (organization_id) references public.organizations(id)
  on delete cascade;

alter table only public.complaints
  add constraint complaints_location_id_fkey
  foreign key (location_id) references public.locations(id)
  on delete cascade;

alter table only public.complaints
  add constraint complaints_created_by_membership_id_fkey
  foreign key (created_by_membership_id) references public.memberships(id)
  on delete cascade;

alter table only public.complaints
  add constraint complaints_reviewed_by_membership_id_fkey
  foreign key (reviewed_by_membership_id) references public.memberships(id)
  on delete set null;

alter table only public.record_corrections
  add constraint record_corrections_organization_id_fkey
  foreign key (organization_id) references public.organizations(id)
  on delete cascade;

alter table only public.record_corrections
  add constraint record_corrections_location_id_fkey
  foreign key (location_id) references public.locations(id)
  on delete cascade;

alter table only public.record_corrections
  add constraint record_corrections_membership_id_fkey
  foreign key (membership_id) references public.memberships(id)
  on delete cascade;

alter table only public.record_corrections
  add constraint record_corrections_created_by_membership_id_fkey
  foreign key (created_by_membership_id) references public.memberships(id)
  on delete cascade;

alter table only public.notifications
  add constraint notifications_organization_id_fkey
  foreign key (organization_id) references public.organizations(id)
  on delete cascade;

alter table only public.notifications
  add constraint notifications_location_id_fkey
  foreign key (location_id) references public.locations(id)
  on delete cascade;

alter table only public.notifications
  add constraint notifications_recipient_membership_id_fkey
  foreign key (recipient_membership_id) references public.memberships(id)
  on delete cascade;

alter table only public.audit_logs
  add constraint audit_logs_organization_id_fkey
  foreign key (organization_id) references public.organizations(id)
  on delete set null;

alter table only public.audit_logs
  add constraint audit_logs_location_id_fkey
  foreign key (location_id) references public.locations(id)
  on delete set null;

alter table only public.audit_logs
  add constraint audit_logs_actor_membership_id_fkey
  foreign key (actor_membership_id) references public.memberships(id)
  on delete set null;

alter table only public.audit_logs
  add constraint audit_logs_actor_user_id_fkey
  foreign key (actor_user_id) references public.app_users(id)
  on delete set null;

alter table only public.eod_summaries
  add constraint eod_summaries_organization_id_fkey
  foreign key (organization_id) references public.organizations(id)
  on delete cascade;

alter table only public.eod_summaries
  add constraint eod_summaries_location_id_fkey
  foreign key (location_id) references public.locations(id)
  on delete cascade;
-- ============================================================
-- BASE FUNCTIONS
-- ============================================================
-- get_member_day_status is renamed by migration 202605170001
-- to get_member_day_status_base_before_first_day_grace and
-- then wrapped. This is that original base function.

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
  select
    m.id as membership_id,
    m.organization_id,
    m.location_id,
    ar.attendance_date as work_date,
    u.full_name,
    u.email,
    u.phone,
    m.employee_id,
    m.department,
    m.designation,
    m.role,
    m.is_owner,
    'unknown'::text as raw_day_status,
    'unknown'::text as day_status,
    0::numeric as expected_work_fraction,
    0::numeric as worked_fraction,
    0::numeric as absence_fraction,
    0::numeric as approved_leave_fraction,
    0::numeric as half_day_fraction,
    false as is_weekend,
    false as is_holiday,
    false as has_attendance,
    'office'::public.check_in_mode as check_in_mode,
    ar.check_in_at,
    ar.check_out_at,
    0::integer as late_by_minutes,
    'not_required'::public.late_review_status as late_review_status,
    'not_required'::public.remote_approval_status as remote_approval_status,
    'not_required'::public.missing_checkout_status as missing_checkout_status,
    0::integer as expected_minutes,
    0::integer as tracked_minutes,
    null::uuid as correction_id,
    null::text as correction_reason,
    false as is_corrected,
    '{}'::jsonb as detail
  from public.memberships m
  join public.app_users u on u.id = m.user_id
  left join public.attendance_records ar on ar.membership_id = m.id
  where m.location_id = p_location_id
    and (p_segment = 'all' or (p_segment = 'employees' and m.role = 'employee') or (p_segment = 'managers' and m.role = 'manager'))
    and ar.attendance_date between p_start_date and p_end_date;
$$;

revoke execute on function public.get_member_day_status(uuid, date, date, text) from anon, authenticated;

-- Unique constraint on auth_user_id (needed for upsert on conflict)
CREATE UNIQUE INDEX IF NOT EXISTS app_users_auth_user_id_unique ON public.app_users (auth_user_id);

commit;