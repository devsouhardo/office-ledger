# Office Ledger Supabase Migration Plan

## 0. Purpose of this file

This file transfers the full planning context from the previous conversation into a single `PLAN.md`.

The next agent must read this file before touching the codebase.

The goal is to migrate the current Office Ledger project from the old MongoDB and NextAuth architecture to a clean Supabase architecture.

The product is not published yet, so there is no production MongoDB data to migrate. The plan is to reroute the project to Supabase, rebuild the database source of truth correctly, then update the codebase to use Supabase Auth and Supabase Postgres.

The agent must not begin implementation until it has inspected the actual current codebase and is fully sure how the existing files are structured. If anything is unclear, the agent must ask before coding.

---

## 1. Current project status

### Product state

Office Ledger is an office management system with these major modules:

- Auth and onboarding
- Organization and office setup
- Membership and employee records
- Attendance
- Leave requests
- Half-day requests
- Holiday calendar
- Performance Index
- EOD Summary
- Employees and member profiles
- Manager Inbox
- Taskboard
- Meetings and calendar
- Announcements
- Complaints
- Notifications
- Audit logs
- Settings

The current app was originally built with:

- Next.js
- MongoDB
- Mongoose models
- NextAuth
- Workspace snapshot/store logic
- Dashboard pages using `useSession`, `getServerSession`, and old API routes

The new target architecture is:

- Supabase Auth for authentication
- Supabase Postgres for all data
- Supabase SQL functions for reporting logic
- Row Level Security as an extra safety layer
- Server-side route handlers or service functions for complex business workflows
- No MongoDB
- No Mongoose
- No NextAuth

### Important current codebase warning

The codebase still contains many old NextAuth and MongoDB dependencies. The agent must inspect the actual repository before editing.

Known old auth references from earlier search included:

- `src/proxy.ts`
- `src/components/Providers.tsx`
- `src/components/AppShell.tsx`
- `src/components/dashboard/DashboardHome.tsx`
- `src/lib/membership-context.ts`
- `src/lib/auth.ts`
- Many API routes under `src/app/api/**`
- Many dashboard pages under `src/app/(dashboard)/**`

The migration must be systematic. Do not patch random files without understanding how the current app is wired.

---

## 2. Database-first strategy

The user decided to build the database correctly first, then migrate the app code later.

The correct order is:

1. Finalize Supabase schema
2. Apply SQL migrations
3. Add constraints and indexes
4. Add baseline RLS policies
5. Add database reporting functions
6. Add seed and test data
7. Verify daily status, Performance Index, and EOD Summary logic
8. Add business rule functions for sensitive actions
9. Only then migrate the app code

The app code migration should happen after the database is trusted.

---

## 3. Supabase project status

A Supabase project has already been created.

The following dashboard setup was completed:

- Project URL copied
- Publishable or anon key copied
- Secret or service role key copied
- Email authentication configured
- Google authentication configured
- Redirect URLs configured for local development

The following environment variables are expected in the Next.js app:

```env
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
```

The service role key must never be used in browser code and must never be committed.

---

## 4. Supabase Auth strategy

Supabase Auth fully replaces NextAuth.

### Authentication methods

The app supports:

1. Email and password signup
2. Google OAuth signup and login

### User profile completion rule

Supabase Auth proves the user is authenticated, but Office Ledger account setup is not complete until the user has an app profile.

`auth.users` is owned by Supabase.

`public.app_users` is owned by Office Ledger.

For email signup, the user provides:

- Full name
- Email
- Phone number
- Password

For Google signup, Google may provide email and maybe name, but not phone. Therefore Google users must go through:

```text
Google login
↓
Check app_users
↓
If missing profile or phone
↓
Redirect to /complete-profile
↓
User provides full name and phone
↓
Create app_users
↓
Continue to /setup-office
```

There is no database trigger for creating `app_users`. The app creates or completes `app_users` after auth success.

---

## 5. Core product rules that are locked

### Identity model

