# Office Ledger

Office Ledger is a Next.js and MongoDB office-management application for attendance, leave, task tracking, meetings, announcements, complaints, holiday planning, and manager review workflows.

The system is designed around a **membership-first model**: a user account is only the login identity, while a membership represents that person inside a company or workspace. This keeps personal profile data separate from company employment records.

---

## Jump To

- [System Overview](#system-overview)
- [Stack Snapshot](#stack-snapshot)
- [Core Concepts](#core-concepts)
- [Role Model](#role-model)
- [Feature Modules](#feature-modules)
- [Main Workflows](#main-workflows)
- [Database Models](#database-models)
- [Project Structure](#project-structure)
- [Environment Setup](#environment-setup)
- [Scripts](#scripts)
- [Quick Start](#quick-start)
- [Development Workflow](#development-workflow)
- [Testing and Validation](#testing-and-validation)
- [Design and Implementation Rules](#design-and-implementation-rules)
- [Troubleshooting](#troubleshooting)

---

## System Overview

```mermaid
flowchart LR
    U[User Account] --> M[Membership]
    M --> O[Organization]
    M --> L[Workspace / Location]

    M --> A[Attendance]
    M --> LR[Leave Requests]
    M --> T[Taskboard]
    M --> C[Complaints]
    M --> MT[Meetings]
    M --> H[Holiday Calendar]
    M --> N[Notifications]

    A --> I[Manager Inbox]
    LR --> I
    C --> I
    H --> I
    M --> I
```

Office Ledger separates the system into source modules and review surfaces:

- **Source modules** own the records: Attendance, Leave Requests, Calendar, Taskboard, Announcements, Complaints, Employees, Settings.
- **Manager Inbox** aggregates items that need action, but it does not own business records.
- **Dashboard pages** summarize important activity and link back to source modules.

---

## Stack Snapshot

| Layer | Technology |
|---|---|
| Framework | Next.js 16 App Router |
| UI | React 19, Tailwind CSS v4 |
| Auth | NextAuth v4 Credentials Provider |
| Database | MongoDB with Mongoose |
| Icons | lucide-react |
| Charts | Recharts |
| Toasts | react-hot-toast |
| Language | TypeScript |
| Tests | Node test runner |

---

## Core Concepts

### User vs Membership

Office Ledger intentionally separates personal identity from company identity.

```text
User
|-- name
|-- email
|-- password
|-- phone
|-- system role, if superadmin
`-- activeMembershipId

Membership
|-- userId
|-- organizationId
|-- locationId
|-- employeeId
|-- department
|-- designation
|-- joiningDate
|-- employmentType
|-- role: employee | manager
|-- status: pending | active | rejected | deactivated
`-- isSupermanager: true | false
```

### Why this matters

A user can edit their **personal profile**:

- name
- phone
- password later, if implemented

A manager controls the user's **company/member profile**:

- employee ID
- department
- designation
- joining date
- role
- membership status

Changing personal profile information must not automatically change company employment information unless the project explicitly adds a controlled sync flow later.

---

## Role Model

### Employee

Employees can:

- check in and check out
- view their own attendance history
- request full-day leave or half-day adjustment
- view assigned tasks
- view meetings, approved leave, holidays, and announcements
- submit complaints
- edit their personal profile

Employees cannot:

- access Performance Index
- access Attendance Tracker
- create tasks
- approve requests
- view company settings
- edit company/member profile fields

### Manager

Managers can:

- view and manage employees
- approve or reject join requests
- review leave and half-day requests
- review late and remote attendance items
- create and manage tasks
- create meetings
- create announcements
- review complaints
- view employee attendance and reports

Regular managers may still be attendance-tracked depending on company policy.

### Organization Owner

An organization owner is internally represented as:

```ts
role: "manager"
isSupermanager: true
```

The UI should normally use the phrase **organization owner**, not "supermanager".

Organization owners can additionally:

- edit critical company/workspace policies
- promote employees to managers
- grant or revoke organization-owner access
- demote managers
- deactivate members
- approve holiday changes
- view audit trail
- monitor regular-manager attendance

Safety rule:

```text
Every organization must always have at least one active organization owner.
```

---

## Feature Modules

### Dashboard

Role-aware landing page.

Employee dashboard focuses on:

- today's attendance status
- assigned tasks
- announcements
- meetings
- holidays
- leave request status

Manager dashboard focuses on:

- Manager Inbox summary
- pending decisions
- attendance exceptions
- open complaints
- meetings and announcements

### Employees

Membership-based employee management.

Main views:

- Active
- Pending
- Rejected
- Deactivated

The member profile should support:

- editing company-side employee details
- viewing attendance, leave, tasks, complaints, meetings, and performance
- approving/rejecting pending members
- promoting/demoting managers
- granting/revoking organization-owner access
- deactivation with last-owner protection

### Attendance

Self-service attendance for employees and regular managers.

Expected behavior:

- Office check-in
- Remote check-in
- checkout
- personal attendance history

Employees should only see their own attendance history.

Organization owners are exempt from self check-in and should be directed to Attendance Tracker.

### Attendance Tracker

Manager-only attendance monitoring.

Used for:

- daily attendance status
- late records
- remote approvals
- no-check-in/absence visibility
- manager review actions

Normal managers see employee attendance. Organization owners may see employees and regular managers.

### Leave Requests

Handles both full-day leave and half-day attendance adjustment.

Full-day leave:

- affects sick/casual leave balance
- uses start and end dates
- requires approval

Half-day request:

- does not deduct leave balance
- adjusts attendance/performance impact
- requires approval

Managers and organization owners review leave requests. They do not submit leave for themselves in the current version.

### Calendar

Calendar is the confirmed planning surface.

Tabs:

```text
Meetings
Approved Leave
Holiday Calendar
```

Calendar should show confirmed items only. Pending approvals stay in Manager Inbox and source modules.

### Holiday Calendar

Office holidays are workspace/location-specific.

Expected behavior:

- monthly calendar grid
- click a date to mark as holiday
- edit/remove holidays through approval flow
- holidays affect attendance expectations and leave calculations

### Taskboard

Kanban-style task and issue board.

Managers can:

- create tasks/issues
- assign tasks
- set priority
- set deadlines
- archive tasks

Employees can:

- view assigned tasks
- open details
- update allowed status if supported

Employees should not create workspace-wide tasks/issues.

### Announcements

Announcements replace old Notices wording.

Supported behavior:

- audience targeting
- pinned announcements
- optional expiry
- archive instead of delete

Audience examples:

- all members
- employees only
- managers only
- department-specific

Holidays should not be managed as announcements. They belong to Calendar.

### Complaints

Employees can submit complaints. Managers review them.

Complaint states:

- New
- Reviewing
- Resolved

Anonymous complaints should hide the reporter identity in the manager UI while preserving the reporter membership internally.

### Performance Index

Manager-only reporting page.

It should be treated as an attendance/work-regularity indicator, not a full HR quality score.

Employees should not see Performance Index.

### EOD Summary

End-of-day operational summary.

Behavior:

- live preview before finalization
- locked snapshot after finalization
- manager note support
- finalized summaries do not silently change when source data changes later

### Notifications

Source-based notification system.

Employees may be notified about:

- new meetings
- meeting updates/cancellations
- approved holidays
- holiday edits/removals
- leave decisions
- announcements
- task updates

Managers may be notified about:

- join requests
- leave requests
- late reviews
- remote approvals
- complaints
- holiday approval requests

Notifications should point back to their source record.

### Settings

Settings should be separated by section:

- Company
- Workspace
- Attendance
- Remote Work
- Leave Policy
- Invite Code
- Permissions
- Audit Trail

Critical policy editing is organization-owner controlled.

---

## Main Workflows

### Organization Setup

```mermaid
flowchart TD
    A[Create account] --> B[Setup Office]
    B --> C{Choose path}
    C -->|Create company| D[Company setup wizard]
    C -->|Join company| E[Invite code preview]
    D --> F[Create Organization + Location + Owner Membership]
    E --> G[Submit join request]
    G --> H[Manager Inbox]
    H -->|Approve| I[Active membership]
    H -->|Reject| J[Rejected membership]
```

### Join Request

```mermaid
flowchart TD
    U[User submits invite code] --> P[Preview company]
    P --> R[Submit membership request]
    R --> I[Manager Inbox]
    I -->|Approve| A[Membership active]
    I -->|Reject| X[Membership rejected]
```

### Attendance Review

```mermaid
flowchart TD
    E[Employee checks in] --> S{System computes status}
    S -->|On time| P[Present]
    S -->|Late| L[Late item]
    S -->|Remote approval needed| R[Remote pending]
    L --> I[Manager Inbox]
    R --> I
    I -->|Excuse late| LE[Late excused]
    I -->|Keep late| KL[Late reviewed]
    I -->|Approve remote| RA[Remote approved]
    I -->|Reject remote| RR[Remote rejected]
```

### Leave Review

```mermaid
flowchart TD
    E[Employee submits leave or half-day] --> V[Server validation]
    V --> I[Manager Inbox]
    I -->|Approve| A[Approved]
    I -->|Reject| R[Rejected with note]
    A --> C[Calendar approved leave]
```

### Holiday Approval

```mermaid
flowchart TD
    M[Manager requests holiday change] --> P[Pending holiday request]
    P --> I[Manager Inbox / Owner review]
    I -->|Approve| H[Approved holiday]
    I -->|Reject| R[Rejected request]
    H --> N[Notify employees]
```

---

## Database Models

Important models in `src/models`:

| Model | Purpose |
|---|---|
| User | Login identity and personal profile |
| Membership | Company/workspace membership and employment profile |
| Organization | Company-level record |
| Location | Workspace/location settings and policies |
| Attendance | Actual attendance events |
| LeaveRequest | Full-day and half-day request records |
| OfficeHoliday | Approved/manual office holidays |
| HolidayChangeRequest | Pending holiday create/edit/remove requests |
| Task | Taskboard records |
| Notice | Announcement records, legacy name retained in code |
| Complaint | Employee complaints/issues |
| Meeting | Calendar meeting records |
| EODSummary | Finalized daily operational summaries |
| Notification | Source-based user notifications |
| AuditLog | Sensitive action history |

---

## Project Structure

The repository currently keeps the application in `office-ledger-app`.

```text
.
|-- README.md
|-- .gitignore
|-- .github/
|   `-- CODEOWNERS
`-- office-ledger-app/
    |-- README.md
    |-- .env.example
    |-- .gitignore
    |-- eslint.config.mjs
    |-- next.config.ts
    |-- package.json
    |-- package-lock.json
    |-- postcss.config.mjs
    |-- tsconfig.json
    |
    |-- scripts/
    |   |-- backfill-memberships.js
    |   |-- create-superadmin.js
    |   |-- load-env.cjs
    |   |-- process-performance-index.ts
    |   |-- seed-db.js
    |   `-- test-auth.js
    |
    |-- tests/
    |   `-- workspace-policy.test.mts
    |
    `-- src/
        |-- proxy.ts
        |
        |-- app/
        |   |-- layout.tsx
        |   |-- page.tsx
        |   |-- globals.css
        |   |
        |   |-- (auth)/
        |   |   |-- login/page.tsx
        |   |   `-- register/page.tsx
        |   |
        |   |-- (dashboard)/
        |   |   |-- setup-office/page.tsx
        |   |   |-- employee-dashboard/page.tsx
        |   |   |-- manager-dashboard/page.tsx
        |   |   |-- superadmin-dashboard/page.tsx
        |   |   |-- inbox/page.tsx
        |   |   |-- employees/page.tsx
        |   |   |-- employees/[userId]/page.tsx
        |   |   |-- people/[membershipId]/page.tsx
        |   |   |-- attendance/page.tsx
        |   |   |-- attendance-tracker/page.tsx
        |   |   |-- leave-requests/page.tsx
        |   |   |-- calendar/page.tsx
        |   |   |-- taskboard/page.tsx
        |   |   |-- announcements/page.tsx
        |   |   |-- complaints/page.tsx
        |   |   |-- performance-index/page.tsx
        |   |   |-- eod-summary/page.tsx
        |   |   |-- notifications/page.tsx
        |   |   |-- settings/page.tsx
        |   |   |-- my-profile/page.tsx
        |   |   |-- daily-tracker/page.tsx
        |   |   |-- employee-masterchart/page.tsx
        |   |   |-- notices/page.tsx
        |   |   |-- schedule/page.tsx
        |   |   `-- summary/page.tsx
        |   |
        |   `-- api/
        |       |-- auth/[...nextauth]/route.ts
        |       |-- register/route.ts
        |       |-- attendance/route.ts
        |       |-- audit-log/route.ts
        |       |-- complaints/route.ts
        |       |-- eod-summary/route.ts
        |       |-- leave-requests/route.ts
        |       |-- leave-requests/[requestId]/route.ts
        |       |-- locations/route.ts
        |       |-- locations/[locationId]/route.ts
        |       |-- manager/
        |       |   |-- inbox/route.ts
        |       |   |-- inbox/summary/route.ts
        |       |   |-- daily-tracker/route.ts
        |       |   |-- masterchart/route.ts
        |       |   |-- performance-index/route.ts
        |       |   `-- employees/[userId]/route.ts
        |       |-- managers/route.ts
        |       |-- managers/[managerId]/route.ts
        |       |-- me/profile/route.ts
        |       |-- meetings/route.ts
        |       |-- meetings/[meetingId]/route.ts
        |       |-- memberships/route.ts
        |       |-- memberships/current/route.ts
        |       |-- memberships/[membershipId]/route.ts
        |       |-- notices/route.ts
        |       |-- notices/[noticeId]/route.ts
        |       |-- notifications/route.ts
        |       |-- notifications/[notificationId]/route.ts
        |       |-- office-holidays/route.ts
        |       |-- office-holidays/[holidayId]/route.ts
        |       |-- office-holidays/requests/route.ts
        |       |-- office-holidays/requests/[requestId]/route.ts
        |       |-- organizations/route.ts
        |       |-- organizations/setup/route.ts
        |       |-- superadmin/provision/route.ts
        |       |-- tasks/route.ts
        |       |-- tasks/[taskId]/route.ts
        |       |-- workspaces/route.ts
        |       |-- workspaces/current/route.ts
        |       |-- workspaces/current/refresh-invite-code/route.ts
        |       |-- workspaces/join/route.ts
        |       `-- workspaces/join/preview/route.ts
        |
        |-- components/
        |   |-- AppShell.tsx
        |   |-- Providers.tsx
        |   |-- app/
        |   |   |-- brand-mark.tsx
        |   |   `-- ui.tsx
        |   `-- dashboard/
        |       |-- DashboardHome.tsx
        |       |-- EmployeePersonalAnalytics.tsx
        |       |-- CommandCenterAnalytics.tsx
        |       |-- SuperadminManagerConsole.tsx
        |       `-- manager/
        |           |-- DailyTrackerClient.tsx
        |           |-- EmployeeMasterchartClient.tsx
        |           |-- EmployeeProfileClient.tsx
        |           |-- PerformanceIndexClient.tsx
        |           `-- manager-report-ui.tsx
        |
        |-- lib/
        |   |-- audit-log.ts
        |   |-- auth.ts
        |   |-- copy.ts
        |   |-- db.ts
        |   |-- format.ts
        |   |-- manager-reporting.ts
        |   |-- membership-context.ts
        |   |-- membership-sync.ts
        |   |-- navigation.ts
        |   |-- notice-read-state.ts
        |   |-- notifications.ts
        |   |-- performance-index.ts
        |   |-- session-lifecycle.ts
        |   |-- workspace-policy.ts
        |   `-- workspace-store.ts
        |
        |-- models/
        |   |-- Attendance.ts
        |   |-- AuditLog.ts
        |   |-- Complaint.ts
        |   |-- EODSummary.ts
        |   |-- HolidayChangeRequest.ts
        |   |-- LeaveRequest.ts
        |   |-- Location.ts
        |   |-- Meeting.ts
        |   |-- Membership.ts
        |   |-- Notice.ts
        |   |-- Notification.ts
        |   |-- OfficeHoliday.ts
        |   |-- Organization.ts
        |   |-- Task.ts
        |   `-- User.ts
        |
        `-- types/
            |-- index.d.ts
            `-- next-auth.d.ts
```

---

## Environment Setup

Inside `office-ledger-app`, copy the environment example:

```bash
cp .env.example .env.local
```

Then fill in the required values:

```env
MONGODB_URI="mongodb+srv://..."
NEXTAUTH_URL="http://localhost:3000"
NEXTAUTH_SECRET="replace-with-a-long-random-secret"
```

Important:

- Never commit `.env.local`.
- Commit `.env.example` only.
- Share real environment values privately.

---

## Scripts

Run commands from inside `office-ledger-app`.

| Command | Purpose |
|---|---|
| `npm run dev` | Start local Next.js dev server |
| `npm run build` | Build the production app |
| `npm run start` | Start the production build |
| `npm run lint` | Run ESLint |
| `npm run test` | Run workspace policy tests |
| `npm run performance:index` | Run performance index processing script |
| `npm run db:create-superadmin` | Create a system superadmin account |
| `npm run db:seed` | Seed sample database data |
| `npm run db:test-auth` | Test authentication-related database behavior |
| `npm run db:backfill-memberships` | Run membership migration/backfill logic |

---

## Quick Start

```bash
git clone <repository-url>
cd office-ledger/office-ledger-app
npm install
cp .env.example .env.local
npm run dev
```

Open:

```text
http://localhost:3000
```

Before pushing changes, run:

```bash
npm run lint
npm run test
npm run build
```

---

## Development Workflow

### Branching

Create a branch for each focused change:

```bash
git checkout -b feature/member-profile-management
```

### Commit style

Use clear commit messages:

```bash
git commit -m "feat(employees): add member profile actions"
git commit -m "fix(attendance): hide check-in for organization owner"
git commit -m "feat(calendar): add holiday calendar approval flow"
```

### Pull request checklist

Before opening a PR:

- run lint
- run tests
- run build
- check role visibility manually
- confirm no `.env.local` or secrets are committed
- explain what changed and what was not changed

---

## Testing and Validation

Recommended test accounts during manual QA:

```text
Employee account
Normal manager account
Organization owner account
System superadmin account
```

Use separate browser profiles or incognito windows when testing different accounts at the same time, because browser cookies are shared across tabs in the same profile.

Manual QA checklist:

- employee cannot access Performance Index
- employee cannot create Taskboard issues
- employee sees only own attendance history
- manager can review employee requests
- owner cannot check in
- owner cannot request leave
- owner can edit critical settings
- owner cannot remove the last active organization owner
- approved holidays appear in Calendar
- Inbox counts reduce after items are handled
- finalized EOD summaries do not change after later source edits

---

## Design and Implementation Rules

### 1. Membership first

Never use User as the company identity. Use Membership for organization-scoped data.

### 2. Do not trust client scope

API routes should derive `organizationId` and `locationId` from the authenticated membership context, not from request bodies.

### 3. Inbox aggregates only

Manager Inbox should call source module APIs. It should not store business state separately.

### 4. No hard deletes

Use lifecycle actions:

```text
Deactivate member
Archive announcement
Archive task
Cancel meeting
Soft-remove holiday
```

### 5. Keep Calendar clean

Calendar should show confirmed planning items only:

- meetings
- approved leave
- approved holidays

No pending leave reasons or manager review notes should appear on Calendar.

### 6. Keep employee UI simple

Employees should not see management reports or manager-only operations.

### 7. Keep owner controls explicit

Owner-level actions should use clear confirmation dialogs and must be audit logged.

---

## Troubleshooting

### App cannot connect to MongoDB

Check:

```text
MONGODB_URI
network access / IP allowlist
database user password
```

### Login fails after changing auth or membership logic

Try:

```bash
npm run db:test-auth
```

Also clear browser cookies or use a new incognito window.

### Session shows the wrong account across tabs

This is normal when using the same browser profile because sessions are cookie-based.

Use:

- separate Chrome profiles
- incognito windows
- another browser

### Build fails after model/schema changes

Restart the dev server. Mongoose models can stay cached during hot reload.

### Tests fail on `.mts` files

The project currently uses the Node test runner for `tests/workspace-policy.test.mts`. If the local Node setup does not support it, update the runtime or test command before treating it as an application logic failure.

---

## Security Notes

- Do not commit `.env.local`.
- Do not expose `NEXTAUTH_SECRET`.
- Do not expose production MongoDB credentials.
- Validate all backend inputs.
- Enforce permissions in API routes, not only in the frontend.
- Never trust client-submitted organization or location IDs without verifying membership access.

---

## Current Product Direction

Office Ledger is intended to become a clean internal operations platform:

- employees handle self-service actions
- managers handle review and daily operations
- organization owners control policy, permissions, and audit-sensitive actions
- source modules own records
- Inbox and dashboards summarize what needs attention

The product should stay simple for employees, decision-focused for managers, and auditable for owners.
