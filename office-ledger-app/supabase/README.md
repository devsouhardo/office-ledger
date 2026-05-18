# Supabase schema note

This app is now aligned to the existing Office Ledger Supabase project schema that was already applied through the SQL batches shared during the migration conversation.

Do not run the old generated migration from earlier zips. It used the wrong identity model.

The live schema uses this identity chain:

```text
auth.users.id -> app_users.auth_user_id -> app_users.id -> memberships.user_id -> memberships.id
```

Normal users have `system_role = null`. The only value in the `system_role` enum is `superadmin`.

Most writes must go through server routes with `SUPABASE_SERVICE_ROLE_KEY`, because RLS grants authenticated users only limited direct update permissions.

## Current required patch

Apply `supabase/migrations/202605170001_first_day_grace_and_owner_corrections.sql` to the existing Supabase project before testing Performance Index or EOD.

This patch keeps the existing resolver as `get_member_day_status_base_before_first_day_grace` and creates a wrapper named `get_member_day_status` that adds the first active working day grace rule.

First-day grace rule:

```text
For a newly activated member, the first valid working day on or after approved_at is treated as an onboarding day. If the member has any non-rejected attendance record on that day, the day counts as present with full expected work credit, regardless of check-in time. The raw attendance record remains unchanged.
```