- `auth.users` stores Supabase authentication identity.
- `app_users` stores personal profile data.
- `memberships` stores company-side identity and employee records.
- A user can edit only their own personal profile.
- Managers edit company-side membership records.
- Company-side records should not change if the user later edits personal profile details.

### Organization and location model

- `organizations` means company.
- `locations` means office, branch, or workspace.
- For now, one organization has one active location.
- The `locations` table is still kept because office rules belong there.
- Adding more locations is future work.
- During organization setup, the app creates:
  - 1 organization
  - 1 first office/location
  - 1 owner membership

### Role model

Internal model:

```text
employee = memberships.role = employee, is_owner = false
regular manager = memberships.role = manager, is_owner = false
organization owner = memberships.role = manager, is_owner = true
system superadmin = app_users.system_role = superadmin
```

There is no separate `supermanager` role.

### Membership rules

- One user can have only one open membership at a time.
- Open means pending or active.
- Rejected and deactivated memberships remain as history.
- A user can have old rejected or deactivated memberships.
- Only one active membership is allowed.
- `app_users.active_membership_id` points only to an active membership.
- Organization creator may or may not provide employee ID.
- Employees joining later must provide employee ID, department, and designation.
- `joining_date` is optional and display-only.
- `joining_date` must not affect attendance, leave, performance, or EOD.
- Use `approved_at` as the system activation date.
- Use `deactivated_at` to stop counting the member in future reports.
- Regular managers can edit non-sensitive company profile fields for employees and regular managers.
- Non-sensitive fields are:
  - `employee_id`
  - `department`
  - `designation`
  - `joining_date`
- Only organization owners can change authority fields like role, owner access, and deactivation.

### Authority rules

- Only organization owners can promote, demote, grant owner access, revoke owner access, or deactivate members.
- Regular managers cannot promote, demote, grant owner access, revoke owner access, or deactivate anyone.
- Last active owner protection is mandatory.
- The app must block:
  - Revoking owner access from the last owner
  - Demoting the last owner
  - Deactivating the last owner
- Deactivation does not delete the member.
- Deactivation sets:
  - `status = deactivated`
  - `deactivated_at`
  - `deactivated_by_membership_id`
  - optional `deactivation_note`
- Deactivation note is optional.
- All authority changes must create audit logs.

---

## 6. Completed database structure

The database was reset and rebuilt with the following migration groups.

### 001 Core identity

Completed tables:

- `app_users`
- `organizations`
- `locations`
- `memberships`

Completed enum types:

- `system_role`
- `membership_role`
- `membership_status`

Important constraints:

- Required full name, email, and phone on `app_users`
- Required organization billing email
- Required office address
- One active location per organization for now
- Unique invite code
- Owner must be manager
- Active membership requires `approved_at`
- Rejected membership requires `rejected_at`
- Deactivated membership requires `deactivated_at`
- One pending or active membership per user
- Active employee ID unique per organization
- `active_membership_id` references memberships

### 002 Attendance, leave, half-day, holidays

Completed tables:

- `attendance_records`
- `leave_requests`
- `half_day_requests`
- `office_holidays`
- `holiday_change_requests`

Completed enum types:

- `check_in_mode`
- `remote_approval_status`
- `late_review_status`
- `missing_checkout_status`
- `leave_type`
- `request_status`
- `half_day_period`
- `holiday_change_action`

Locked attendance rules:

- Attendance records store real check-in and checkout only.
- No fake attendance rows for absent, leave, holiday, or half-day.
- Check-in modes are only `office` and `remote`.
- One attendance record per member per date.
- Checkout is supported.
- Missing checkout counts fallback time until expected office end, but is flagged.
- No early checkout feature for now.
- Late reason depends on location policy.
- Remote reason depends on location policy.
- Remote weekly limit should be enforced by business logic.
- Owner does not check in.
- Employee attendance can be reviewed by regular manager or owner.
- Regular manager attendance can be reviewed only by organization owner.

Locked leave rules:

