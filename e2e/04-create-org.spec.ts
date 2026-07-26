import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import {
  DEMO,
  getDemoOrgId,
  getInviteCode,
  ORG_NAME,
  saveShared,
  setSubscription,
} from "./helpers/db";
import { newSession } from "./helpers/ui";

let context: BrowserContext;
let page: Page;

test.describe
  .serial("organization setup wizard → paywall → activation", () => {
    test.beforeAll(async ({ browser }) => {
      ({ context, page } = await newSession(browser, DEMO));
    });

    test.afterAll(async () => {
      await context?.close();
    });

    test("create wizard validates the company step", async () => {
      await page.goto("/setup-office");
      await page.getByRole("button", { name: "Create organization" }).first().click();

      // Empty company step cannot advance
      await page.getByRole("button", { name: "Next", exact: true }).click();
      await expect(page.getByText("Company name is required.")).toBeVisible();

      await page.locator("#c-name").fill(ORG_NAME);
      await page.locator("#c-email").fill("not-an-email");
      await page.getByRole("button", { name: "Next", exact: true }).click();
      await expect(page.getByText("Enter a valid billing email address.")).toBeVisible();

      await page.locator("#c-email").fill("billing@demo-corp.example");
      await page.getByRole("button", { name: "Next", exact: true }).click();
      await expect(page.getByText("Office address is required.")).toBeVisible();
    });

    test("owner completes the 5-step wizard and lands on billing", async () => {
      await page.goto("/setup-office");
      await page.getByRole("button", { name: "Create organization" }).first().click();

      // Step 0 — Company
      await page.locator("#c-name").fill(ORG_NAME);
      await page.locator("#c-email").fill("billing@demo-corp.example");
      await page.locator("#c-addr").fill("House 1, Road 1, Dhaka");
      await page.getByRole("button", { name: "Next", exact: true }).click();

      // Step 1 — Attendance: full-day window + no weekend so later specs are
      // independent of wall-clock time and day of week
      await page.locator("#att-start").fill("00:00");
      await page.locator("#att-end").fill("23:59");
      for (const day of ["Fri", "Sat"]) {
        await page.getByRole("button", { name: day, exact: true }).click();
      }
      await page.getByRole("button", { name: "Next", exact: true }).click();

      // Step 2 — Remote, Step 3 — Leave: defaults
      await page.getByRole("button", { name: "Next", exact: true }).click();
      await page.getByRole("button", { name: "Next", exact: true }).click();

      // Step 4 — Review
      await expect(page.getByText(ORG_NAME).first()).toBeVisible();
      await page.getByRole("button", { name: "Create organization" }).last().click();

      // A brand-new org has no subscription — owner is dropped straight onto billing
      await expect(page).toHaveURL(/\/billing\?required=1/, { timeout: 45_000 });
    });

    test("unpaid org: feature APIs return 402 and owner is pinned to billing", async () => {
      const response = await page.request.get("/api/tasks");
      expect(response.status()).toBe(402);

      await page.goto("/taskboard");
      await expect(page).toHaveURL(/\/billing/, { timeout: 45_000 });
    });

    test("activating a subscription unlocks the workspace", async () => {
      const orgId = await getDemoOrgId();
      await setSubscription(orgId, "active");
      const inviteCode = await getInviteCode(orgId);
      saveShared({ orgId, inviteCode });

      await page.goto("/manager-dashboard");
      await expect(page).toHaveURL(/\/manager-dashboard/, { timeout: 45_000 });

      // Invite code card is visible to the owner on the dashboard
      await expect(page.getByText(inviteCode)).toBeVisible({ timeout: 30_000 });

      const tasks = await page.request.get("/api/tasks");
      expect(tasks.status()).toBe(200);
    });
  });
