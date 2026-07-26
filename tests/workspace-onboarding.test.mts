import assert from "node:assert/strict";
import test from "node:test";
import { isWorkspaceInUse } from "../src/lib/workspace-onboarding.ts";

type Lists = Parameters<typeof isWorkspaceInUse>[0];

function snapshot(overrides: Partial<Lists> = {}): Lists {
  return {
    attendance: [],
    tasks: [],
    meetings: [],
    notices: [],
    complaints: [],
    ...overrides,
  };
}

test("a brand-new workspace is not in use (activation panel shows)", () => {
  assert.equal(isWorkspaceInUse(snapshot()), false);
});

test("any single signal marks the workspace in use (panel retires)", () => {
  const fields: (keyof Lists)[] = ["attendance", "tasks", "meetings", "notices", "complaints"];
  for (const field of fields) {
    assert.equal(
      isWorkspaceInUse(snapshot({ [field]: [{}] } as Partial<Lists>)),
      true,
      `expected a non-empty ${field} to count as in use`,
    );
  }
});

test("the first check-in flips an otherwise-empty workspace to in use", () => {
  assert.equal(isWorkspaceInUse(snapshot()), false);
  assert.equal(isWorkspaceInUse(snapshot({ attendance: [{}] } as Partial<Lists>)), true);
});
