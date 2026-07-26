import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { DEMO, EMPLOYEE } from "./helpers/db";
import { newSession } from "./helpers/ui";

function daysAgoISO(days: number) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

let ownerContext: BrowserContext;
let owner: Page;

test.describe
  .serial("manager pages: EOD, tracker, performance, employees, settings, audit", () => {
    test.beforeAll(async ({ browser }) => {
      ({ context: ownerContext, page: owner } = await newSession(browser, DEMO));
    });

    test.afterAll(async () => {
      await ownerContext?.close();
    });

    test("EOD summary renders and the manager note saves (when not locked)", async () => {
      await owner.goto("/eod-summary");
      await expect(owner.locator("#eod-date")).toBeVisible({ timeout: 30_000 });
      const saveButton = owner.getByRole("button", { name: "Save note" });
      if (await saveButton.isVisible().catch(() => false)) {
        await owner.getByPlaceholder("Optional manager note").fill("E2E manager note.");
        await saveButton.click();
        await expect(saveButton).toBeEnabled({ timeout: 30_000 });
      } else {
        await expect(owner.getByText("Locked snapshot")).toBeVisible();
      }
    });

    test("attendance tracker lists the employee", async () => {
      await owner.goto("/attendance-tracker");
      await expect(owner.getByText(EMPLOYEE.name).first()).toBeVisible({ timeout: 30_000 });
    });

    test("performance index shows the ranking for a timeline", async () => {
      await owner.goto("/performance-index");
      // The page prefills a default month timeline and normalizes ranges client-side
      await owner.locator("#perf-start").fill(daysAgoISO(7));
      await owner.locator("#perf-end").fill(daysAgoISO(0));
      await owner.getByRole("button", { name: "View ranking" }).click();
      await expect(owner.getByText(EMPLOYEE.name).first()).toBeVisible({ timeout: 30_000 });
    });

    test("employees list: filters render, row opens the member profile, edit saves", async () => {
      await owner.goto("/employees");
      await expect(owner.getByText(EMPLOYEE.name).first()).toBeVisible({ timeout: 30_000 });
      await owner.getByText(EMPLOYEE.name).first().click();
      await expect(owner).toHaveURL(/\/(people|employees)\//, { timeout: 30_000 });

      await owner.getByRole("button", { name: "Edit company details" }).click();
      await owner.locator("#ep-dept").fill("Quality Assurance");
      await owner.getByRole("button", { name: "Save details" }).click();
      await expect(owner.getByText("Quality Assurance").first()).toBeVisible({ timeout: 30_000 });
    });

    test("owner can promote to manager and demote back", async () => {
      await owner.getByRole("button", { name: "Promote to Manager" }).click();
      await expect(owner.getByRole("button", { name: "Demote to Employee" })).toBeVisible({
        timeout: 30_000,
      });
      await owner.getByRole("button", { name: "Demote to Employee" }).click();
      await expect(owner.getByRole("button", { name: "Promote to Manager" })).toBeVisible({
        timeout: 30_000,
      });
    });

    test("the last active owner cannot be deactivated (API guard)", async () => {
      const current = await ownerContext.request.get(
        "http://localhost:3000/api/memberships/current",
      );
      const { membership } = await current.json();
      const response = await ownerContext.request.patch(
        `http://localhost:3000/api/memberships/${membership.id}`,
        {
          data: { action: "deactivate" },
        },
      );
      expect(response.status()).toBe(409);
    });

    test("settings: scheduled breaks and prayer times save and persist", async () => {
      await owner.goto("/settings");
      // Edit stays disabled until the real settings hydrate (prevents clobbering them)
      const editButton = owner.getByRole("button", { name: "Edit", exact: true });
      await expect(editButton).toBeEnabled({ timeout: 30_000 });
      await editButton.click();
      await owner.getByRole("tab", { name: "Schedule" }).click();

      await owner.getByRole("button", { name: "Add prayer time" }).click();
      await owner.getByRole("button", { name: "Add break" }).click();
      await owner.getByRole("button", { name: "Save changes" }).click();
      await expect(owner.getByText("Saved successfully")).toBeVisible({ timeout: 30_000 });

      // Persisted after reload (row labels only render when entries exist)
      await owner.goto("/settings");
      await owner.getByRole("tab", { name: "Schedule" }).click();
      await expect(owner.getByText("Prayer name").first()).toBeVisible({ timeout: 30_000 });

      // Clean up: remove the rows again
      await expect(editButton).toBeEnabled({ timeout: 30_000 });
      await editButton.click();
      const removeButtons = owner.getByRole("button", { name: "Remove break" });
      while ((await removeButtons.count()) > 0) {
        await removeButtons.first().click();
      }
      await owner.getByRole("button", { name: "Save changes" }).click();
      await expect(owner.getByText("Saved successfully")).toBeVisible({ timeout: 30_000 });
    });

    test("audit tab shows platform activity for the owner", async () => {
      await owner.goto("/settings");
      await owner.getByRole("tab", { name: "Audit" }).click();
      await expect(
        owner.getByText(/No audit entries yet|task|organization|membership/i).first(),
      ).toBeVisible({
        timeout: 30_000,
      });
    });
  });
