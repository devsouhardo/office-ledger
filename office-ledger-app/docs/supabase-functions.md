# Supabase Functions Reference

## Completed reporting functions in the target database

- `get_member_day_status`
- `get_performance_index`
- `build_eod_snapshot`
- `get_eod_summary`
- `upsert_eod_manager_note`

## Required business rule functions still pending

These functions are recommended before moving sensitive UI actions to production:

- `create_record_correction`
- `approve_leave_request`
- `reject_leave_request`
- `cancel_leave_request`
- `approve_half_day_request`
- `reject_half_day_request`
- `review_remote_attendance`
- `review_late_attendance`
- `review_missing_checkout`
- `approve_join_request`
- `reject_join_request`
- `deactivate_member`
- `promote_to_manager`
- `demote_to_employee`
- `grant_owner_access`
- `revoke_owner_access`
- `regenerate_invite_code`
- `create_holiday_direct`
- `request_holiday_change`
- `approve_holiday_change`
- `reject_holiday_change`

Each business function should validate actor permission, validate the business rule, update the source record, write audit logs when sensitive, write notifications where needed, and return the changed record.

Audit logs are not automatic. The app or database function must write them explicitly.
