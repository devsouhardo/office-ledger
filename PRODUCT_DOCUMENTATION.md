# Office Ledger - Product Documentation

**Version:** 0.1.0  
**Last Updated:** May 2026  
**Technology Stack:** Next.js 16, React 19, MongoDB, TypeScript

---

## Table of Contents

1. [Product Overview](#product-overview)
2. [Core Architecture](#core-architecture)
3. [User Roles & Permissions](#user-roles--permissions)
4. [Feature Modules](#feature-modules)
5. [Data Models](#data-models)
6. [User Workflows](#user-workflows)
7. [API Endpoints](#api-endpoints)
8. [Dashboard & Navigation](#dashboard--navigation)
9. [UI Components & Pages](#ui-components--pages)
10. [Technical Stack](#technical-stack)

---

## Product Overview

**Office Ledger** is a comprehensive office management and employee tracking system designed to streamline attendance, leave management, task assignment, performance monitoring, and organizational workflows.

### Key Characteristics

- **Membership-First Model**: Separates personal user accounts from company employment records
- **Role-Based Access Control**: Different interfaces for employees, managers, and organization owners
- **Real-Time Notifications**: Source-based notification system for all workflow actions
- **Multi-Location Support**: Manages multiple workspaces/locations within one organization
- **Audit Trail**: Complete history of sensitive actions for compliance and transparency
- **Manager Inbox**: Centralized review surface for all pending approvals and actions

### Primary Use Cases

1. **Attendance Management**: Employee check-ins, late tracking, remote work approval
2. **Leave & Time Off**: Full-day leaves, half-day adjustments, balance management
3. **Task Management**: Kanban-style task assignment and tracking
4. **Performance Monitoring**: Performance index tracking and reporting
5. **Employee Management**: Membership administration, role assignment
6. **Communication**: Announcements, meetings, notifications, complaints
7. **Holiday Planning**: Office holiday calendar with approval workflow
8. **Manager Review**: Centralized inbox for manager decisions

---

## Core Architecture

### User vs Membership Model

```
┌─────────────────────────────────────────────────────────────┐
│ USER (Personal Identity)                                    │
├─────────────────────────────────────────────────────────────┤
│ • Name                          (editable by user)           │
│ • Email                         (editable by user)           │
│ • Phone                         (editable by user)           │
│ • Password                      (editable by user)           │
│ • System Role (if superadmin)   (system-assigned)            │
│ • Active Membership ID          (points to employment)       │
└─────────────────────────────────────────────────────────────┘

                          ↓↓↓

┌─────────────────────────────────────────────────────────────┐
│ MEMBERSHIP (Employment Identity)                             │
├─────────────────────────────────────────────────────────────┤
│ • User ID                       (links to user)              │
│ • Organization ID               (which company)              │
│ • Location ID                   (which workspace)            │
│ • Employee ID                   (company-assigned ID)        │
│ • Department                    (company-assigned)           │
│ • Designation                   (company-assigned)           │
│ • Joining Date                  (employment date)            │
│ • Employment Type               (full-time/contract/etc)     │
│ • Role (employee | manager)     (company-assigned)           │
│ • Supermanager Flag             (organization owner)         │
│ • Status (active|pending|...)   (approval state)             │
└─────────────────────────────────────────────────────────────┘
```

**Why This Matters:**

- A user can change personal info without affecting employment records
- A user can belong to multiple organizations via different memberships
- Managers control employment-related changes
- Employees only see/edit their personal information

### System Hierarchy

```
Organization
├── Location/Workspace (multiple)
│   ├── Members (multiple)
│   │   ├── Attendance Records
│   │   ├── Leave Requests
│   │   ├── Task Assignments
│   │   ├── Complaints
│   │   └── Performance Data
│   ├── Tasks/Taskboard
│   ├── Meetings
│   ├── Announcements
│   ├── Office Holidays
│   ├── Policies/Settings
│   └── Notifications
```

---

## User Roles & Permissions

### Role Hierarchy

```
┌─────────────────────────────────────────────────┐
│ ORGANIZATION OWNER (Supermanager)               │
├─────────────────────────────────────────────────┤
│ • Full system access                            │
│ • Edit critical policies                        │
│ • Manage all members and managers               │
│ • Review all sensitive actions                  │
│ • Approval of holiday changes                   │
│ • Audit trail access                            │
│ • Cannot be demoted while active owner exists   │
└─────────────────────────────────────────────────┘
            ↓
┌─────────────────────────────────────────────────┐
│ MANAGER (Department/Team Lead)                  │
├─────────────────────────────────────────────────┤
│ • View and manage assigned employees            │
│ • Approve/reject join requests                  │
│ • Review and decide on leave requests           │
│ • Review late & remote attendance items         │
│ • Create & manage tasks                         │
│ • Create meetings                               │
│ • Create announcements                          │
│ • Review complaints                             │
│ • View employee reports                         │
│ • Self-attendance tracking (optional)            │
└─────────────────────────────────────────────────┘
            ↓
┌─────────────────────────────────────────────────┐
│ EMPLOYEE (Team Member)                          │
├─────────────────────────────────────────────────┤
│ • Check in/check out                            │
│ • View own attendance history                   │
│ • Request leave (full-day or half-day)          │
│ • View assigned tasks                           │
│ • View meetings & announcements                 │
│ • View approved holidays                        │
│ • Submit complaints                             │
│ • Edit personal profile                         │
│ • Cannot access: performance index,             │
│   employee management, settings                 │
└─────────────────────────────────────────────────┘
```

### Membership Status States

| Status          | Description               | Can Access System | Can Check In |
| --------------- | ------------------------- | ----------------- | ------------ |
| **pending**     | Awaiting manager approval | No                | No           |
| **active**      | Approved and current      | Yes               | Yes          |
| **rejected**    | Application rejected      | No                | No           |
| **deactivated** | Inactive/Left company     | No                | No           |

---

## Feature Modules

### 1. Authentication & Onboarding

#### Registration

- Email-based account creation
- Password-protected login (credentials provider)
- NextAuth v4 session management

#### Setup Office Workflow

```
User Registration
    ↓
Choose Path:
    ├─→ Create New Company
    │   ├─→ Wizard: Company details
    │   ├─→ Wizard: Location/workspace setup
    │   └─→ Auto-create owner membership
    │
    └─→ Join Existing Company
        ├─→ Enter invite code
        ├─→ Preview company details
        ├─→ Submit join request
        └─→ Await manager approval
```

### 2. Attendance Management

#### Employee Attendance

- **Check-In**: Record office or remote entry time
- **Check-Out**: Record departure time
- **Status Tracking**: Present, Late, Remote (pending approval), On Leave, Absent
- **History**: Personal attendance records with filters

#### Attendance Review

- **Late Tracking**: Automatic late detection with reason collection
- **Remote Approval**: Manager review of remote work requests
- **Excuse Late**: Manager can excuse late arrivals
- **No Check-in**: Visibility of absences/no-shows

#### Attendance Tracker (Manager Only)

- Daily attendance dashboard
- Late records with reasoning
- Remote approval queue
- Absence/no-check-in visibility
- Filter by department, date range, status

### 3. Leave Management

#### Leave Request Types

**Full-Day Leave**

- Multi-day date range
- Deducts from leave balance (sick/casual)
- Requires manager approval
- Affects availability in calendar
- Calendar integration

**Half-Day Request**

- Single date with period selection (morning/afternoon)
- Does NOT deduct leave balance
- Adjustment to attendance status
- Requires approval
- No calendar impact

#### Leave Request States

- **pending**: Awaiting manager decision
- **approved**: Confirmed, calendar shows as leave
- **rejected**: Denied with optional manager note

#### Leave Tracking

- Leave balance per type (sick, casual)
- Request history with approval status
- Calendar view of approved leaves

### 4. Task Management (Taskboard)

#### Kanban Board

- **Columns**: Backlog → Todo → In Progress → Done → Blocked
- **Status Workflow**: Managers control status; employees may have limited status updates
- **Archive**: Tasks can be archived (soft delete)

#### Task Properties

- **Title** & **Description**
- **Priority Levels**: Low, Medium, High, Urgent
- **Assignment**: Assigned to individual or team
- **Deadline**: Specific date or no deadline
- **Metadata**: Creator, assignee, creation date, archive status

#### Task Permissions

- **Managers**: Create, edit, assign, set priority, change status, archive
- **Employees**: View assigned tasks, update status (if allowed)

### 5. Calendar & Holiday Management

#### Calendar View

Three tabs showing confirmed/approved items:

1. **Meetings**: Company meetings
2. **Approved Leave**: Individual leave approvals
3. **Holiday Calendar**: Office holidays

#### Office Holidays

- Workspace/location-specific
- Monthly calendar grid view
- Add/edit/remove holidays
- Holiday change requests (pending approval)
- Affects attendance calculations
- Notify employees on changes

#### Holiday Change Workflow

```
Manager requests holiday change (add/edit/remove)
    ↓
Holiday Change Request created (pending)
    ↓
Organization Owner reviews
    ├─→ Approve → Update calendar, notify employees
    └─→ Reject → Request denied
```

### 6. Meetings

#### Meeting Management

- Create meetings with details (title, date, time, location)
- Invite members
- Calendar integration
- Meeting reminders/notifications
- Update/cancel meetings

#### Meeting States

- Draft (not confirmed)
- Confirmed (visible in calendar)
- Cancelled

### 7. Announcements (Notices)

#### Announcement Features

- **Title** & **Content**
- **Audience Targeting**: All members, employees only, managers only, department-specific
- **Types**: General, Event, Holiday, Urgent
- **Pinned**: Keep important announcements at top
- **Expiry**: Optional expiration date
- **Archive**: Soft delete (not permanent removal)

#### Visibility

- Employees see announcements in dashboard
- Managers see announcements in dashboard
- Pinned announcements shown first

### 8. Complaints Management

#### Complaint Submission

- **Title** & **Description**
- **Category**: Office issue, HR issue, Technical issue, Management issue
- **Anonymous Option**: Hide reporter identity in manager view
- **Internal Tracking**: Reporter membership preserved in database

#### Complaint Lifecycle

- **New**: Initial submission
- **Reviewing**: Manager has seen and is investigating
- **Resolved**: Action taken, resolved

#### Manager View

- Non-anonymous complaints show reporter name
- Anonymous complaints show "Anonymous Employee"
- Can transition to reviewing and resolved states
- Add review notes

### 9. Notifications System

#### Notification Types

**Employee Receives:**

- New meetings
- Meeting updates/cancellations
- Approved holidays
- Holiday changes/removals
- Leave request decisions (approved/rejected)
- Announcements
- Task assignments/updates
- Complaint status changes

**Manager Receives:**

- Join requests (pending memberships)
- Leave requests (pending approval)
- Late review items
- Remote approval requests
- Complaints submitted
- Holiday approval requests

#### Notification Features

- Source-based (links back to originating record)
- Dismissable
- Persistent in notification center
- Real-time delivery

### 10. Performance Index

#### Purpose

- Attendance/work regularity indicator (not full HR quality score)
- Manager-only view
- Shows reliability and consistency

#### Components

- Attendance percentage
- On-time percentage
- Leave request patterns
- Remote work frequency
- Task completion rate

#### Visibility

- Employees: Cannot see
- Managers: Can view employee performance
- Organization Owners: Can view all employees and managers

### 11. End-of-Day (EOD) Summary

#### EOD Summary Purpose

- Operational daily snapshot
- Manager completes at end of day
- Locked after finalization
- Historical record

#### Summary Fields

- Date
- Attendance summary
- Tasks completed
- Issues/incidents
- Manager notes

#### States

- **Draft**: In progress, can edit
- **Finalized**: Locked, becomes historical record
- **Archived**: Old records

#### Key Behavior

- Live preview before finalization
- Cannot edit after finalization
- Doesn't auto-update when source data changes later

### 12. Employee Management

#### Employee Directory

- **Tabs**: Active, Pending, Rejected, Deactivated
- **Filters**: Department, role, joining date
- **Search**: By name, employee ID

#### Member Profile

- **View Mode**: Details, attendance, leave, tasks, complaints, meetings, performance
- **Edit Mode** (for managers):
  - Employee ID, department, designation, joining date, employment type
  - Status transitions (approve/reject/deactivate)
  - Role changes (employee ↔ manager)
  - Organization owner grant/revoke

#### Member Actions

- **Approve Pending**: Convert pending to active
- **Reject**: Convert pending to rejected (with reason)
- **Promote to Manager**: Change role from employee to manager
- **Demote**: Change role from manager to employee
- **Grant Organization Owner**: Make supermanager
- **Revoke Organization Owner**: Remove supermanager status (with last-owner protection)
- **Deactivate**: Move to deactivated status (with reason)

### 13. Settings & Policies

#### Settings Sections

1. **Company**: Organization name, logo, industry
2. **Workspace**: Location name, address, timezone
3. **Attendance**: Check-in times, office hours, grace period
4. **Remote Work**: Remote work approval rules, allowed days
5. **Leave Policy**: Sick days, casual days, accrual rules
6. **Invite Code**: Generate/regenerate workspace invite codes
7. **Permissions**: Role-based access control settings
8. **Audit Trail**: Sensitive action history with timestamps

#### Permission Controls

- Join request approval required (yes/no)
- Employee self check-in enabled (yes/no)
- Manager check-in required (yes/no)
- Remote work allowed (yes/no)
- Complaint anonymity allowed (yes/no)

### 14. Audit Trail

#### Logged Actions

- Join request approvals/rejections
- Role changes (employee ↔ manager)
- Organization owner grants/revokes
- Member deactivations
- Policy changes
- Holiday approvals
- Leave approvals
- Complaint status changes

#### Audit Entry Fields

- Action type
- Performed by (manager name)
- Target member
- Timestamp
- Changes made
- Notes/reason (if applicable)

---

## Data Models

### User

```typescript
{
  _id: ObjectId; // Unique identifier
  name: string; // Full name
  email: string; // Unique email
  password: string; // Hashed password
  phone: string; // Contact number
  role: "superadmin" | null; // System role (if superadmin)
  activeMembershipId: ObjectId; // Current workplace membership
  createdAt: Date;
  updatedAt: Date;
}
```

### Membership

```typescript
{
  _id: ObjectId;
  userId: ObjectId; // Links to User
  organizationId: ObjectId; // Company
  locationId: ObjectId; // Workspace/location
  role: "employee" | "manager";
  status: "active" | "pending" | "rejected" | "deactivated";
  isSupermanager: boolean; // Organization owner flag

  // Employment details
  employeeId: string; // Company-assigned ID
  department: string;
  designation: string;
  joiningDate: Date;
  employmentType: string; // Full-time, Contract, etc.

  // Approval workflow
  approvedBy: ObjectId;
  approvedAt: Date;
  rejectedBy: ObjectId;
  rejectedAt: Date;
  rejectedReason: string;

  // Deactivation
  deactivatedAt: Date;
  deactivationReason: string;

  createdAt: Date;
  updatedAt: Date;
}
```

### Organization

```typescript
{
  _id: ObjectId;
  name: string; // Company name
  email: string; // Company email
  phone: string; // Company phone
  industry: string; // Industry type
  website: string; // Company website
  logo: string; // Logo URL
  createdAt: Date;
  updatedAt: Date;
}
```

### Location (Workspace)

```typescript
{
  _id: ObjectId;
  organizationId: ObjectId; // Parent organization
  name: string; // Location name (e.g., "HQ", "Branch A")
  address: string;
  city: string;
  state: string;
  country: string;
  timezone: string;

  // Policies
  attendancePolicy: {
    checkInTime: Time;
    checkOutTime: Time;
    gracePeriod: number; // Minutes
    lateThreshold: number; // Minutes
  }

  leavePolicy: {
    sickDaysPerYear: number;
    casualDaysPerYear: number;
    accrualMethod: string; // Monthly, Yearly, etc.
  }

  remoteWorkPolicy: {
    allowed: boolean;
    daysPerWeek: number;
    requiresApproval: boolean;
  }

  inviteCode: string; // For join requests
  createdAt: Date;
  updatedAt: Date;
}
```

### Attendance

```typescript
{
  _id: ObjectId;
  userId: ObjectId;
  membershipId: ObjectId;
  locationId: ObjectId;
  date: string; // YYYY-MM-DD

  // Status tracking
  status: "present" | "late" | "remote" | "on_leave" | "absent";
  checkIn: DateTime;
  checkOut: DateTime;

  // Late tracking
  lateReason: string;
  lateExcuseStatus: "none" | "pending" | "excused" | "kept_late";
  lateReviewedBy: ObjectId;
  lateReviewedAt: Date;
  lateReviewNote: string;

  // Remote work
  remoteApprovalStatus: "not_required" | "pending" | "approved" | "rejected";
  remoteReviewedBy: ObjectId;
  remoteReviewedAt: Date;
  remoteReviewNote: string;

  // Leave info
  leaveType: "paid" | "sick" | "casual" | "unpaid";

  createdAt: Date;
  updatedAt: Date;
}
```

### LeaveRequest

```typescript
{
  _id: ObjectId;
  membershipId: ObjectId;
  locationId: ObjectId;

  // Request type
  requestKind: "full_day_leave" | "half_day_request";
  leaveType: "sick" | "casual"; // For full-day only

  // Dates
  startDate: Date; // For full-day
  endDate: Date; // For full-day
  date: Date; // For half-day
  halfDayPeriod: "first_half" | "second_half"; // Morning/Afternoon

  requestedDays: number; // Duration
  affectsLeaveBalance: boolean; // True for full-day, false for half-day
  reason: string;
  isRetroactive: boolean; // Past-dated request

  // Status
  status: "pending" | "approved" | "rejected";
  reviewedBy: ObjectId;
  reviewedAt: Date;
  reviewNote: string;

  createdAt: Date;
  updatedAt: Date;
}
```

### Task

```typescript
{
  _id: ObjectId;
  locationId: ObjectId;

  title: string;
  description: string;
  priority: "low" | "medium" | "high" | "urgent";
  status: "backlog" | "todo" | "in_progress" | "done" | "blocked";

  deadline: string; // YYYY-MM-DD

  assignedToMembershipId: ObjectId;
  assignedToName: string; // Denormalized

  assignedByMembershipId: ObjectId;
  assignedByName: string; // Denormalized

  // Archive
  archivedAt: Date;
  archivedBy: ObjectId;

  createdAt: Date;
  updatedAt: Date;
}
```

### OfficeHoliday

```typescript
{
  _id: ObjectId;
  locationId: ObjectId;

  date: string; // YYYY-MM-DD
  name: string; // Holiday name
  description: string;
  isWeekend: boolean;

  createdAt: Date;
  updatedAt: Date;
}
```

### HolidayChangeRequest

```typescript
{
  _id: ObjectId;
  locationId: ObjectId;

  changeType: "create" | "edit" | "delete";
  date: string; // YYYY-MM-DD
  holidayName: string; // For create/edit
  description: string; // For create/edit

  status: "pending" | "approved" | "rejected";
  reviewedBy: ObjectId; // Organization owner
  reviewedAt: Date;
  reviewNote: string;

  requestedBy: ObjectId; // Manager who requested
  createdAt: Date;
}
```

### Notice (Announcement)

```typescript
{
  _id: ObjectId;
  locationId: ObjectId;

  title: string;
  content: string;
  type: "general" | "event" | "holiday" | "urgent";

  // Audience
  audienceType: "all" | "employees" | "managers" | "department";
  department: string; // If department-specific

  // Visibility
  isPinned: boolean;
  expiresAt: Date;

  // Archive
  archivedAt: Date;
  archivedBy: ObjectId;

  authorName: string; // Denormalized
  authorMembershipId: ObjectId;

  createdAt: Date;
  updatedAt: Date;
}
```

### Complaint

```typescript
{
  _id: ObjectId;
  locationId: ObjectId;

  title: string;
  description: string;
  category: "office_issue" |
    "hr_issue" |
    "technical_issue" |
    "management_issue";

  status: "new" | "reviewing" | "resolved";

  isAnonymous: boolean;
  authorLabel: string; // "Anonymous" or name (depends on isAnonymous)
  authorMembershipId: ObjectId; // Always stored, hidden in UI if anonymous

  reviewNotes: string;
  reviewedBy: ObjectId;
  reviewedAt: Date;

  createdAt: Date;
  updatedAt: Date;
}
```

### Meeting

```typescript
{
  _id: ObjectId
  locationId: ObjectId

  title: string
  description: string
  date: string                   // YYYY-MM-DD
  startTime: string              // HH:MM
  endTime: string                // HH:MM
  location: string               // Physical location or meeting room

  organizedBy: ObjectId          // Manager membership
  organizedByName: string

  attendees: [{
    membershipId: ObjectId
    name: string
    status: "invited" | "accepted" | "declined" | "no_response"
  }]

  status: "draft" | "confirmed" | "cancelled"

  notes: string

  createdAt: Date
  updatedAt: Date
}
```

### Notification

```typescript
{
  _id: ObjectId;
  membershipId: ObjectId; // Recipient

  type: string; // "leave_approved", "meeting_created", etc.
  message: string; // Notification text
  sourceType: string; // "leave_request", "meeting", "announcement", etc.
  sourceId: ObjectId; // Links back to source record

  read: boolean;
  readAt: Date;

  action: {
    label: string; // "View", "Approve", etc.
    href: string; // Link to take action
  }

  createdAt: Date;
  expiresAt: Date; // Auto-cleanup after expiry
}
```

### EODSummary

```typescript
{
  _id: ObjectId;
  locationId: ObjectId;
  date: string; // YYYY-MM-DD

  // Snapshot data
  totalPresentMembers: number;
  totalLateArrivals: number;
  totalRemotePending: number;
  totalOnLeave: number;
  totalAbsent: number;

  tasksCreated: number;
  tasksCompleted: number;
  tasksBlocked: number;

  complaintsNew: number;
  complaintsReviewing: number;
  complaintsResolved: number;

  meetingsScheduled: number;

  // Manager note
  managerNote: string;
  notedBy: ObjectId;
  notedAt: Date;

  // Status
  status: "draft" | "finalized" | "archived";
  finalizedAt: Date;

  createdAt: Date;
  updatedAt: Date;
}
```

### AuditLog

```typescript
{
  _id: ObjectId;
  organizationId: ObjectId;
  locationId: ObjectId;

  action: string; // "member_approved", "role_changed", etc.
  actionType: string; // "approval", "role_change", "policy_update", etc.

  performedBy: ObjectId; // Manager/owner who performed action
  performedByName: string;

  targetMember: ObjectId; // Affected member (if applicable)
  targetMemberName: string;

  changes: {
    field: string;
    oldValue: any;
    newValue: any;
  }
  [];

  reason: string; // Why the action was taken
  notes: string;

  ip: string;
  userAgent: string;

  createdAt: Date;
}
```

---

## User Workflows

### Workflow 1: New Organization Setup

```
┌──────────────────────────────────────────────────┐
│ User Registers New Account                       │
└────────────────┬─────────────────────────────────┘
                 ↓
┌──────────────────────────────────────────────────┐
│ Navigate to "Setup Office"                       │
└────────────────┬─────────────────────────────────┘
                 ↓
         ┌───────┴────────┐
         ↓                ↓
  ┌────────────┐   ┌──────────────┐
  │ Create New │   │ Join Existing │
  │ Company    │   │ Company       │
  └─────┬──────┘   └──────┬───────┘
        ↓                 ↓
   ┌─────────────────────────────┐
   │ Enter Company Details       │
   │ - Company Name              │
   │ - Industry                  │
   │ - Website                   │
   └──────────┬──────────────────┘
              ↓
   ┌─────────────────────────────┐
   │ Setup Location/Workspace    │
   │ - Location Name             │
   │ - Address                   │
   │ - Timezone                  │
   │ - Check-in/Out Times        │
   └──────────┬──────────────────┘
              ↓
   ┌─────────────────────────────┐
   │ AUTO-CREATION:              │
   │ - Organization Record       │
   │ - Location Record           │
   │ - Owner Membership          │
   │   (status: active)          │
   └──────────┬──────────────────┘
              ↓
   ┌─────────────────────────────┐
   │ User Redirected to          │
   │ Manager Dashboard           │
   └─────────────────────────────┘
```

### Workflow 2: Join Company with Invite Code

```
┌──────────────────────────────────────────────────┐
│ Existing User Selects "Join Existing Company"    │
└────────────────┬─────────────────────────────────┘
                 ↓
┌──────────────────────────────────────────────────┐
│ Enter Invite Code                                │
└────────────────┬─────────────────────────────────┘
                 ↓
┌──────────────────────────────────────────────────┐
│ System Validates Code & Shows:                   │
│ - Company Name                                   │
│ - Location                                       │
│ - Industry                                       │
│ - Company Logo                                   │
└────────────────┬─────────────────────────────────┘
                 ↓
┌──────────────────────────────────────────────────┐
│ User Completes Profile (if needed):              │
│ - Department (if required)                       │
│ - Designation (if required)                      │
│ - Employment Type (if required)                  │
└────────────────┬─────────────────────────────────┘
                 ↓
┌──────────────────────────────────────────────────┐
│ User Submits Join Request                        │
│ NEW MEMBERSHIP:                                  │
│ - status: "pending"                              │
│ - role: "employee" (default)                     │
└────────────────┬─────────────────────────────────┘
                 ↓
┌──────────────────────────────────────────────────┐
│ Manager Sees in Inbox: "Join Request"            │
└────────────────┬─────────────────────────────────┘
                 ↓
         ┌───────┴────────────┐
         ↓                    ↓
   ┌──────────┐         ┌─────────┐
   │ APPROVE  │         │ REJECT  │
   └─────┬────┘         └────┬────┘
         ↓                   ↓
   ┌──────────────┐   ┌─────────────────┐
   │ Membership   │   │ Membership      │
   │ status:      │   │ status:         │
   │ ACTIVE       │   │ REJECTED        │
   │ ↓            │   │ (with reason)   │
   │ Can check in │   │                 │
   │ Can request  │   │ Cannot access   │
   │ Can view     │   │ system          │
   └──────────────┘   └─────────────────┘
```

### Workflow 3: Employee Daily Attendance

```
┌──────────────────────────────────────────────────┐
│ Employee Arrives at Office / Remote              │
└────────────────┬─────────────────────────────────┘
                 ↓
┌──────────────────────────────────────────────────┐
│ Open Attendance Dashboard                        │
└────────────────┬─────────────────────────────────┘
                 ↓
       ┌─────────┴──────────┐
       ↓                    ↓
   ┌────────┐         ┌──────────┐
   │ Office │         │ Remote   │
   │Check-in│         │Check-in  │
   └─────┬──┘         └────┬─────┘
         ↓                 ↓
    RECORD TIME      SYSTEM MARKS:
    & DATE          "pending approval"
         │                 │
         └────────┬────────┘
                  ↓
      ┌───────────────────────────┐
      │ SYSTEM CHECKS TIME         │
      │ vs Check-in Time          │
      └───────────┬───────────────┘
                  ↓
            ┌─────┴─────┐
            ↓           ↓
       ┌────────┐   ┌──────┐
       │ ON TIME│   │ LATE │
       └──┬─────┘   └──┬───┘
          ↓            ↓
       MARKED         SYSTEM MARKS:
       "present"      "late"
                      Asks for reason
                      ↓
                   Manager reviews
                   in "Attendance Tracker"
                   ↓
         ┌─────────┴──────────┐
         ↓                    ↓
    ┌──────────┐     ┌─────────────┐
    │ Excuse   │     │ Keep as Late│
    │Late      │     │             │
    └──────────┘     └─────────────┘

(At end of day)
         ↓
┌──────────────────────────────────────────────────┐
│ Employee Checks Out                              │
│ Records end time                                 │
└──────────────────────────────────────────────────┘
```

### Workflow 4: Leave Request & Approval

```
┌──────────────────────────────────────────────────┐
│ Employee Clicks "Request Leave"                  │
└────────────────┬─────────────────────────────────┘
                 ↓
      ┌──────────┴──────────┐
      ↓                     ↓
  ┌────────────┐      ┌──────────────┐
  │ Full-Day   │      │ Half-Day     │
  │ Leave      │      │ Request      │
  └─────┬──────┘      └───────┬──────┘
        ↓                     ↓
   FILL FORM:            FILL FORM:
   - Start Date          - Date
   - End Date            - Period (AM/PM)
   - Leave Type          - Reason
   - Reason              - (No type selection)
        │                     │
        └──────────┬──────────┘
                   ↓
        ┌─────────────────────┐
        │ Server Validation   │
        │ - Check balance     │
        │ - Check conflicts   │
        │ - Mark pending      │
        └──────────┬──────────┘
                   ↓
        ┌─────────────────────┐
        │ CREATE:             │
        │ LeaveRequest        │
        │ status: "pending"   │
        └──────────┬──────────┘
                   ↓
        ┌─────────────────────┐
        │ Manager sees in     │
        │ Inbox: "Leave to    │
        │ Review"             │
        └──────────┬──────────┘
                   ↓
           ┌───────┴────────┐
           ↓                ↓
       ┌─────────┐    ┌──────────┐
       │ APPROVE │    │ REJECT   │
       └────┬────┘    └────┬─────┘
            ↓              ↓
      ┌──────────────┐ ┌───────────────┐
      │ Status:      │ │ Status:       │
      │ "approved"   │ │ "rejected"    │
      │ ↓            │ │ ↓             │
      │ Show in      │ │ Optional      │
      │ Calendar as  │ │ rejection     │
      │ "Approved    │ │ reason        │
      │ Leave"       │ │ ↓             │
      │ ↓            │ │ Notify        │
      │ Notify       │ │ Employee      │
      │ Employee     │ └───────────────┘
      │ (approved)   │
      └──────────────┘
```

### Workflow 5: Task Assignment & Tracking

```
┌──────────────────────────────────────────────────┐
│ Manager Creates Task                             │
│ - Title                                          │
│ - Description                                    │
│ - Priority (Low/Med/High/Urgent)                 │
│ - Deadline                                       │
│ - Assign To (individual/team)                    │
└────────────────┬─────────────────────────────────┘
                 ↓
┌──────────────────────────────────────────────────┐
│ Task Added to Taskboard                          │
│ Default Status: "Backlog"                        │
│ Visible to Assigned Members                      │
└────────────────┬─────────────────────────────────┘
                 ↓
┌──────────────────────────────────────────────────┐
│ Employee Views Assigned Tasks                    │
│ Can see: Title, Description, Priority, Deadline  │
└────────────────┬─────────────────────────────────┘
                 ↓
┌──────────────────────────────────────────────────┐
│ Task Status Progression (Manager Controls)       │
│                                                  │
│  Backlog → Todo → In Progress → Done            │
│          ↘ Blocked ↗                             │
└────────────────┬─────────────────────────────────┘
                 ↓
┌──────────────────────────────────────────────────┐
│ After Completion:                                │
│ - Manager can Archive                            │
│ - Task removed from active board                 │
│ - Kept in history                                │
└──────────────────────────────────────────────────┘
```

### Workflow 6: Holiday Approval

```
┌──────────────────────────────────────────────────┐
│ Manager Requests Holiday Change                  │
│ Options:                                         │
│ - Add new office holiday                         │
│ - Edit existing holiday                          │
│ - Remove holiday                                 │
└────────────────┬─────────────────────────────────┘
                 ↓
┌──────────────────────────────────────────────────┐
│ CREATE: HolidayChangeRequest                    │
│ status: "pending"                                │
│ Submitted to Organization Owner                  │
└────────────────┬─────────────────────────────────┘
                 ↓
┌──────────────────────────────────────────────────┐
│ Organization Owner Reviews in Inbox              │
│ Can see all pending holiday changes              │
└────────────────┬─────────────────────────────────┘
                 ↓
         ┌───────┴─────────┐
         ↓                 ↓
    ┌────────────┐   ┌──────────┐
    │ APPROVE    │   │ REJECT   │
    └─────┬──────┘   └────┬─────┘
          ↓               ↓
    ┌──────────────┐ ┌─────────────┐
    │ UPDATE:      │ │ Status:     │
    │ OfficeHoliday│ │ "rejected"  │
    │ (or create)  │ │ ↓           │
    │ ↓            │ │ Notify      │
    │ Add to       │ │ Manager     │
    │ Calendar     │ └─────────────┘
    │ ↓            │
    │ Notify all   │
    │ employees    │
    │ of change    │
    └──────────────┘
```

---

## API Endpoints

### Authentication Endpoints

| Method | Endpoint                  | Purpose                   | Auth Required |
| ------ | ------------------------- | ------------------------- | ------------- |
| POST   | `/api/auth/[...nextauth]` | NextAuth handler          | No            |
| POST   | `/api/register`           | Register new user account | No            |

### Attendance Endpoints

| Method | Endpoint          | Purpose                   | Auth Required |
| ------ | ----------------- | ------------------------- | ------------- |
| GET    | `/api/attendance` | Get attendance records    | Yes           |
| POST   | `/api/attendance` | Record check-in/check-out | Yes           |
| PUT    | `/api/attendance` | Update attendance record  | Yes           |

### Attendance Tracker (Manager)

| Method | Endpoint                     | Purpose                      | Auth Required |
| ------ | ---------------------------- | ---------------------------- | ------------- |
| GET    | `/api/manager/daily-tracker` | Get daily attendance summary | Yes (Manager) |
| POST   | `/api/manager/daily-tracker` | Review late/remote records   | Yes (Manager) |

### Leave Request Endpoints

| Method | Endpoint                          | Purpose                     | Auth Required |
| ------ | --------------------------------- | --------------------------- | ------------- |
| GET    | `/api/leave-requests`             | Get leave requests          | Yes           |
| POST   | `/api/leave-requests`             | Submit new leave request    | Yes           |
| PUT    | `/api/leave-requests/[requestId]` | Update leave request status | Yes (Manager) |

### Manager Inbox Endpoints

| Method | Endpoint                     | Purpose                                  | Auth Required |
| ------ | ---------------------------- | ---------------------------------------- | ------------- |
| GET    | `/api/manager/inbox`         | Get inbox items (join reqs, leaves, etc) | Yes (Manager) |
| GET    | `/api/manager/inbox/summary` | Get inbox summary counts                 | Yes (Manager) |
| POST   | `/api/manager/inbox`         | Action on inbox item (approve/reject)    | Yes (Manager) |

### Task Endpoints

| Method | Endpoint              | Purpose                | Auth Required |
| ------ | --------------------- | ---------------------- | ------------- |
| GET    | `/api/tasks`          | Get tasks for location | Yes           |
| POST   | `/api/tasks`          | Create new task        | Yes (Manager) |
| PUT    | `/api/tasks/[taskId]` | Update task            | Yes (Manager) |
| DELETE | `/api/tasks/[taskId]` | Archive task           | Yes (Manager) |

### Membership Endpoints

| Method | Endpoint                          | Purpose                          | Auth Required |
| ------ | --------------------------------- | -------------------------------- | ------------- |
| GET    | `/api/memberships`                | Get members for location         | Yes           |
| POST   | `/api/memberships`                | Create membership (join request) | Yes           |
| PUT    | `/api/memberships/[membershipId]` | Update membership status/role    | Yes (Manager) |

### Member/People Endpoints

| Method | Endpoint                     | Purpose                    | Auth Required |
| ------ | ---------------------------- | -------------------------- | ------------- |
| GET    | `/api/people/[membershipId]` | Get member profile details | Yes           |
| GET    | `/api/me`                    | Get current user info      | Yes           |
| PUT    | `/api/me`                    | Update personal profile    | Yes           |

### Location Endpoints

| Method | Endpoint                      | Purpose                        | Auth Required |
| ------ | ----------------------------- | ------------------------------ | ------------- |
| GET    | `/api/locations`              | Get locations for organization | Yes           |
| POST   | `/api/locations`              | Create new location            | Yes (Manager) |
| PUT    | `/api/locations/[locationId]` | Update location settings       | Yes (Manager) |

### Holiday Endpoints

| Method | Endpoint                           | Purpose                        | Auth Required |
| ------ | ---------------------------------- | ------------------------------ | ------------- |
| GET    | `/api/office-holidays`             | Get holidays for location      | Yes           |
| POST   | `/api/office-holidays`             | Request holiday change         | Yes (Manager) |
| PUT    | `/api/office-holidays/[holidayId]` | Approve/reject holiday request | Yes (Owner)   |

### Organization Endpoints

| Method | Endpoint                     | Purpose                     | Auth Required |
| ------ | ---------------------------- | --------------------------- | ------------- |
| GET    | `/api/organizations`         | Get organizations for user  | Yes           |
| POST   | `/api/organizations`         | Create new organization     | Yes           |
| PUT    | `/api/organizations/[orgId]` | Update organization details | Yes (Owner)   |

### Announcement Endpoints

| Method | Endpoint                        | Purpose                     | Auth Required |
| ------ | ------------------------------- | --------------------------- | ------------- |
| GET    | `/api/announcements`            | Get announcements (Notices) | Yes           |
| POST   | `/api/announcements`            | Create announcement         | Yes (Manager) |
| PUT    | `/api/announcements/[noticeId]` | Update announcement         | Yes (Manager) |

### Complaint Endpoints

| Method | Endpoint                        | Purpose                 | Auth Required |
| ------ | ------------------------------- | ----------------------- | ------------- |
| GET    | `/api/complaints`               | Get complaints          | Yes           |
| POST   | `/api/complaints`               | Submit complaint        | Yes           |
| PUT    | `/api/complaints/[complaintId]` | Update complaint status | Yes (Manager) |

### Meeting Endpoints

| Method | Endpoint                    | Purpose        | Auth Required |
| ------ | --------------------------- | -------------- | ------------- |
| GET    | `/api/meetings`             | Get meetings   | Yes           |
| POST   | `/api/meetings`             | Create meeting | Yes (Manager) |
| PUT    | `/api/meetings/[meetingId]` | Update meeting | Yes (Manager) |

### Notification Endpoints

| Method | Endpoint                              | Purpose                | Auth Required |
| ------ | ------------------------------------- | ---------------------- | ------------- |
| GET    | `/api/notifications`                  | Get user notifications | Yes           |
| PUT    | `/api/notifications/[notificationId]` | Mark as read           | Yes           |

### Audit Log Endpoints

| Method | Endpoint         | Purpose         | Auth Required |
| ------ | ---------------- | --------------- | ------------- |
| GET    | `/api/audit-log` | Get audit trail | Yes (Owner)   |

### EOD Summary Endpoints

| Method | Endpoint                       | Purpose                   | Auth Required |
| ------ | ------------------------------ | ------------------------- | ------------- |
| GET    | `/api/eod-summary`             | Get EOD summaries         | Yes (Manager) |
| POST   | `/api/eod-summary`             | Create/update EOD summary | Yes (Manager) |
| PUT    | `/api/eod-summary/[summaryId]` | Finalize EOD summary      | Yes (Manager) |

---

## Dashboard & Navigation

### Navigation Structure

```
┌────────────────────────────────────────────────────────────┐
│ PRIMARY NAVIGATION (All Authenticated Users)               │
├────────────────────────────────────────────────────────────┤
│ 📊 Dashboard         (Role-aware landing page)             │
│ 👥 Employees         (Member directory & management)       │
│ 📍 People            (Member profile details)              │
│ 📋 Attendance        (Personal attendance for employee)    │
│ 📊 Attendance Tracker (Manager view of daily attendance)   │
│ 🗓️  Leave Requests   (Leave request management)           │
│ 📅 Calendar          (Meetings, leaves, holidays)          │
│ ✅ Taskboard         (Kanban task board)                   │
│ 📢 Announcements     (Office notices & announcements)      │
│ 💬 Complaints        (Employee complaints system)          │
│ 📈 Performance Index (Attendance/regularity metrics)       │
│ 📄 EOD Summary       (Daily operational summary)           │
│ 🔔 Notifications     (All user notifications)              │
│ ⚙️  Settings         (Organization & workspace config)     │
│ 👤 My Profile        (Personal profile management)         │
└────────────────────────────────────────────────────────────┘
```

### Role-Based Dashboards

#### Employee Dashboard

**Purpose:** Quick view of personal work information

**Sections:**

- Today's Attendance Status (checked in? time remaining?)
- Assigned Tasks (5-10 recent tasks)
- Leave Balance (sick, casual days remaining)
- Upcoming Meetings (next 7 days)
- Recent Announcements (pinned + latest)
- Holiday Calendar (upcoming office holidays)
- Leave Request Status (pending/recent approvals)
- Quick Actions (Check In, Request Leave, View Tasks)

**Navigation Available:**

- Attendance (check in/out, history)
- Leave Requests (submit, view)
- Calendar (meetings, holidays)
- Taskboard (assigned tasks)
- Announcements (read)
- My Profile (edit personal info)
- Notifications (see all)

#### Manager Dashboard

**Purpose:** Oversight of team and pending decisions

**Sections:**

- Manager Inbox Summary (counts of pending approvals)
  - Join Requests (pending memberships)
  - Leave Requests (pending decisions)
  - Attendance Items (late reviews, remote approvals)
  - Holiday Requests (pending approvals - if supermanager)
  - Complaints (new/reviewing)
- Team Attendance (daily status overview)
  - Total present
  - Total late
  - Total remote pending
  - Total on leave
  - Total absent
- Open Complaints (recent, status)
- Upcoming Meetings (for team)
- Recent Announcements (pinned + latest)
- Task Summary (backlog, in progress, completed today)
- Quick Actions (Create Task, Create Announcement, Create Meeting)

**Navigation Available:**

- (All employee pages)
- Attendance Tracker (daily review)
- Manager Inbox (detailed review of pending items)
- Employees (manage team)
- Taskboard (manage tasks)

#### Organization Owner Dashboard

**Purpose:** Company-wide visibility and critical decisions

**Sections:**

- Organization Overview
  - Total members (active, pending, rejected)
  - Total locations
  - Total managers
- Manager Inbox Summary (all locations)
  - Pending approvals across organization
  - Critical alerts
- Holiday Approval Queue (if any pending)
- Audit Trail Summary (recent sensitive actions)
- Organization Health Metrics
  - Overall attendance rate
  - Leave request trend
  - Task completion rate
- Quick Actions (Create Location, Manage Managers, View Audit Log)

**Navigation Available:**

- (All manager pages)
- Employees (across all locations)
- Settings (company & workspace policies)
- Audit Trail (full audit log)
- Superadmin Dashboard (owner-specific view)

### Navigation Item Details

```
EMPLOYEE SECTION
├─ 📊 Dashboard
│  └─ Role-specific landing page
├─ 👥 Employees
│  ├─ Active (filterable, searchable)
│  ├─ Pending
│  ├─ Rejected
│  └─ Deactivated
├─ 👤 People / [membershipId]
│  ├─ Profile View
│  ├─ Attendance History
│  ├─ Leave History
│  ├─ Task History
│  ├─ Complaint History
│  ├─ Meeting History
│  └─ Performance Data
├─ 📋 Attendance
│  ├─ Quick Check-in/Check-out
│  ├─ Status Display
│  └─ History View
├─ 📊 Attendance Tracker (Manager)
│  ├─ Daily Grid
│  ├─ Late Items Queue
│  ├─ Remote Approvals Queue
│  ├─ No Check-in/Absence View
│  └─ Department Filter
├─ 🗓️  Leave Requests
│  ├─ Submit New Request
│  ├─ My Requests (history)
│  └─ Pending Reviews (Manager)
├─ 📅 Calendar
│  ├─ Meetings Tab
│  ├─ Approved Leave Tab
│  └─ Holiday Calendar Tab
├─ ✅ Taskboard
│  ├─ Kanban View (5 columns)
│  ├─ Task Details
│  ├─ Filtering/Sorting
│  └─ Archive View
├─ 📢 Announcements
│  ├─ Feed View
│  ├─ Pinned Section
│  ├─ Filter by Audience
│  └─ Archive View
├─ 💬 Complaints
│  ├─ Submit Complaint
│  ├─ My Complaints (history)
│  └─ Queue (Manager - all)
├─ 📈 Performance Index (Manager/Owner)
│  ├─ Employee Selection
│  ├─ Metrics Display
│  └─ Trend Charts
├─ 📄 EOD Summary (Manager)
│  ├─ Today's Summary
│  ├─ Historical View
│  └─ Edit/Finalize
├─ 🔔 Notifications
│  ├─ All Notifications
│  ├─ Filter by Type
│  ├─ Mark as Read
│  └─ Dismiss
├─ ⚙️  Settings
│  ├─ Company Settings (Owner)
│  ├─ Workspace Settings (Owner)
│  ├─ Attendance Policy (Owner)
│  ├─ Remote Work Policy (Owner)
│  ├─ Leave Policy (Owner)
│  ├─ Invite Code (Manager)
│  ├─ Permissions (Owner)
│  └─ Audit Trail (Owner)
└─ 👤 My Profile
   ├─ View Personal Info
   └─ Edit Personal Profile
```

---

## UI Components & Pages

### Core Page Types

#### 1. Dashboard Pages (Role-aware)

- **Responsive grid layout**
- **Summary cards** (counters, status)
- **Charts** (Recharts-based)
- **Quick action buttons**
- **Notification banner** (if pending approvals)

#### 2. List/Table Pages

- **Filterable** (by status, department, date, etc.)
- **Searchable** (by name, ID, email)
- **Sortable columns**
- **Pagination**
- **Bulk actions** (if applicable)
- **Export option** (CSV/PDF)

#### 3. Detail Pages

- **Two-column layout** (main content + sidebar)
- **Header** (title, status badge, quick actions)
- **Tabbed content** (Overview, History, Related Items)
- **Edit mode** (inline or modal)
- **Action buttons** (Approve, Reject, Archive, etc.)

#### 4. Form Pages

- **Multi-step forms** (if complex)
- **Inline validation**
- **Field-level help text**
- **Submit/Cancel buttons**
- **Success confirmation**
- **Error handling**

#### 5. Calendar Pages

- **Month view** (with event dots)
- **Week/Day view** (if detailed)
- **Legend** (color coding for event types)
- **Event popover** (on click)
- **Add event** (quick action)

### Key UI Components

#### 1. Attendance Status Badge

```
┌─────────────────┐
│ Present (Green) │
│ Late (Orange)   │
│ Remote (Blue)   │
│ On Leave (Gray) │
│ Absent (Red)    │
└─────────────────┘
```

#### 2. Manager Inbox Item Card

```
┌──────────────────────────────────┐
│ ICON  Item Type & Date           │
│       Employee Name              │
│       Description (preview)      │
│       [Action 1] [Action 2]      │
└──────────────────────────────────┘
```

#### 3. Task Card (Kanban)

```
┌──────────────────────────────────┐
│ 🏷️  HIGH Priority Badge          │
│ Task Title                       │
│ Assigned to: Name                │
│ Deadline: [DATE]                 │
│ [Menu]                           │
└──────────────────────────────────┘
```

#### 4. Member Profile Card

```
┌──────────────────────────────────┐
│ [Avatar]  Name                   │
│ Department | Designation         │
│ Employee ID                      │
│ Status: Active                   │
│ [View Profile] [Edit] [More]     │
└──────────────────────────────────┘
```

#### 5. Leave Request Card

```
┌──────────────────────────────────┐
│ LEAVE REQUEST                    │
│ Employee: Name                   │
│ Date: [Start] - [End]            │
│ Type: Sick / Casual              │
│ Status: Pending                  │
│ Days: 3                          │
│ [Approve] [Reject]               │
└──────────────────────────────────┘
```

#### 6. Notification Item

```
┌──────────────────────────────────┐
│ 🔔 Notification Type             │
│ Message text                     │
│ Time: 2 hours ago                │
│ [View] [Dismiss]                 │
└──────────────────────────────────┘
```

### Common Modals/Dialogs

1. **Confirmation Modal**
   - Action title
   - Description
   - Confirmation text
   - [Cancel] [Confirm]

2. **Form Modal**
   - Form fields
   - Validation messages
   - [Cancel] [Submit]

3. **Detail Modal**
   - Information display
   - Optional action buttons
   - [Close]

4. **Error Modal**
   - Error message
   - Suggested action
   - [Retry] [Cancel]

### Toast Notifications

- **Success**: Green background, checkmark icon
- **Error**: Red background, X icon
- **Info**: Blue background, info icon
- **Warning**: Yellow background, warning icon
- **Duration**: 3-5 seconds auto-dismiss

---

## Technical Stack

### Frontend

- **Framework**: Next.js 16 (App Router)
- **UI Library**: React 19
- **Styling**: Tailwind CSS v4
- **Icons**: lucide-react
- **Charts**: Recharts
- **Notifications**: react-hot-toast
- **Animations**: Framer Motion (optional)

### Backend

- **Runtime**: Node.js
- **Framework**: Next.js 16 (API Routes)
- **Language**: TypeScript
- **Authentication**: NextAuth v4 (Credentials Provider)

### Database

- **Database**: MongoDB
- **ODM**: Mongoose
- **Indexing**: Optimized for query patterns

### Security

- **Password Hashing**: bcryptjs
- **JWT**: jsonwebtoken (for token operations)
- **CORS**: Next.js built-in
- **Rate Limiting**: To be implemented

### Development Tools

- **Linting**: ESLint
- **Testing**: Node test runner
- **Package Manager**: npm

### Deployment

- **Platform**: Compatible with Vercel, AWS, self-hosted
- **Environment Variables**: .env.local configuration
- **Build**: `npm run build` → `npm start`

---

## UI Design Guidelines for Professional Upgrade

### Color Palette

```
Primary: #2563EB (Blue - trust, professionalism)
Secondary: #7C3AED (Purple - creativity)
Success: #10B981 (Green - approval, positive)
Warning: #F59E0B (Orange - attention)
Error: #EF4444 (Red - rejection, danger)
Gray: #6B7280 (Gray - neutral, secondary text)

Backgrounds:
- Primary BG: #FFFFFF (White)
- Secondary BG: #F9FAFB (Light Gray)
- Hover: #F3F4F6
```

### Typography

```
Headings:
- H1: 28-32px, Bold, Tracking: -0.5px
- H2: 22-24px, Bold, Tracking: -0.25px
- H3: 16-18px, Semibold, Tracking: 0px

Body:
- Regular: 14-16px, Regular, Line Height: 1.5
- Small: 12-14px, Regular, Line Height: 1.4
- Caption: 11-12px, Regular, Line Height: 1.3

Font Family: Inter, -apple-system, BlinkMacSystemFont, sans-serif
```

### Spacing Scale

```
xs: 2px
sm: 4px
md: 8px
lg: 16px
xl: 24px
2xl: 32px
3xl: 48px
4xl: 64px
```

### Component States

```
Default: Normal styling
Hover: Elevated shadow + color change
Active: Darker color, pressed appearance
Disabled: Reduced opacity (60%), no hover
Loading: Spinner overlay, disabled state
Error: Red border/text with error icon
Focus: 2px border in primary color + outline
```

### Responsive Breakpoints

```
Mobile: < 640px (sm)
Tablet: 640px - 1024px (md, lg)
Desktop: > 1024px (xl, 2xl)

Key breakpoints:
- 640px (sm): Stack layout
- 1024px (lg): 2-column layout
- 1280px (xl): 3-column layout
```

### Common UI Patterns

1. **Page Header**
   - Title + breadcrumbs
   - Action buttons (right-aligned)
   - Optional filters/search

2. **Data Table**
   - Header row with sort icons
   - Striped rows for readability
   - Hover highlight
   - Row actions (view, edit, delete)

3. **Form**
   - Label above input
   - Placeholder text
   - Required indicator (\*)
   - Error message below field
   - Submit button at bottom

4. **Card**
   - 4-8px border radius
   - 0 or 1px subtle shadow
   - Padding: 16-24px
   - Hover: +2px shadow

5. **Navigation**
   - Horizontal top bar OR vertical sidebar
   - Active state highlighting
   - Collapsible sections
   - Icon + label

### Professional UI Enhancements

1. **Empty States**
   - Illustration/icon
   - Descriptive message
   - Call-to-action button

2. **Loading States**
   - Skeleton screens (preferred over spinners)
   - Loading animations (smooth)
   - Progress indicators (for long operations)

3. **Error States**
   - Error icon + message
   - Suggested resolution
   - Retry button

4. **Success States**
   - Checkmark icon
   - Confirmation message
   - Auto-dismiss or action

5. **Accessibility**
   - WCAG AA minimum
   - Color contrast: 4.5:1 for text
   - Keyboard navigation support
   - ARIA labels
   - Focus indicators

---

## Key Implementation Notes

### Database Indexes

All models use strategic indexing for query optimization:

- Status fields (for filtering)
- Date fields (for range queries)
- Composite indexes (for common query patterns)
- Unique constraints (for business logic)

### Security Considerations

- Membership validation before all operations
- Role-based access control (RBAC) on backend
- Audit logging for sensitive actions
- Password hashing with bcryptjs
- Session management via NextAuth

### Performance Optimizations

- Pagination for list endpoints
- Index optimization for database
- Caching headers (if applicable)
- Lazy loading of components
- Image optimization (for logos, avatars)

### Scalability Considerations

- Location/workspace isolation (multi-tenancy)
- Batch operations for bulk updates
- Archive strategy for old records
- Database sharding capabilities (future)
- CDN for static assets

---

## File Structure Reference

```
office-ledger-app/
├── src/
│   ├── app/
│   │   ├── (auth)/
│   │   │   ├── login/page.tsx
│   │   │   └── register/page.tsx
│   │   ├── (dashboard)/
│   │   │   ├── [all feature pages]
│   │   │   └── api/
│   │   │       ├── [all API endpoints]
│   │   ├── layout.tsx (Root layout with auth)
│   │   ├── page.tsx (Home/redirect)
│   │   └── globals.css
│   ├── components/
│   │   ├── AppShell.tsx (Main layout wrapper)
│   │   ├── Providers.tsx (Context/session providers)
│   │   ├── dashboard/ (Dashboard components)
│   │   └── app/ (Shared UI components)
│   ├── lib/
│   │   ├── auth.ts (Authentication logic)
│   │   ├── db.ts (Database connection)
│   │   ├── navigation.ts (Route helpers)
│   │   ├── workspace-store.ts (State management)
│   │   └── [other utilities]
│   ├── models/ (MongoDB schemas)
│   ├── types/ (TypeScript definitions)
│   └── proxy.ts (API proxy configuration)
├── scripts/
│   ├── create-superadmin.js
│   ├── seed-db.js
│   └── [other setup scripts]
└── tests/
    └── [test files]
```

---

**Document Version:** 1.0  
**Created:** May 2026  
**Purpose:** UI/UX Redesign Documentation for Professional Upgrade
