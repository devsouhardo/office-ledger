import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { DEMO, EMPLOYEE } from "./helpers/db";
import { newSession } from "./helpers/ui";

let ownerContext: BrowserContext;
let owner: Page;
let employeeContext: BrowserContext;
let employee: Page;

test.describe
  .serial("attendance check-in", () => {
    test.beforeAll(async ({ browser }) => {
      ({ context: ownerContext, page: owner } = await newSession(browser, DEMO));
      ({ context: employeeContext, page: employee } = await newSession(browser, EMPLOYEE));
    });

    test.afterAll(async () => {
      await ownerContext?.close();
      await employeeContext?.close();
    });

    test("owner is exempt from check-in", async () => {
      await owner.goto("/attendance");
      await expect(owner.getByText(/exempt from attendance check-in/i)).toBeVisible({
        timeout: 30_000,
      });
    });

    test("employee checks in remotely (or sees it pending approval)", async () => {
      await employee.goto("/attendance");

      const remoteButton = employee.getByRole("button", { name: "Check in Remote" });
      const checkedInState = employee.getByText(/Checked in at|waiting for manager approval/i);

      // Wait for the check-in card to load before deciding which state we're in;
      // re-runs on the same day land on an existing check-in — both states are valid
      await expect(remoteButton.or(checkedInState.first()).first()).toBeVisible({
        timeout: 30_000,
      });
      if (await remoteButton.isVisible().catch(() => false)) {
        await remoteButton.click();
      }
      await expect(checkedInState.first()).toBeVisible({ timeout: 30_000 });
    });

    test("manager sees the employee on the attendance roster", async () => {
      await owner.goto("/attendance");
      await expect(owner.getByText("Demo Employee").first()).toBeVisible({ timeout: 30_000 });
    });
  });
