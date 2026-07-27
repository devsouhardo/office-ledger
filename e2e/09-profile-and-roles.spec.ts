import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { DEMO, EMPLOYEE, readShared } from "./helpers/db";
import { newSession } from "./helpers/ui";

let ownerContext: BrowserContext;
let owner: Page;
let employeeContext: BrowserContext;
let employee: Page;

test.describe
  .serial("profile editing & role-based access control", () => {
    test.beforeAll(async ({ browser }) => {
      ({ context: ownerContext, page: owner } = await newSession(browser, DEMO));
      ({ context: employeeContext, page: employee } = await newSession(browser, EMPLOYEE));
    });

    test.afterAll(async () => {
      await ownerContext?.close();
      await employeeContext?.close();
    });

    test("employee edits their profile", async () => {
      await employee.goto("/my-profile");
      await employee.getByRole("button", { name: "Edit profile" }).click();
      await employee.locator("textarea").first().fill("E2E updated address, Dhaka");
      await employee.getByRole("button", { name: "Save changes" }).click();
      await expect(employee.getByText("E2E updated address, Dhaka").first()).toBeVisible({
        timeout: 30_000,
      });
    });

    test("editing only the phone leaves address and blood group intact", async () => {
      await employee.goto("/my-profile");
      await employee.getByRole("button", { name: "Edit profile" }).click();
      await employee.locator("select").first().selectOption("B+");
      await employee.getByRole("button", { name: "Save changes" }).click();
      await expect(employee.getByText("B+").first()).toBeVisible({ timeout: 30_000 });

      // The form used to PATCH every field on every save, so a phone-only edit sent
      // address:"" and bloodGroup:"" and the server wrote null over both.
      await employee.reload();
      await employee.getByRole("button", { name: "Edit profile" }).click();
      await employee.getByPlaceholder("Contact number").fill("01799999999");
      await employee.getByRole("button", { name: "Save changes" }).click();

      await employee.reload();
      await expect(employee.getByText("E2E updated address, Dhaka").first()).toBeVisible({
        timeout: 30_000,
      });
      await expect(employee.getByText("B+").first()).toBeVisible();
    });

    test("employee is blocked from manager-only pages", async () => {
      for (const route of [
        "/settings",
        "/inbox",
        "/eod-summary",
        "/attendance-tracker",
        "/employees",
      ]) {
        await employee.goto(route);
        await expect(employee, `${route} must bounce employees`).toHaveURL(/\/employee-dashboard/, {
          timeout: 45_000,
        });
      }
    });

    test("employee cannot call manager APIs directly", async () => {
      const response = await employeeContext.request.get("http://localhost:3000/api/manager/inbox");
      expect([401, 403]).toContain(response.status());
    });

    test("unknown task ids cannot be mutated (IDOR guard)", async () => {
      const response = await employeeContext.request.patch(
        "http://localhost:3000/api/tasks/00000000-0000-0000-0000-000000000000",
        { data: { status: "done" } },
      );
      expect([400, 403, 404]).toContain(response.status());
    });

    test("owner can open settings; superadmin APIs stay locked for owners", async () => {
      await owner.goto("/settings");
      await expect(owner).toHaveURL(/\/settings/, { timeout: 45_000 });

      const response = await ownerContext.request.get(
        "http://localhost:3000/api/superadmin/organizations",
      );
      expect([401, 403]).toContain(response.status());
    });

    test("invite code stays visible on the owner dashboard", async () => {
      const { inviteCode } = readShared();
      await owner.goto("/manager-dashboard");
      await expect(owner.getByText(inviteCode)).toBeVisible({ timeout: 30_000 });
    });
  });