- Full-day leave types are only `sick` and `casual` for now.
- Leave request statuses are `pending`, `approved`, `rejected`, `cancelled`.
- Pending leave reserves balance.
- Approved leave removes expected work and does not penalize performance.
- Pending leave can be cancelled by requester.
- Approved leave can only be cancelled or reversed by manager or owner.
- Employee leave reviewed by manager or owner.
- Regular manager leave reviewed by owner only.
- Organization owner cannot request leave for now.
- Retroactive leave is allowed within 15 days.
- Retroactive leave approval requires a review note.
- Full-day leave approval should be blocked if valid attendance exists for that date, unless a future explicit override is designed.

Locked half-day rules:

- Half-day is separate from full-day leave.
- Half-day values are `first_half` and `second_half`.
- Half-day does not reduce sick or casual leave balance.
- Approved half-day reduces expected work to 0.5.
- Pending or approved half-day blocks another half-day request on the same date.
- Pending or approved full-day leave blocks half-day request on the same date.
- Employee half-day reviewed by manager or owner.
- Regular manager half-day reviewed by owner only.
- Organization owner cannot request half-day for now.

Locked holiday rules:

- Approved holidays live in `office_holidays`.
- Holiday workflow requests live in `holiday_change_requests`.
- Owner can create, edit, or remove holidays directly.
- Regular manager can request create, edit, or remove.
- Employee cannot create or request holidays.
- Pending holiday requests do not affect reports.
- Approved holidays remove expected work.
- Removed holidays become inactive, not deleted.

### 003 Operations

Completed tables:

- `tasks`
- `meetings`
- `announcements`
- `complaints`

Completed enum types:

- `task_status`
- `task_priority`
- `meeting_status`
- `announcement_audience`
- `complaint_category`
- `complaint_status`

Locked task rules:

- Managers create and assign tasks.
- Employees see assigned tasks.
- Employees cannot create tasks.
- Tasks are archived, not deleted.
- Employees may update status for assigned tasks if existing behavior allows it.

Locked meeting rules:

- Managers create meetings.
- Employees view meetings.
- Meetings can be scheduled or cancelled.
- Cancelled meetings stay in history.
- Meetings affect EOD display, not attendance or Performance Index.

Locked announcement rules:

- Managers and owners can create announcements.
- Employees can view announcements meant for them.
- Announcements are archived, not deleted.
- Announcements are not holidays.
- Holidays belong to Calendar.

Locked complaint rules:

- Employees and managers can submit complaints.
- Managers review and resolve complaints.
- Complaints are status-based, not deleted.
- Anonymous complaints hide reporter identity in normal UI, but still store `created_by_membership_id`.
- Complaints appear in Manager Inbox until resolved.
- Resolved complaints stay in history.

### 004 System records

Completed tables:

- `record_corrections`
- `notifications`
- `audit_logs`
- `eod_summaries`

Completed enum types:

- `correction_scope`
- `correction_source_type`

Locked correction rules:

- Managers can inspect daily performance records.
- Organization owners can correct previous daily records.
- Only organization owner can create a correction.
- Correction is allowed only for past days.
- One daily record can be corrected only one time.
- Unique key is `membership_id + correction_date + correction_scope`.
- Correction reason is required.
- Raw records are preserved.
- Correction affects Performance Index.
- Correction must be audit logged.
- Corrections are append-only.
- No edits or deletes.

Locked notification rules:

- Notifications point to source records.
- Notifications do not own business state.
- Unread means `read_at is null`.
- Read means `read_at` has timestamp.
- Notifications are kept for now.
- No automatic cleanup yet.

Locked audit log rules:

- Audit logs are append-only.
- Audit logs cannot be edited or deleted.
- Full audit trail is owner-only.
- Employees cannot view audit logs.
- Regular managers cannot view full audit logs.
- Sensitive actions must create audit logs.

Locked EOD rules:

- No manual EOD finalization.
- EOD is live during the day.
- EOD locks automatically after office end time using location timezone.
- Manager note is editable only before lock.
- Locked EOD snapshot is preserved.
- Post-lock corrections are shown separately.
- Copy option is always available.

### 005 Reporting functions

Completed SQL functions:

