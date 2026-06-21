import type { WorkspaceSnapshot } from "./workspace-store";

/**
 * Whether a workspace is actually in use yet.
 *
 * The manager home screen shows a first-run activation panel until this is
 * true. For a manager these lists are office-wide (hydrated from the org-level
 * APIs), so any one of them being non-empty is an authoritative signal that the
 * team has arrived and started working: a check-in, an assigned task, a
 * scheduled meeting, a posted notice, or a filed complaint. Onboarding is
 * "done" the moment the workspace stops being empty, and the panel retires.
 *
 * `joinedUserIds` is deliberately not consulted: it only tracks the current
 * client's own user, never the roster, so it cannot tell us the team joined.
 */
export function isWorkspaceInUse(
  snapshot: Pick<WorkspaceSnapshot, "attendance" | "tasks" | "meetings" | "notices" | "complaints">,
): boolean {
  return (
    snapshot.attendance.length > 0 ||
    snapshot.tasks.length > 0 ||
    snapshot.meetings.length > 0 ||
    snapshot.notices.length > 0 ||
    snapshot.complaints.length > 0
  );
}
