"use client";

import { useCallback, useSyncExternalStore } from "react";

export type AttendanceStatus = "present" | "late" | "remote" | "on_leave" | "absent";
export type LeaveType = "paid" | "sick" | "casual" | "unpaid";
export type TaskStatus = "backlog" | "todo" | "in_progress" | "done" | "blocked";
export type TaskPriority = "low" | "medium" | "high" | "urgent";
export type ComplaintStatus = "new" | "reviewing" | "resolved";
export type ComplaintCategory =
  | "office_issue"
  | "hr_issue"
  | "technical_issue"
  | "management_issue";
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
  requireRemoteReason: boolean;
  requireLateReason: boolean;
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
const sliceListeners = new Map<keyof WorkspaceSnapshot, Set<() => void>>();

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
      requireRemoteReason: false,
      requireLateReason: true,
      scheduledBreaks: [],
    },
  };
}

function stringValue(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function normalizeSnapshot(
  snapshot: Partial<WorkspaceSnapshot> | null | undefined,
  current: WorkspaceSnapshot | null = null,
): WorkspaceSnapshot {
  const seed = buildSeedSnapshot();
  const source = snapshot ?? {};
  const sameSlice = <K extends keyof WorkspaceSnapshot>(key: K) =>
    current !== null && source[key] === current[key];
  const office = sameSlice("office")
    ? (current as WorkspaceSnapshot).office
    : { ...seed.office, ...(source.office ?? {}) };
  const rawSettings = sameSlice("settings")
    ? (current as WorkspaceSnapshot).settings
    : { ...seed.settings, ...(source.settings ?? {}) };
  const settings = sameSlice("settings")
    ? rawSettings
    : {
        ...rawSettings,
        weekendDays: Array.isArray(rawSettings.weekendDays)
          ? rawSettings.weekendDays
          : seed.settings.weekendDays,
        scheduledBreaks: Array.isArray(rawSettings.scheduledBreaks)
          ? rawSettings.scheduledBreaks
          : [],
      };

  const normalized: WorkspaceSnapshot = {
    office,
    settings,
    joinedUserIds: sameSlice("joinedUserIds")
      ? (current as WorkspaceSnapshot).joinedUserIds
      : Array.isArray(source.joinedUserIds)
        ? [...new Set(source.joinedUserIds)]
        : [],
    attendance: sameSlice("attendance")
      ? (current as WorkspaceSnapshot).attendance
      : (Array.isArray(source.attendance) ? source.attendance : [])
          .map((record) => ({ ...record, date: stringValue(record.date) }))
          .sort((left, right) => stringValue(right.date).localeCompare(stringValue(left.date))),
    meetings: sameSlice("meetings")
      ? (current as WorkspaceSnapshot).meetings
      : (Array.isArray(source.meetings) ? source.meetings : [])
          .map((meeting) => ({
            ...meeting,
            date: stringValue(meeting.date),
            startTime: stringValue(meeting.startTime),
          }))
          .sort((left, right) =>
            `${stringValue(left.date)}T${stringValue(left.startTime)}`.localeCompare(
              `${stringValue(right.date)}T${stringValue(right.startTime)}`,
            ),
          ),
    tasks: sameSlice("tasks")
      ? (current as WorkspaceSnapshot).tasks
      : (Array.isArray(source.tasks) ? source.tasks : [])
          .map((task) => ({
            ...task,
            deadline: stringValue(task.deadline),
            assignedToName: stringValue(task.assignedToName, "Unassigned"),
            assignedByName: stringValue(task.assignedByName, "Workspace user"),
          }))
          .sort((left, right) =>
            stringValue(left.deadline).localeCompare(stringValue(right.deadline)),
          ),
    complaints: sameSlice("complaints")
      ? (current as WorkspaceSnapshot).complaints
      : (Array.isArray(source.complaints) ? source.complaints : [])
          .map((complaint) => {
            const fallbackAuthor = stringValue(
              (complaint as ComplaintRecord & { reporterName?: string }).reporterName,
              "Workspace user",
            );
            return {
              ...complaint,
              authorLabel: stringValue(complaint.authorLabel, fallbackAuthor),
              createdAt: stringValue(complaint.createdAt),
            };
          })
          .sort((left, right) =>
            stringValue(right.createdAt).localeCompare(stringValue(left.createdAt)),
          ),
    notices: sameSlice("notices")
      ? (current as WorkspaceSnapshot).notices
      : (Array.isArray(source.notices) ? source.notices : [])
          .map((notice) => ({ ...notice, createdAt: stringValue(notice.createdAt) }))
          .sort((left, right) =>
            stringValue(right.createdAt).localeCompare(stringValue(left.createdAt)),
          ),
  };

  if (
    current &&
    (Object.keys(normalized) as (keyof WorkspaceSnapshot)[]).every(
      (key) => normalized[key] === current[key],
    )
  ) {
    return current;
  }

  return normalized;
}

const serverSnapshot = normalizeSnapshot(buildSeedSnapshot());
let cachedSnapshot = serverSnapshot;

function emitChange(previous: WorkspaceSnapshot, next: WorkspaceSnapshot) {
  listeners.forEach((listener) => {
    listener();
  });

  for (const key of Object.keys(next) as (keyof WorkspaceSnapshot)[]) {
    if (previous[key] === next[key]) continue;
    sliceListeners.get(key)?.forEach((listener) => {
      listener();
    });
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

export function subscribeWorkspaceSlice<K extends keyof WorkspaceSnapshot>(
  key: K,
  listener: () => void,
) {
  let listenersForSlice = sliceListeners.get(key);
  if (!listenersForSlice) {
    listenersForSlice = new Set();
    sliceListeners.set(key, listenersForSlice);
  }
  listenersForSlice.add(listener);

  return () => {
    listenersForSlice.delete(listener);
    if (listenersForSlice.size === 0) sliceListeners.delete(key);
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
  const snapshot = normalizeSnapshot(typeof next === "function" ? next(current) : next, current);

  if (snapshot === current) return;
  cachedSnapshot = snapshot;
  emitChange(current, snapshot);
}

export function resetWorkspaceSnapshot() {
  const current = cachedSnapshot;
  if (current === serverSnapshot) return;
  cachedSnapshot = serverSnapshot;
  emitChange(current, serverSnapshot);
}

/** Subscribe to one referentially-stable workspace slice instead of the whole snapshot. */
export function useWorkspaceSlice<K extends keyof WorkspaceSnapshot>(key: K): WorkspaceSnapshot[K] {
  const subscribeToSlice = useCallback(
    (listener: () => void) => subscribeWorkspaceSlice(key, listener),
    [key],
  );
  const getClientSlice = useCallback(() => cachedSnapshot[key], [key]);
  const getServerSlice = useCallback(() => serverSnapshot[key], [key]);

  return useSyncExternalStore(subscribeToSlice, getClientSlice, getServerSlice);
}

/** @deprecated Prefer useWorkspaceSlice so unrelated slice updates do not re-render consumers. */
export function useWorkspaceStore() {
  const snapshot = useSyncExternalStore(subscribe, getClientSnapshot, getServerSnapshot);

  return {
    snapshot,
    setSnapshot: updateWorkspaceSnapshot,
  };
}

export function createWorkspaceInviteCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

  return Array.from(
    { length: 6 },
    () => alphabet[Math.floor(Math.random() * alphabet.length)],
  ).join("");
}