- `get_member_day_status(p_location_id, p_start_date, p_end_date, p_segment)`
- `get_performance_index(p_location_id, p_start_date, p_end_date, p_segment)`

The Performance Index formula has been moved to SQL.

Current SQL score weights:

```text
attendance_score = 50 percent
punctuality_score = 30 percent
work_time_score = 20 percent
```

This was set as an initial SQL formula. If the old TypeScript formula is different, the agent must locate the old formula and adjust the SQL function to match it exactly.

Daily status resolver output includes:

- raw day status
- corrected day status
- expected work fraction
- worked fraction
- absence fraction
- approved leave fraction
- half-day fraction
- attendance details
- late details
- remote details
- missing checkout details
- expected minutes
- tracked minutes
- correction fields
- detail JSON

Day status priority:

1. Not active
2. Holiday
3. Weekend
4. Approved full-day leave
5. Approved half-day
6. Attendance record
7. Remote approval status
8. Late review status
9. Missing checkout
10. Absent

Important behavior:

- Approved leave overrides absence.
- Retroactive approved leave changes Performance Index automatically.
- Original missing attendance is not deleted.
- Corrections override resolved status for reporting.
- Pending remote is not final present.
- Rejected remote is not present.
- Late never means absent.
- Excused late does not penalize punctuality.
- Missing checkout uses fallback time but stays flagged.

### 006 EOD functions

Completed SQL functions:

- `build_eod_snapshot(p_location_id, p_summary_date)`
- `get_eod_summary(p_location_id, p_summary_date)`
- `upsert_eod_manager_note(p_location_id, p_summary_date, p_manager_note)`

A bug in `get_eod_summary` and `upsert_eod_manager_note` was patched using `#variable_conflict use_column`.

EOD behavior:

- Live before office end time
- Locked after office end time
- Locked snapshot preserved
- Current snapshot also returned
- Post-lock corrections returned separately
- Manager note blocked after lock

### 007 RLS policies

Completed baseline RLS helper functions:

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

Completed baseline select and update policies for:

- `app_users`
- `organizations`
- `locations`
- `memberships`
- `attendance_records`
- `leave_requests`
- `half_day_requests`
- `office_holidays`
- `holiday_change_requests`
- `tasks`
- `meetings`
- `announcements`
- `complaints`
- `record_corrections`
- `notifications`
- `audit_logs`
- `eod_summaries`

Note: RLS is currently baseline. Most sensitive writes should happen through server-side code or business rule functions, not direct client writes.

### 008 Seed and test data

Seed data was created using real Supabase Auth users.

Test users created:

```text
owner@test.com = 4ba98803-88c9-4804-8f78-e37e0a739462
employee.one@test.com = a86885e5-34f1-40cc-ae1b-99268ab41310
employee.two@test.com = 15cb547f-582a-4968-b235-887f66a4e258
manager@test.com = df6c9446-de50-4b53-bd2e-f24e4328c54a
```

Password used for all seed users:

```text
112233
```

Seed data includes:

- 1 organization
- 1 location
- 1 owner membership
- 2 employee memberships
- 1 regular manager membership
- attendance records
- approved sick leave
- approved half-day
- office holiday
- task
- meeting
- announcement
- complaint
- one record correction
- one audit log

A seed issue was fixed by ensuring remote approved attendance includes:

- `remote_reviewed_by_membership_id`
- `remote_reviewed_at`

---

## 7. What remains in the database

The following database items still need to be added.

### 009 Business rule functions

Purpose:

Business rule functions make sensitive workflows safe and consistent.

The database currently has tables and reporting functions. It does not yet have controlled action functions for operations like approving leave, creating corrections, or reviewing remote attendance.

Without business functions, developers might update records but forget audit logs or business validations.

Add functions such as:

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

Each function should:

1. Validate actor permission
2. Validate business rule
3. Update or insert the source record
4. Insert audit log when sensitive
5. Insert notification where needed
6. Return the changed record

### Audit logs are not automatic

The `audit_logs` table does not automatically log actions by itself.

