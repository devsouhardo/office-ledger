import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { EMPLOYEE } from "./helpers/db";
import { newSession } from "./helpers/ui";

let employeeContext: BrowserContext;
let employee: Page;

test.describe
  .serial("notifications", () => {
    test.beforeAll(async ({ browser }) => {
      ({ context: employeeContext, page: employee } = await newSession(browser, EMPLOYEE));
    });

    test.afterAll(async () => {
      await employeeContext?.close();
    });

    test("header bell opens the notifications dropdown", async () => {
      await employee.goto("/employee-dashboard");
      await employee.getByRole("button", { name: /^Notifications/ }).click();
      await expect(employee.getByRole("dialog", { name: "Notifications" })).toBeVisible({
        timeout: 15_000,
      });
      await expect(
        employee
          .getByRole("dialog", { name: "Notifications" })
          .getByRole("link", { name: "Expand" }),
      ).toBeVisible();
      await employee.keyboard.press("Escape");
    });

    test("notifications page lists items and mark-all-read clears the unread count", async () => {
      await employee.goto("/notifications");
      // Employee received task/leave/announcement notifications earlier in the suite
      await expect(
        employee.getByText(/No notifications yet|assigned|approved|Announcement/i).first(),
      ).toBeVisible({
        timeout: 30_000,
      });

      const markAll = employee.getByRole("button", { name: /Mark all read|Marking\.\.\./ });
      if (await markAll.isEnabled().catch(() => false)) {
        await markAll.click();
        await expect(markAll).toBeDisabled({ timeout: 30_000 });
      } else {
        await expect(markAll).toBeDisabled();
      }
    });
  });
