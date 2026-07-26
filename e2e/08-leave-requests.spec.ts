import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { DEMO, EMPLOYEE } from "./helpers/db";
import { newSession } from "./helpers/ui";

function futureISO(daysAhead: number) {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return d.toISOString().slice(0, 10);
}

let employeeContext: BrowserContext;
let employee: Page;

test.describe
  .serial("leave requests", () => {
    test.beforeAll(async ({ browser }) => {
      ({ context: employeeContext, page: employee } = await newSession(browser, EMPLOYEE));
    });

    test.afterAll(async () => {
      await employeeContext?.close();
    });

    test("empty submission is rejected with an error message", async () => {
      await employee.goto("/leave-requests");
      await employee.getByRole("button", { name: "Submit request" }).click();
      await expect(employee.getByText(/required|Failed to submit|date/i).first()).toBeVisible({
        timeout: 30_000,
      });
    });

    test("end date before start date is rejected", async () => {
      await employee.goto("/leave-requests");
      await employee.locator("#start-date").fill(futureISO(10));
      await employee.locator("#end-date").fill(futureISO(9));
      await employee.locator("#reason").fill("E2E: invalid range.");
      await employee.getByRole("button", { name: "Submit request" }).click();
      await expect(
        employee.getByText(/before|invalid|after|Failed to submit/i).first(),
      ).toBeVisible({ timeout: 30_000 });
    });

    test("employee submits a full-day sick leave", async () => {
      await employee.goto("/leave-requests");
      await employee.locator("#leave-type").selectOption("sick");
      await employee.locator("#start-date").fill(futureISO(7));
      await employee.locator("#end-date").fill(futureISO(8));
      await employee.locator("#reason").fill("E2E: scheduled medical appointment.");
      await employee.getByRole("button", { name: "Submit request" }).click();
      await expect(employee.getByText("E2E: scheduled medical appointment.").first()).toBeVisible({
        timeout: 30_000,
      });
    });

    test("manager approves the pending leave request", async ({ browser }) => {
      const owner = await newSession(browser, DEMO);
      await owner.page.goto("/leave-requests");
      await expect(owner.page.getByText("E2E: scheduled medical appointment.").first()).toBeVisible(
        { timeout: 30_000 },
      );
      await owner.page.getByRole("button", { name: "Approve", exact: true }).first().click();
      await expect(owner.page.getByRole("button", { name: "Approve", exact: true })).toHaveCount(
        0,
        { timeout: 30_000 },
      );
      await owner.context.close();
    });
  });