Audit logs must be written by:

- business rule functions, or
- server-side service functions, or
- carefully designed triggers

For this project, business rule functions are preferred because they can validate permissions, require reasons, and record action context.

### 010 More RLS hardening

Baseline RLS is done, but sensitive direct writes should remain blocked or controlled.

Later RLS should be reviewed per table and per operation.

For example:

- employees can update own notification read status
- users can update own `app_users.full_name` and `phone`
- sensitive membership writes should be server-side only
- corrections should be created only through business function
- audit logs should be select-only for owners and superadmins

### 011 Final schema documentation

Create final docs:

- `docs/supabase-schema.md`
- `docs/supabase-rls.md`
- `docs/supabase-functions.md`
- `docs/migration-strategy.md`

---

## 8. Performance Index final plan

The perfect Performance Index must be manager-only and attendance-based.

It must not claim to measure quality of work, skill, productivity quality, creativity, or employee value.

It measures:

- attendance reliability
- punctuality
- valid work presence
- tracked working time
- exceptions

### Current architecture

```text
Raw records
↓
get_member_day_status()
↓
record corrections applied
↓
get_performance_index()
↓
UI displays score and explanation
```

### Raw records used

- `memberships`
- `locations`
- `attendance_records`
- `leave_requests`
- `half_day_requests`
- `office_holidays`
- `record_corrections`

### Important Performance Index behavior

- Employees should not see Performance Index.
- Regular managers can see employee performance.
- Organization owners can see employees and regular managers.
- Organization owners do not have their own attendance performance because owners do not check in.
- Approved leave does not penalize performance.
- Approved half-day expects 0.5 work.
- Holiday and weekend expect 0 work.
- Retroactive approved leave updates Performance Index live.
- Corrections update Performance Index live.
- Locked EOD is not silently overwritten by corrections.
- Daily breakdown must be available for every employee and manager record shown.

### Daily breakdown UI plan

Location:

- Performance Index row click
- Employees page to member profile to Performance tab
- Attendance Tracker row click if applicable

Daily breakdown columns:

- Date
- Status
- Expected
- Worked
- Check-in
- Checkout
- Tracked time
- Flags
- Impact
- Actions

Manager can:

- inspect each day
- open source record
- review pending late
- review remote
- review missing checkout

Owner can additionally:

- correct record once for past days

### Correction UI plan

Use a serious correction modal.

Labels:

- Correct record
- Official correction
- Correction reason
- Original status
- Corrected status
- Correction history

Avoid labels like:

- Edit attendance
- Change score
- Delete mistake
- Fix score casually

Correction modal must show:

- Employee
- Date
- Current official status
- Current expected fraction
- Current worked fraction
- Current absence fraction
- Corrected status
- Corrected worked credit
- Optional corrected tracked minutes
- Required reason
- Confirmation checkbox saying the correction can only be made once and affects official reports
- Before and after preview

Correction history should show:

- Date
- Original status
- Corrected status
- Reason
- Corrected by
- Corrected at

---

## 9. EOD Summary final plan

EOD Summary is not manually finalized.

Behavior:

```text
During office day = live preview
After location office end time = locked snapshot
Manager note editable only before lock
Copy option always available
Post-lock corrections shown separately
```

EOD uses same day resolver as Performance Index.

EOD should show:

- Expected count or units
- Present
- Late
- Remote
- Approved leave
- Half-day
- Absent
- Missing checkout
- Pending reviews
- Meetings
- Open tasks
- Open complaints
- Holidays
- Corrections
- Manager note

EOD copied text should be office-friendly.

---

## 10. Manager Inbox final plan

Manager Inbox should not have its own main table.

It should be generated from source records:

- pending memberships
- pending leave requests
- pending half-day requests
- attendance remote pending
- attendance late pending
- attendance missing checkout pending
- holiday change requests pending
- complaints new or reviewing

Inbox sections:

- Needs Decision
- Needs Review
- Daily Exceptions
- Handled History

Regular managers can handle:

