# Supabase Schema Reference

This file mirrors the locked database design from the migration plan. It is a working reference for code migration, not a replacement for SQL migrations.

## Identity and company model

- `auth.users` is owned by Supabase Auth.
- `public.app_users` stores Office Ledger personal profile data.
- `public.organizations` stores company records.
- `public.locations` stores office, branch, or workspace records.
- `public.memberships` stores company-side employee identity.

Important rules:

- A user can have only one pending or active membership at a time.
- `app_users.active_membership_id` points only to an active membership.
- Organization owner is represented as `memberships.role = manager` and `memberships.is_owner = true`.
- System superadmin is represented by `app_users.system_role = superadmin`.
- Owner membership does not require an employee ID.
- Employee join requests must include employee ID, department, and designation.

## Operations tables

- `attendance_records`
- `leave_requests`
- `half_day_requests`
- `office_holidays`
- `holiday_change_requests`
- `tasks`
- `meetings`
- `announcements`
- `complaints`

## System tables

- `record_corrections`
- `notifications`
- `audit_logs`
- `eod_summaries`

## Reporting functions

- `get_member_day_status(p_location_id, p_start_date, p_end_date, p_segment)`
- `get_performance_index(p_location_id, p_start_date, p_end_date, p_segment)`
- `build_eod_snapshot(p_location_id, p_summary_date)`
- `get_eod_summary(p_location_id, p_summary_date)`
- `upsert_eod_manager_note(p_location_id, p_summary_date, p_manager_note)`

## Current TypeScript mapping

The initial TypeScript database type scaffold lives at:

```text
src/lib/supabase/database.types.ts
```

When the Supabase schema stabilizes, regenerate this file from the real project instead of hand-maintaining it.
