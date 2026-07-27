import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { DEMO, EMPLOYEE, ORG_NAME, readShared, seedEmployee } from "./helpers/db";
import { newSession } from "./helpers/ui";

let employeeContext: BrowserContext;
let employeePage: Page;

test.describe
  .serial("employee joins with invite code + owner approval", () => {
    test.beforeAll(async ({ browser }) => {
      await seedEmployee();
      ({ context: employeeContext, page: employeePage } = await newSession(browser, EMPLOYEE));
    });

    test.afterAll(async () => {
      await employeeContext?.close();
    });

    test("account without a phone must complete its profile first", async () => {
      // Seeded like an OAuth signup: auth user exists, no app profile yet
      await employeePage.goto("/taskboard");
      await expect(employeePage).toHaveURL(/\/complete-profile/, { timeout: 45_000 });

      // Empty phone is blocked client-side
      await employeePage.locator("#phone").fill("");
      await employeePage.getByRole("button", { name: "Continue" }).click();
      await expect(employeePage.locator("#phone")).toHaveJSProperty("validity.valueMissing", true);

      await employeePage.locator("#fullName").fill(EMPLOYEE.name);
      await employeePage.locator("#phone").fill(EMPLOYEE.phone);
      await employeePage.getByRole("button", { name: "Continue" }).click();
      await expect(employeePage).toHaveURL(/\/setup-office/, { timeout: 45_000 });
    });

    test("employee without membership is held at setup-office", async () => {
      await employeePage.goto("/taskboard");
      await expect(employeePage).toHaveURL(/\/setup-office/, { timeout: 45_000 });
    });

    test("invite code validation: short and unknown codes fail", async () => {
      await employeePage.goto("/setup-office");
      await employeePage.getByRole("button", { name: "Join with code" }).click();

      await employeePage.locator("#invite-code").fill("AB");
      await employeePage.getByRole("button", { name: "Preview organization" }).click();
      await expect(employeePage.getByText("Enter a valid 6-character invite code.")).toBeVisible();

      await employeePage.locator("#invite-code").fill("ZZZZZ2");
      await employeePage.getByRole("button", { name: "Preview organization" }).click();
      await expect(employeePage.getByText(/No organization found|Could not preview/i)).toBeVisible({
        timeout: 20_000,
      });

      // The lookup used to be `ilike`, so six LIKE wildcards matched the first active
      // workspace and leaked its name + address (and a prefix walk reached any target).
      await employeePage.locator("#invite-code").fill("______");
      await employeePage.getByRole("button", { name: "Preview organization" }).click();
      await expect(employeePage.getByText(/No organization found|Could not preview/i)).toBeVisible({
        timeout: 20_000,
      });
      await expect(employeePage.getByText(ORG_NAME)).toBeHidden();
    });

    test("valid code previews the org and creates a pending join request", async () => {
      const { inviteCode } = readShared();
      expect(inviteCode, "invite code must be produced by 04-create-org").toBeTruthy();

      await employeePage.goto("/setup-office");
      await employeePage.getByRole("button", { name: "Join with code" }).click();
      await employeePage.locator("#invite-code").fill(inviteCode);
      await employeePage.getByRole("button", { name: "Preview organization" }).click();
      await expect(employeePage.getByText(ORG_NAME).first()).toBeVisible({ timeout: 20_000 });

      await employeePage.locator("#empId").fill("EMP001");
      await employeePage.locator("#dept").fill("Engineering");
      await employeePage.locator("#desig").fill("QA Engineer");
      await employeePage.getByRole("button", { name: "Request to join" }).click();
      await expect(employeePage.getByText(/waiting for manager approval/i).first()).toBeVisible({
        timeout: 30_000,
      });
    });

    test("owner approves the join request from the inbox", async ({ browser }) => {
      const owner = await newSession(browser, DEMO);
      await owner.page.goto("/inbox");
      await expect(owner.page.getByText(EMPLOYEE.name).first()).toBeVisible({ timeout: 30_000 });
      await owner.page.getByRole("button", { name: "Approve", exact: true }).first().click();
      await expect(owner.page.getByText(EMPLOYEE.name)).toHaveCount(0, { timeout: 30_000 });
      await owner.context.close();
    });

    test("approved employee reaches the employee dashboard", async () => {
      await employeePage.goto("/employee-dashboard");
      await expect(employeePage).toHaveURL(/\/employee-dashboard/, { timeout: 45_000 });
    });
  });
