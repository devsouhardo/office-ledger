import assert from "node:assert/strict";
import test from "node:test";
import * as workspacePolicyModule from "../src/lib/workspace-policy.ts";

type WorkspacePolicyModule = typeof import("../src/lib/workspace-policy.ts");
type WorkspacePolicyRuntime = WorkspacePolicyModule & { default?: WorkspacePolicyModule };
const workspacePolicy = workspacePolicyModule as WorkspacePolicyRuntime;
const policy = workspacePolicy.default ?? workspacePolicy;
const {
  isPastLateThreshold,
  normalizeWorkspacePolicyInput,
  shouldRequireAttendanceReason,
  shouldRequireManagerApproval,
} = policy;

test("late threshold blocks present check-in only after grace period", () => {
  assert.equal(isPastLateThreshold(9 * 60 + 10, "09:00", "17:30", 15), false);
  assert.equal(isPastLateThreshold(9 * 60 + 16, "09:00", "17:30", 15), true);
});

test("manager approval setting is respected for employee late and remote check-ins", () => {
  assert.equal(shouldRequireManagerApproval("employee", "late", true), true);
  assert.equal(shouldRequireManagerApproval("employee", "remote", true), true);
  assert.equal(shouldRequireManagerApproval("employee", "late", false), false);
  assert.equal(shouldRequireManagerApproval("manager", "late", true), false);
});

test("attendance reason requirement follows independent office policy flags", () => {
  const remoteOnly = { requireRemoteReason: true, requireLateReason: false };
  const lateOnly = { requireRemoteReason: false, requireLateReason: true };
  assert.equal(shouldRequireAttendanceReason("employee", "remote", remoteOnly), true);
  assert.equal(shouldRequireAttendanceReason("employee", "late", remoteOnly), false);
  assert.equal(shouldRequireAttendanceReason("employee", "remote", lateOnly), false);
  assert.equal(shouldRequireAttendanceReason("employee", "late", lateOnly), true);
  assert.equal(shouldRequireAttendanceReason("manager", "remote", remoteOnly), false);

  // The legacy boolean form remains supported for callers outside the workspace snapshot.
  assert.equal(shouldRequireAttendanceReason("employee", "remote", true), true);
  assert.equal(shouldRequireAttendanceReason("employee", "remote", false), false);
});

test("workspace settings payload normalizes valid manager input", () => {
  const result = normalizeWorkspacePolicyInput({
    officeStartTime: "09:00",
    officeEndTime: "17:30",
    lateThresholdMinutes: 10,
    weekendDays: [5, 6],
    remoteDaysPerWeek: 2,
    requireManagerApproval: false,
    scheduledBreaks: [
      {
        id: "prayer-1",
        name: "Zuhr",
        start: "13:00",
        end: "13:30",
        category: "prayer",
      },
      {
        id: "prayer-2",
        name: "Asr",
        start: "16:15",
        end: "16:35",
        category: "prayer",
      },
    ],
  });

  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.data.lateThresholdMinutes, 10);
    assert.equal(result.data.requireManagerApproval, false);
    assert.deepEqual(result.data.weekendDays, [5, 6]);
    assert.equal(result.data.scheduledBreaks.length, 2);
    assert.equal(result.data.scheduledBreaks[0]?.name, "Zuhr");
    assert.equal(result.data.scheduledBreaks[1]?.name, "Asr");
  }
});

test("workspace settings payload rejects invalid late threshold", () => {
  const result = normalizeWorkspacePolicyInput({
    officeStartTime: "09:00",
    officeEndTime: "17:30",
    lateThresholdMinutes: -1,
    weekendDays: [5, 6],
    remoteDaysPerWeek: 2,
    requireManagerApproval: true,
    scheduledBreaks: [],
  });

  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.error, "Late threshold must be a valid non-negative number.");
  }
});