- employee join requests
- employee leave requests
- employee half-day requests
- employee late reviews
- employee remote approvals
- employee missing checkout reviews
- employee complaints

Organization owners can handle:

- everything regular managers handle
- regular manager leave requests
- regular manager half-day requests
- holiday change requests
- owner-level correction alerts
- critical warnings

Join requests:

- all join requests become employee by default
- regular manager can approve employee join requests
- organization owner can later promote employee to manager
- manager must review employee ID, department, designation, and joining date before approval

---

## 11. Settings final plan

Settings sections:

- Company
- Office
- Attendance
- Remote Work
- Leave Policy
- Invite Code
- Permissions
- Audit Trail

Access:

Employees:

- no settings access

Regular managers:

- view limited settings
- copy current invite code
- cannot regenerate invite code
- cannot edit company or policy settings

Organization owners:

- edit all settings
- regenerate invite code
- view audit trail

Invite code regeneration is owner-only.

---

## 12. Calendar final plan

Calendar should display data from source tables.

Sources:

- `meetings`
- `leave_requests`
- `half_day_requests`
- `office_holidays`
- `holiday_change_requests`

Calendar tabs:

- Meetings
- Approved Leave
- Holiday Calendar

Calendar effects:

- Meetings appear in EOD but do not affect attendance
- Approved leave affects attendance expectation and Performance Index
- Approved half-day affects expected work fraction
- Approved office holidays remove expected work
- Pending holiday requests do not affect reports
- Cancelled meetings stay as history

Holiday Calendar should be a real large monthly calendar grid.

Clicking a day should show:

- date details
- working day or holiday
- mark holiday
- edit holiday
- remove holiday
- pending request if any

---

## 13. App migration strategy

The agent must inspect the current codebase before implementation.

### First, audit the current code

Run searches like:

```bash
rg "next-auth|useSession|SessionProvider|getServerSession|signIn|signOut" src
rg "mongoose|MONGODB_URI|connectDB|dbConnect|models/" src
rg "@/lib/auth|authOptions|membership-context" src
```

Then map old modules to new Supabase modules.

### Remove old stack carefully

Eventually remove or replace:

- NextAuth route
- `src/lib/auth.ts`
- `src/types/next-auth.d.ts`
- `SessionProvider`
- `withAuth` middleware or proxy
- `useSession`
- `getServerSession`
- MongoDB connection code
- Mongoose models
- old workspace snapshot assumptions that rely on MongoDB

Do not delete everything at once unless you have mapped all replacements.

### Add Supabase client layer

Expected files:

```text
src/lib/supabase/client.ts
src/lib/supabase/server.ts
src/lib/supabase/admin.ts
src/lib/supabase/database.types.ts
```

Use:

- browser client for client components
- server client for server components and route handlers
- admin client only in server-side code with service role key

### Add app context layer

Replace old session context with a helper like:

```ts
getCurrentAppContext()
```

It should return:

- auth user
- app user
- active membership
- organization
- location
- role flags

Suggested return shape:

```ts
{
  authUser,
  appUser,
  membership,
  organization,
  location,
  permissions: {
    isEmployee,
    isManager,
    isOwner,
    isSuperadmin
  }
}
```

Then create helpers:

- `requireAuth`
- `requireCompletedProfile`
- `requireActiveMembership`
- `requireManager`
- `requireOwner`
- `requireSuperadmin`

### Auth pages to implement

Routes:

- `/login`
- `/register`
- `/auth/callback`
- `/complete-profile`
- `/setup-office`

Email signup flow:

```text
register
↓
Supabase Auth signup
↓
create app_users
↓
setup-office
```

Google flow:

```text
Google OAuth
↓
auth callback
↓
if app_users missing or incomplete
↓
complete-profile
↓
setup-office
```

### Setup office flow

`/setup-office` should create:

- organization
- location
- owner membership
- update `app_users.active_membership_id`

Owner membership:

```text
role = manager
is_owner = true
status = active
approved_at = now()
```

Organization setup fields:

