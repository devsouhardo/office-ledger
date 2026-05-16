"use client";

import { useSyncExternalStore } from "react";

export type AttendanceStatus = "present" | "late" | "remote" | "on_leave" | "absent";
export type LeaveType = "paid" | "sick" | "casual" | "unpaid";
export type TaskStatus = "backlog" | "todo" | "in_progress" | "done" | "blocked";
export type TaskPriority = "low" | "medium" | "high" | "urgent";
export type ComplaintStatus = "new" | "reviewing" | "resolved";
export type ComplaintCategory = "office_issue" | "hr_issue" | "technical_issue" | "management_issue";
export type NoticeType = "general" | "event" | "holiday" | "urgent";
export type ScheduleCategory = "prayer" | "lunch" | "focus" | "other";

export interface OfficeProfile {
  name: string;
  region: string;
  officeType: "hq" | "satellite" | "coworking";
  inviteCode: string;
  address: string;
  timezone: string;
  capacity: number;
  onboardingComplete: boolean;
}

export interface AttendanceRecord {
  id: string;
  date: string;
  userId: string;
  membershipId?: string;
  userName: string;
  status: AttendanceStatus;
  leaveType?: LeaveType;
  checkIn?: string;
  checkOut?: string;
  note?: string;
  lateReason?: string;
  lateExcuseStatus?: "none" | "pending" | "excused" | "kept" | "kept_late";
  remoteApprovalStatus?: "pending" | "approved" | "rejected" | "not_required";
  remoteRejectionNote?: string;
  managerApproved: boolean;
  isEarlyLeave?: boolean;
  earlyLeaveReason?: string;
}

export interface MeetingRecord {
  id: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  description: string;
  meetingLink?: string;
  organizerId: string;
  organizerName: string;
  conflictWithPrayer: boolean;
  conflictWithMeeting: boolean;
  status?: "scheduled" | "cancelled";
  cancelledAt?: string | null;
}

export interface TaskRecord {
  id: string;
  title: string;
  description: string;
  priority: TaskPriority;
  status: TaskStatus;
  deadline: string;
  assignedToName: string;
  assignedByName: string;
  archivedAt?: string | null;
}

export interface ComplaintRecord {
  id: string;
  title: string;
  description: string;
  category: ComplaintCategory;
  status: ComplaintStatus;
  isAnonymous: boolean;
  authorLabel: string;
  createdAt: string;
}

export interface NoticeRecord {
  id: string;
  title: string;
  content: string;
  type: NoticeType;
  authorName: string;
  createdAt: string;
  archivedAt?: string | null;
}

export interface ScheduledBreak {
  id: string;
  name: string;
  start: string;
  end: string;
  category: ScheduleCategory;
}

export interface WorkspaceSettings {
  officeStartTime: string;
  officeEndTime: string;
  lateThresholdMinutes: number;
  weekendDays: number[];
  remoteDaysPerWeek: number;
  requireManagerApproval: boolean;
  scheduledBreaks: ScheduledBreak[];
}

export interface WorkspaceSnapshot {
  office: OfficeProfile;
  joinedUserIds: string[];
  attendance: AttendanceRecord[];
  meetings: MeetingRecord[];
  tasks: TaskRecord[];
  complaints: ComplaintRecord[];
  notices: NoticeRecord[];
  settings: WorkspaceSettings;
}

const listeners = new Set<() => void>();

function buildSeedSnapshot(): WorkspaceSnapshot {
  return {
    office: {
      name: "",
      region: "",
      officeType: "hq",
      inviteCode: "______",
      address: "",
      timezone: "Asia/Dhaka",
      capacity: 0,
      onboardingComplete: false,
    },
    joinedUserIds: [],
    attendance: [],
    meetings: [],
    tasks: [],
    complaints: [],
    notices: [],
    settings: {
      officeStartTime: "09:00",
      officeEndTime: "17:30",
      lateThresholdMinutes: 15,
      weekendDays: [5, 6],
      remoteDaysPerWeek: 2,
      requireManagerApproval: true,
      scheduledBreaks: [],
    },
  };
}

function normalizeSnapshot(snapshot: WorkspaceSnapshot): WorkspaceSnapshot {
  return {
    ...snapshot,
    joinedUserIds: Array.isArray(snapshot.joinedUserIds) ? [...new Set(snapshot.joinedUserIds)] : [],
    attendance: [...snapshot.attendance].sort((left, right) => right.date.localeCompare(left.date)),
    meetings: [...snapshot.meetings].sort((left, right) =>
      `${left.date}T${left.startTime}`.localeCompare(`${right.date}T${right.startTime}`),
    ),
    tasks: [...snapshot.tasks].sort((left, right) => left.deadline.localeCompare(right.deadline)),
    complaints: [...snapshot.complaints].sort((left, right) => right.createdAt.localeCompare(left.createdAt)),
    notices: [...snapshot.notices].sort((left, right) => right.createdAt.localeCompare(left.createdAt)),
    settings: snapshot.settings,
  };
}

const serverSnapshot = normalizeSnapshot(buildSeedSnapshot());
let cachedSnapshot = serverSnapshot;

function emitChange() {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

function getServerSnapshot() {
  return serverSnapshot;
}

function getClientSnapshot() {
  return cachedSnapshot;
}

export function updateWorkspaceSnapshot(
  next: WorkspaceSnapshot | ((current: WorkspaceSnapshot) => WorkspaceSnapshot),
) {
  const current = cachedSnapshot;
  const snapshot = normalizeSnapshot(typeof next === "function" ? next(current) : next);

  cachedSnapshot = snapshot;

  emitChange();
}

export function resetWorkspaceSnapshot() {
  cachedSnapshot = serverSnapshot;
  emitChange();
}

export function useWorkspaceStore() {
  const snapshot = useSyncExternalStore(subscribe, getClientSnapshot, getServerSnapshot);

  return {
    snapshot,
    setSnapshot: updateWorkspaceSnapshot,
  };
}

export function createWorkspaceInviteCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

  return Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
}
