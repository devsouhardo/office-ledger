import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { DEMO, EMPLOYEE } from "./helpers/db";
import { newSession } from "./helpers/ui";

let ownerContext: BrowserContext;
let owner: Page;
let employeeContext: BrowserContext;
let employee: Page;

test.describe
  .serial("calendar & office holidays", () => {
    test.beforeAll(async ({ browser }) => {
      ({ context: ownerContext, page: owner } = await newSession(browser, DEMO));
      ({ context: employeeContext, page: employee } = await newSession(browser, EMPLOYEE));
    });

    test.afterAll(async () => {
      await ownerContext?.close();
      await employeeContext?.close();
    });

    test("calendar tabs render, approved leave shows the employee's leave", async () => {
      await owner.goto("/calendar");
      await owner.getByRole("button", { name: "Approved leave" }).click();
      await expect(owner.getByText(/sick|casual/i).first()).toBeVisible({ timeout: 30_000 });
      await owner.getByRole("button", { name: "Meetings" }).click();
    });

    test("manager marks and unmarks an office holiday", async () => {
      await owner.goto("/calendar?tab=holidays");
      // Day 15 is unique in the 6-week grid (adjacent-month spill never includes mid-month).
      // Matched on the leading day number, not the whole accessible name: once the day is
      // marked, the cell also renders the holiday title, so `exact` stopped matching and the
      // toggle-off click below waited out the whole test timeout.
      const day = owner.getByRole("button", { name: /^15\b/ });
      await expect(day).toBeEnabled({ timeout: 30_000 });
      await day.click();

      const month = new Date().toISOString().slice(0, 7);
      await expect
        .poll(
          async () => {
            const response = await owner.request.get(`/api/office-holidays?month=${month}`);
            const body = await response.json();
            return JSON.stringify(body).includes("-15");
          },
          { timeout: 20_000 },
        )
        .toBe(true);

      // Toggle it back off to leave the calendar clean
      await day.click();
      await expect
        .poll(
          async () => {
            const response = await owner.request.get(`/api/office-holidays?month=${month}`);
            const body = await response.json();
            return JSON.stringify(body).includes("-15");
          },
          { timeout: 20_000 },
        )
        .toBe(false);
    });

    test("employee cannot mark holidays (calendar is read-only)", async () => {
      await employee.goto("/calendar?tab=holidays");
      const day = employee.getByRole("button", { name: "15", exact: true });
      await expect(day).toBeVisible({ timeout: 30_000 });
      await expect(day).toBeDisabled();
    });
  });