- company name
- billing email
- office name
- office address
- timezone
- office start time
- office end time
- weekend days
- late threshold
- require late reason
- remote policy
- leave policy
- invite code generation

### Dashboard routing

Routing should be based on Supabase app context:

- no auth → `/login`
- auth but no complete profile → `/complete-profile`
- profile but no active membership → `/setup-office`
- active employee → employee dashboard
- active manager → manager dashboard
- owner → manager dashboard with owner features
- superadmin → superadmin dashboard

### AppShell migration

Rebuild `AppShell` around Supabase context.

Do not keep `useSession`.

Sidebar must respect role and rules:

Employee should not see:

- Performance Index
- employee management
- settings
- issue creation if not allowed
- manager inbox

Owner and manager should see appropriate management tools.

The sidebar is currently congested. Improve it using groups and topbar notifications.

### API route migration

Old API routes must be replaced gradually with Supabase route handlers or service functions.

Recommended service layer:

```text
src/server/services/auth-context.ts
src/server/services/membership-service.ts
src/server/services/attendance-service.ts
src/server/services/leave-service.ts
src/server/services/calendar-service.ts
src/server/services/performance-service.ts
src/server/services/eod-service.ts
src/server/services/notification-service.ts
src/server/services/audit-service.ts
```

Do not scatter Supabase queries everywhere.

---

## 14. UI and feature issues from previous project review

The following existing UI issues were reported and should be addressed during the migration:

- Sidebar is congested.
- Green box on dashboard is not needed.
- Setup office should not show step names and numbers.
- Setup office should show progress bars instead.
- Workspace name and company name should not be separate.
- Keep company name only.
- Merge setup sections 1 and 2.
- Inbox should not just be a sidebar item.
- Inbox should appear as a separate topbar icon or box with unseen count.
- Join request screen had no accept option.
- Employees page should show all employee list as main view.
- Employees page needs search and filters.
- Clicking employee should show profile and performance.
- Organization owner does not need check-in.
- Organization owner should get attendance reports only.
- Organization owner does not need to request leave.
- Performance override options are not needed.
- My Profile should have edit options for personal details.
- User can edit personal profile.
- Company membership info can only be edited by managers.
- Add concurrency later so different tabs/accounts work reliably.
- Holiday function was missing and must be implemented.
- Employee should not see Performance Index.
- Employee attendance page should show only own attendance history.
- Remove streak feature entirely.
- Calendar should be a real big monthly calendar.
- Clicking a day can mark it as holiday.
- Employee should not be able to create issue.
- Late notification issue persisted before and should be fixed by source-based notification and inbox logic.
- New meeting, new holiday, and approved holiday edits should notify employees.
- Approved holiday should be editable with proper manager or owner workflow.
- Manager can edit employee info.
- Owner can promote employee to manager and grant owner access.
- Archive must not delete records.
- Announcements should archive correctly without switching back to active unexpectedly.

---

## 15. Important warnings for the next agent

The agent must not start coding immediately.

The agent must first:

1. Read this plan fully
2. Inspect current codebase
3. Identify current file structure
4. Identify current auth wrappers
5. Identify old MongoDB and NextAuth dependencies
6. Map every old feature to the new Supabase tables and functions
7. Ask the user if anything is unclear
8. Only then implement

The user explicitly wants careful planning and implementation.

If a required decision is unclear, ask the user before implementing.

If the current codebase contradicts this plan, report the contradiction and ask before changing.

---

## 16. Recommended implementation batches

Even if the final goal is a full migration, do it in controlled batches.

### Batch 1: Supabase infrastructure

- Add Supabase packages
- Add client, server, admin clients
- Add generated database types
- Add auth context helper
- Remove global NextAuth dependency
- Do not migrate dashboard pages yet

### Batch 2: Auth pages

- Login
- Register
- Google OAuth
- Auth callback
- Complete profile
- Logout
- Protected route behavior

### Batch 3: Setup office and membership

- Create organization
- Create location
- Create owner membership
- Join by invite code
- Pending join request
- Approve and reject join request

### Batch 4: AppShell and navigation

