import assert from "node:assert/strict";
import test from "node:test";
import {
  resetWorkspaceSnapshot,
  subscribeWorkspaceSlice,
  updateWorkspaceSnapshot,
  type WorkspaceSnapshot,
} from "../src/lib/workspace-store.ts";

test("updating only tasks keeps other slices reference-identical and re-sorts tasks", () => {
  resetWorkspaceSnapshot();

  updateWorkspaceSnapshot((current) => ({
    ...current,
    attendance: [
      {
        id: "a1",
        date: "2026-01-01",
        userId: "u1",
        userName: "A",
        status: "present",
        managerApproved: true,
      },
    ],
    meetings: [
      {
        id: "m1",
        title: "Standup",
        date: "2026-01-01",
        startTime: "09:00",
        endTime: "09:15",
        description: "",
        organizerId: "u1",
        organizerName: "A",
        conflictWithPrayer: false,
        conflictWithMeeting: false,
      },
    ],
    notices: [
      {
        id: "n1",
        title: "Notice",
        content: "",
        type: "general",
        authorName: "A",
        createdAt: "2026-01-01",
      },
    ],
    tasks: [
      {
        id: "t1",
        title: "Later",
        description: "",
        priority: "medium",
        status: "todo",
        deadline: "2026-02-01",
        assignedToName: "A",
        assignedByName: "B",
      },
      {
        id: "t2",
        title: "Sooner",
        description: "",
        priority: "medium",
        status: "todo",
        deadline: "2026-01-01",
        assignedToName: "A",
        assignedByName: "B",
      },
    ],
  }));

  // updateWorkspaceSnapshot returns nothing, so read each snapshot through the
  // updater's `current` argument.
  let seeded: WorkspaceSnapshot | null = null;
  let next: WorkspaceSnapshot | null = null;

  updateWorkspaceSnapshot((current) => {
    seeded = current;
    return {
      ...current,
      tasks: [
        ...current.tasks,
        {
          id: "t3",
          title: "Newest",
          description: "",
          priority: "high",
          status: "todo",
          deadline: "2026-01-15",
          assignedToName: "A",
          assignedByName: "B",
        },
      ],
    };
  });
  updateWorkspaceSnapshot((current) => {
    next = current;
    return current;
  });

  assert.ok(seeded && next);
  const before = seeded as WorkspaceSnapshot;
  const after = next as WorkspaceSnapshot;

  assert.strictEqual(after.attendance, before.attendance);
  assert.strictEqual(after.meetings, before.meetings);
  assert.strictEqual(after.notices, before.notices);
  assert.strictEqual(after.office, before.office);
  assert.strictEqual(after.settings, before.settings);
  assert.strictEqual(after.joinedUserIds, before.joinedUserIds);
  assert.notStrictEqual(after.tasks, before.tasks);
  assert.deepEqual(
    after.tasks.map((t) => t.deadline),
    ["2026-01-01", "2026-01-15", "2026-02-01"],
  );
});

test("slice subscriptions notify only when their selected slice changes", () => {
  resetWorkspaceSnapshot();
  let taskNotifications = 0;
  let noticeNotifications = 0;
  const unsubscribeTasks = subscribeWorkspaceSlice("tasks", () => {
    taskNotifications += 1;
  });
  const unsubscribeNotices = subscribeWorkspaceSlice("notices", () => {
    noticeNotifications += 1;
  });

  updateWorkspaceSnapshot((current) => ({
    ...current,
    tasks: [
      {
        id: "task",
        title: "Scoped",
        description: "",
        priority: "medium",
        status: "todo",
        deadline: "2026-01-01",
        assignedToName: "A",
        assignedByName: "B",
      },
    ],
  }));
  updateWorkspaceSnapshot((current) => current);

  assert.equal(taskNotifications, 1);
  assert.equal(noticeNotifications, 0);

  unsubscribeTasks();
  unsubscribeNotices();
  resetWorkspaceSnapshot();
});
