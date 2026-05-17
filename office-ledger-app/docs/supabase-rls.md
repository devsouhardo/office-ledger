# Supabase RLS Reference

Baseline RLS exists in the target database plan. The application should still treat RLS as a safety layer, not as the only business logic layer.

## Helper concepts

The target database includes helper functions such as:

- `current_app_user_id`
- `current_active_membership_id`
- `is_superadmin`
- `is_self_membership`
- `is_active_member_of_org`
- `is_active_member_of_location`
- `is_manager_of_location`
- `is_owner_of_org`
- `can_review_member`
- `can_read_announcement`

## Application rule

Sensitive writes should not be scattered across client components. They should go through server services or database business rule functions.

Examples:

- approval and rejection workflows
- authority changes
- deactivation
- invite code regeneration
- official record corrections
- audit log creation

## Service role rule

`SUPABASE_SERVICE_ROLE_KEY` must only be used in server-side files. It must never be imported by client components.