- Supabase-based AppShell
- Role-based sidebar
- Topbar inbox notification
- Employee and manager route guards

### Batch 5: Employees and member profile

- Employee list
- Search and filters
- Pending, active, rejected, deactivated tabs
- Member profile
- Company info edit
- Promotion, demotion, owner access, deactivation

### Batch 6: Attendance

- Office and remote check-in
- Checkout
- Late reason policy
- Remote approval policy
- Remote weekly limit
- Missing checkout flag
- Employee attendance history
- Manager attendance tracker

### Batch 7: Leave, half-day, holidays

- Full-day leave
- Half-day request
- Leave approval hierarchy
- Retroactive leave
- Holiday calendar
- Holiday change requests
- Notifications

### Batch 8: Performance Index

- Call SQL `get_performance_index`
- Daily breakdown
- Owner correction modal
- Correction history
- Adjust SQL formula if old TypeScript formula differs

### Batch 9: EOD Summary

- Call SQL `get_eod_summary`
- Live and locked behavior
- Manager note before lock
- Copy summary
- Post-lock corrections

### Batch 10: Operations modules

- Tasks
- Meetings
- Announcements
- Complaints
- Archives and cancels instead of deletes

### Batch 11: Notifications, Inbox, Audit trail

- Source-based Manager Inbox
- Notifications table
- Read and unread state
- Owner-only audit trail

### Batch 12: Cleanup

- Remove MongoDB dependency
- Remove Mongoose models
- Remove NextAuth packages
- Remove old auth types
- Remove unused workspace mock or store logic if replaced
- Update README
- Add final setup instructions

---

## 17. Verification checklist

Before claiming migration is complete, verify these cases:

### Auth

- Email register works.
- Google login works.
- Google user is forced to complete profile.
- User without active membership goes to setup-office.
- User with active membership goes to dashboard.
- Logout works.
- Old NextAuth routes are gone.

### Organization setup

- Creates organization.
- Creates location.
- Creates owner membership.
- Updates active membership.
- Owner does not require employee ID.

### Join flow

- Employee can join with invite code.
- Employee must provide employee ID, department, designation.
- Manager can approve employee join request.
- Approval modal allows manager to review details.
- Reject keeps history.
- Active employee ID is unique per organization.

### Attendance

- Employee can office check-in.
- Employee can remote check-in only if enabled.
- Remote weekly limit is enforced.
- Late detection works.
- Late reason appears if required.
- Checkout works.
- Missing checkout is flagged.
- Owner cannot check in.

### Leave and half-day

- Employee leave request works.
- Regular manager leave request goes to owner.
- Owner cannot request leave.
- Approved leave removes expected work.
- Retroactive approved leave updates Performance Index.
- Leave cannot be approved over valid attendance.
- Half-day expects 0.5 work.
- Half-day does not deduct leave balance.

### Holidays

- Owner can create holiday directly.
- Manager can request holiday change.
- Employee can view approved holidays.
- Approved holiday removes expected work.
- Pending holiday does not affect reports.

### Performance Index

- Employee cannot access Performance Index.
- Manager can see employee performance.
- Owner can see employees and regular managers.
- SQL function returns score.
- Approved leave does not penalize.
- Half-day is counted fairly.
- Remote rejected is not present.
- Late excused removes penalty.
- Missing checkout is flagged.
- Correction applies once and affects score.

### EOD

- EOD is live before office end.
- EOD locks after office end.
- Manager note can be edited before lock.
- Manager note cannot be edited after lock.
- Locked snapshot does not silently change.
- Corrections after lock appear separately.
- Copy summary works.

### Audit and notifications

- Sensitive actions create audit logs.
- Audit logs are append-only.
- Owner can view audit trail.
- Notifications appear for relevant actions.
- Inbox is generated from source records.

---

## 18. Final instruction to the next agent

Read the current codebase first. Do not assume file paths from this plan are exact.

This plan defines the target architecture and business logic. The implementation must adapt to the actual codebase.

If confused, ask the user before implementing.

Do not start migration code until the plan is fully understood.
