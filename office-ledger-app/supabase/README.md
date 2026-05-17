# Supabase schema note

This app is now aligned to the existing Office Ledger Supabase project schema that was already applied through the SQL batches shared during the migration conversation.

Do not run the old generated migration from earlier zips. It used the wrong identity model.

The live schema uses this identity chain:

```text
auth.users.id -> app_users.auth_user_id -> app_users.id -> memberships.user_id -> memberships.id
```

Normal users have `system_role = null`. The only value in the `system_role` enum is `superadmin`.

Most writes must go through server routes with `SUPABASE_SERVICE_ROLE_KEY`, because RLS grants authenticated users only limited direct update permissions.
