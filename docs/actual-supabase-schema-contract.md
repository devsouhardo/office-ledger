# Actual Supabase schema contract

This project version is aligned with the real Supabase schema used by the current Office Ledger project.

## Identity chain

```text
auth.users.id
-> public.app_users.auth_user_id
-> public.app_users.id
-> public.memberships.user_id
-> public.memberships.id
```

Rules:

- `auth.users.id` is never used as `memberships.user_id`.
- `app_users.id` is the application user id.
- `memberships.id` is used for attendance, leave, half-day, holiday, notifications, audit actor membership, task assignment, complaints, and review fields.
- Normal users do not get a `system_role` value.
- `system_role` only supports `superadmin`.

## Key table differences from earlier generated code

- `app_users` has both `id` and `auth_user_id`.
- `organizations` does not store `invite_code`.
- `locations` stores `invite_code`.
- `locations` uses `remote_work_allowed`, not `remote_work_enabled`.
- `memberships` uses `user_id`, not `app_user_id`.
- `leave_requests` uses `requester_membership_id` and `requested_day_count`.
- `half_day_requests` uses `requester_membership_id` and `half`.
- `holiday_change_requests` uses `requested_date`, `requested_title`, and `requested_note`.
- `audit_logs` uses `actor_user_id`, `before_payload`, `after_payload`, and `reason`.

## Enum values the app must use

```text
system_role: superadmin
membership_role: employee, manager
membership_status: pending, active, rejected, deactivated
check_in_mode: office, remote
remote_approval_status: not_required, pending, approved, rejected
late_review_status: not_required, pending, excused, kept_late
missing_checkout_status: not_required, pending, reviewed
leave_type: sick, casual
request_status: pending, approved, rejected, cancelled
half_day_period: first_half, second_half
holiday_change_action: create, edit, remove
task_status: backlog, todo, in_progress, done
task_priority: low, medium, high, urgent
meeting_status: scheduled, cancelled
announcement_audience: all, employees, managers, department
complaint_category: general, hr, technical, office, other
complaint_status: new, reviewing, resolved
correction_scope: performance_day
```

## RLS and service role usage

The browser client should handle auth and safe reads. Most mutations are routed through server API handlers using the service role key.

Server-side admin is used for:

- profile creation and completion
- organization setup
- join requests
- membership approvals and authority changes
- attendance writes and reviews
- leave and half-day writes and reviews
- holiday changes
- tasks, meetings, announcements, complaints
- audit logs and notifications
- EOD and Performance Index RPC calls

## SQL functions

The app uses server routes to call:

```text
get_member_day_status
get_performance_index
get_eod_summary
upsert_eod_manager_note
```

These RPC calls are not exposed to normal authenticated users directly.
