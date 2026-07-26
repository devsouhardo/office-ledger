import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { DEMO, EMPLOYEE } from "./helpers/db";
import { newSession } from "./helpers/ui";

const TASK_TITLE = "E2E: prepare monthly attendance export";

function tomorrowISO() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

let ownerContext: BrowserContext;
let owner: Page;
let employeeContext: BrowserContext;
let employee: Page;

test.describe
  .serial("taskboard", () => {
    test.beforeAll(async ({ browser }) => {
      ({ context: ownerContext, page: owner } = await newSession(browser, DEMO));
      ({ context: employeeContext, page: employee } = await newSession(browser, EMPLOYEE));
    });

    test.afterAll(async () => {
      await ownerContext?.close();
      await employeeContext?.close();
    });

    test("composer requires a title and a deadline", async () => {
      await owner.goto("/taskboard");
      await owner.getByRole("button", { name: "New task" }).click();

      // Empty title keeps Create disabled
      await expect(owner.getByRole("button", { name: "Create task" })).toBeDisabled();

      // Title but no deadline is blocked by required-field validation
      await owner.locator("#c-title").fill(TASK_TITLE);
      await owner.getByRole("button", { name: "Create task" }).click();
      await expect(owner.locator("#c-deadline")).toHaveJSProperty("validity.valueMissing", true);
    });

    test("owner creates a task and it appears on the board", async () => {
      await owner.goto("/taskboard");
      await owner.getByRole("button", { name: "New task" }).click();
      await owner.locator("#c-title").fill(TASK_TITLE);
      await owner.locator("#c-desc").fill("Created by the Playwright e2e suite.");
      // Employees only see tasks assigned to them
      await owner.locator("#c-assignee").fill("Demo Employee");
      await owner.locator("#c-deadline").fill(tomorrowISO());
      await owner.locator("#c-priority").selectOption("high");
      await owner.getByRole("button", { name: "Create task" }).click();
      await expect(owner.getByText(TASK_TITLE).first()).toBeVisible({ timeout: 30_000 });
    });

    test("employee sees the task and can move its status", async () => {
      await employee.goto("/taskboard");
      await employee.getByText(TASK_TITLE).first().click();
      await expect(employee.locator("#d-status")).toBeVisible();
      await employee.locator("#d-status").selectOption({ index: 1 });
      await employee.getByRole("button", { name: "Save changes" }).click();
      await expect(employee.getByRole("button", { name: "Save changes" })).toBeHidden({
        timeout: 30_000,
      });
    });

    test("owner edits priority and archives the task", async () => {
      await owner.goto("/taskboard");
      await owner.getByText(TASK_TITLE).first().click();
      await owner.locator("#d-priority").selectOption("low");
      await owner.getByRole("button", { name: "Save changes" }).click();
      // Save keeps the drawer open; wait until the button settles back from "Saving..."
      await expect(owner.getByRole("button", { name: "Save changes" })).toBeEnabled({
        timeout: 30_000,
      });

      // Archive from the drawer footer, then confirm in the dialog
      await owner.getByRole("button", { name: "Archive", exact: true }).click();
      await owner
        .getByRole("alertdialog")
        .getByRole("button", { name: "Archive", exact: true })
        .click();
      await expect(owner.getByText(TASK_TITLE).first()).toBeHidden({ timeout: 30_000 });

      // It shows up under Archived tasks
      await owner.getByRole("button", { name: "Archived tasks" }).click();
      await expect(owner.getByText(TASK_TITLE).first()).toBeVisible({ timeout: 30_000 });
    });
  });
