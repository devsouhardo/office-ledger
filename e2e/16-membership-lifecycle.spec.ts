import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { DEMO, EMPLOYEE2, readShared, seedEmployee } from "./helpers/db";
import { newSession } from "./helpers/ui";

let secondContext: BrowserContext;
let second: Page;

async function requestToJoin(page: Page, inviteCode: string) {
  await page.goto("/setup-office");
  const tryAnother = page.getByRole("button", { name: "Try another invite code" });
  const joinWithCode = page.getByRole("button", { name: "Join with code" });
  await expect(tryAnother.or(joinWithCode).first()).toBeVisible({ timeout: 30_000 });
  if (await tryAnother.isVisible().catch(() => false)) {
    await tryAnother.click();
  } else {
    await joinWithCode.click();
  }
  await page.locator("#invite-code").fill(inviteCode);
  await page.getByRole("button", { name: "Preview organization" }).click();
  await page.locator("#empId").fill("EMP002");
  await page.locator("#dept").fill("Support");
  await page.locator("#desig").fill("Support Agent");
  await page.getByRole("button", { name: "Request to join" }).click();
  await expect(page.getByText(/waiting for manager approval/i).first()).toBeVisible({
    timeout: 30_000,
  });
}

test.describe
  .serial("membership lifecycle: reject → re-apply → approve → deactivate", () => {
    test.beforeAll(async ({ browser }) => {
      await seedEmployee(EMPLOYEE2);
      ({ context: secondContext, page: second } = await newSession(browser, EMPLOYEE2));
    });

    test.afterAll(async () => {
      await secondContext?.close();
    });

    test("second employee requests to join", async () => {
      const { inviteCode } = readShared();
      expect(inviteCode).toBeTruthy();
      await requestToJoin(second, inviteCode);
    });

    test("owner rejects the join request from the inbox", async ({ browser }) => {
      const owner = await newSession(browser, DEMO);
      await owner.page.goto("/inbox");
      await expect(owner.page.getByText(EMPLOYEE2.name).first()).toBeVisible({ timeout: 30_000 });
      await owner.page.getByRole("button", { name: "Reject", exact: true }).first().click();
      await expect(owner.page.getByText(EMPLOYEE2.name)).toHaveCount(0, { timeout: 30_000 });
      await owner.context.close();
    });

    test("rejected member sees the rejected state and can re-apply", async () => {
      await second.goto("/setup-office");
      await expect(second.getByText("Request not approved")).toBeVisible({ timeout: 30_000 });
      await expect(second.getByText("Rejected").first()).toBeVisible();

      const { inviteCode } = readShared();
      await requestToJoin(second, inviteCode);
    });

    test("owner approves the second request", async ({ browser }) => {
      const owner = await newSession(browser, DEMO);
      await owner.page.goto("/inbox");
      await expect(owner.page.getByText(EMPLOYEE2.name).first()).toBeVisible({ timeout: 30_000 });
      await owner.page.getByRole("button", { name: "Approve", exact: true }).first().click();
      await expect(owner.page.getByText(EMPLOYEE2.name)).toHaveCount(0, { timeout: 30_000 });
      await owner.context.close();
    });

    test("approved member reaches the dashboard, then the owner deactivates them", async ({
      browser,
    }) => {
      await second.goto("/employee-dashboard");
      await expect(second).toHaveURL(/\/employee-dashboard/, { timeout: 45_000 });

      const owner = await newSession(browser, DEMO);
      await owner.page.goto("/employees");
      await expect(owner.page.getByText(EMPLOYEE2.name).first()).toBeVisible({ timeout: 30_000 });
      await owner.page.getByText(EMPLOYEE2.name).first().click();
      await expect(owner.page).toHaveURL(/\/(people|employees)\//, { timeout: 30_000 });
      await owner.page.getByRole("button", { name: "Deactivate", exact: true }).click();
      await expect(owner.page.getByRole("button", { name: "Deactivate", exact: true })).toBeHidden({
        timeout: 30_000,
      });
      await owner.context.close();
    });

    test("deactivated member is locked out of the workspace", async () => {
      await second.goto("/taskboard");
      await expect(second).toHaveURL(/\/setup-office/, { timeout: 45_000 });
      await expect(second.getByText("Access deactivated")).toBeVisible({ timeout: 30_000 });
    });
  });
