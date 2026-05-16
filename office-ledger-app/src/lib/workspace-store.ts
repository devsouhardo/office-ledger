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

const STORAGE_KEY = "office-ledger.workspace.v5";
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

function stringValue(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function normalizeSnapshot(snapshot: Partial<WorkspaceSnapshot> | null | undefined): WorkspaceSnapshot {
  const seed = buildSeedSnapshot();
  const source = snapshot ?? {};
  const office = { ...seed.office, ...(source.office ?? {}) };
  const settings = { ...seed.settings, ...(source.settings ?? {}) };

  return {
    office,
    settings: {
      ...settings,
      weekendDays: Array.isArray(settings.weekendDays) ? settings.weekendDays : seed.settings.weekendDays,
      scheduledBreaks: Array.isArray(settings.scheduledBreaks) ? settings.scheduledBreaks : [],
    },
    joinedUserIds: Array.isArray(source.joinedUserIds) ? [...new Set(source.joinedUserIds)] : [],
    attendance: (Array.isArray(source.attendance) ? source.attendance : [])
      .map((record) => ({ ...record, date: stringValue(record.date) }))
      .sort((left, right) => stringValue(right.date).localeCompare(stringValue(left.date))),
    meetings: (Array.isArray(source.meetings) ? source.meetings : [])
      .map((meeting) => ({ ...meeting, date: stringValue(meeting.date), startTime: stringValue(meeting.startTime) }))
      .sort((left, right) =>
        `${stringValue(left.date)}T${stringValue(left.startTime)}`.localeCompare(`${stringValue(right.date)}T${stringValue(right.startTime)}`),
      ),
    tasks: (Array.isArray(source.tasks) ? source.tasks : [])
      .map((task) => ({ ...task, deadline: stringValue(task.deadline), assignedToName: stringValue(task.assignedToName, "Unassigned"), assignedByName: stringValue(task.assignedByName, "Workspace user") }))
      .sort((left, right) => stringValue(left.deadline).localeCompare(stringValue(right.deadline))),
    complaints: (Array.isArray(source.complaints) ? source.complaints : [])
      .map((complaint) => {
        const fallbackAuthor = stringValue((complaint as ComplaintRecord & { reporterName?: string }).reporterName, "Workspace user");
        return { ...complaint, authorLabel: stringValue(complaint.authorLabel, fallbackAuthor), createdAt: stringValue(complaint.createdAt) };
      })
      .sort((left, right) => stringValue(right.createdAt).localeCompare(stringValue(left.createdAt))),
    notices: (Array.isArray(source.notices) ? source.notices : [])
      .map((notice) => ({ ...notice, createdAt: stringValue(notice.createdAt) }))
      .sort((left, right) => stringValue(right.createdAt).localeCompare(stringValue(left.createdAt))),
  };
}

const serverSnapshot = normalizeSnapshot(buildSeedSnapshot());
let cachedSnapshot = serverSnapshot;
let cachedSerialized = JSON.stringify(serverSnapshot);

function readFromStorage() {
  if (typeof window === "undefined") {
    return serverSnapshot;
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      window.localStorage.setItem(STORAGE_KEY, cachedSerialized);
      return cachedSnapshot;
    }

    if (raw === cachedSerialized) {
      return cachedSnapshot;
    }

    cachedSnapshot = normalizeSnapshot(JSON.parse(raw) as WorkspaceSnapshot);
    cachedSerialized = raw;

    return cachedSnapshot;
  } catch {
    window.localStorage.setItem(STORAGE_KEY, cachedSerialized);
    return cachedSnapshot;
  }
}

function emitChange() {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);

  const handleStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) {
      listener();
    }
  };

  if (typeof window !== "undefined") {
    window.addEventListener("storage", handleStorage);
  }

  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", handleStorage);
    }
  };
}

function getServerSnapshot() {
  return serverSnapshot;
}

function getClientSnapshot() {
  return readFromStorage();
}

export function updateWorkspaceSnapshot(
  next: WorkspaceSnapshot | ((current: WorkspaceSnapshot) => WorkspaceSnapshot),
) {
  const current = readFromStorage();
  const snapshot = normalizeSnapshot(typeof next === "function" ? next(current) : next);
  const serialized = JSON.stringify(snapshot);

  cachedSnapshot = snapshot;
  cachedSerialized = serialized;

  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_KEY, serialized);
  }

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
