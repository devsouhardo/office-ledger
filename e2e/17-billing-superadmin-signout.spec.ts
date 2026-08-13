import { expect, test } from "@playwright/test";
import {
  DEMO,
  EMPLOYEE,
  ORG_NAME,
  getMembershipId,
  readShared,
  SUPERADMIN,
  setSubscription,
} from "./helpers/db";
import { newSession } from "./helpers/ui";

test.describe
  .serial("billing checkout, superadmin console, sign out", () => {
    test("owner can start an SSLCommerz checkout while unpaid", async ({ browser }) => {
      const { orgId } = readShared();
      await setSubscription(orgId, "inactive");

      const owner = await newSession(browser, DEMO);
      await owner.page.goto("/billing");
      await expect(owner.page.locator("#billing-plan")).toBeVisible({ timeout: 45_000 });
      await expect(owner.page.getByText("Pay with Easy Checkout")).toBeVisible();

      // Hosted checkout endpoint returns a real sandbox gateway URL
      const response = await owner.page.request.post("/api/billing/checkout", {
        data: { planCode: "workspace_monthly" },
      });
      expect(response.status()).toBe(200);
      const body = await response.json();
      expect(body.status).toBe("success");
      expect(String(body.data)).toContain("sslcommerz");

      // Restore the demo subscription; checkout UI disappears when active
      await setSubscription(orgId, "active");
      await owner.page.goto("/billing");
      await expect(owner.page.getByText("Pay with Easy Checkout")).toBeHidden({ timeout: 30_000 });
      await owner.context.close();
    });

    test("non-owners are turned away from billing", async ({ browser }) => {
      const employee = await newSession(browser, EMPLOYEE);
      await employee.page.goto("/billing");
      await expect(employee.page).toHaveURL(/\/employee-dashboard/, { timeout: 45_000 });
      await employee.context.close();
    });

    test("superadmin login rejects bad credentials and accepts real ones", async ({ page }) => {
      test.skip(!SUPERADMIN.password || !SUPERADMIN.accessKey, "superadmin env not configured");

      await page.goto("/superadmin/login");
      await page.locator("#superadmin-official-mail").fill(SUPERADMIN.mail);
      await page.locator("#superadmin-password").fill("wrong-password");
      await page.locator("#superadmin-access-key").fill("wrong-key");
      await page.getByRole("button", { name: "Enter platform console" }).click();
      await expect(page.getByText(/Invalid superadmin/)).toBeVisible({ timeout: 30_000 });

      await page.locator("#superadmin-password").fill(SUPERADMIN.password);
      await page.locator("#superadmin-access-key").fill(SUPERADMIN.accessKey);
      await page.getByRole("button", { name: "Enter platform console" }).click();
      await expect(page).not.toHaveURL(/\/superadmin\/login/, { timeout: 45_000 });

      // Directory finds the demo org, detail page shows platform controls
      await page.goto("/superadmin/organizations");
      await page.getByPlaceholder("Search organization or billing email").fill(ORG_NAME);
      await page.getByRole("button", { name: "Search", exact: true }).click();
      await expect(page.getByText(ORG_NAME).first()).toBeVisible({ timeout: 30_000 });

      const { orgId } = readShared();
      await page.goto(`/superadmin/organizations/${orgId}`);
      await expect(page.getByRole("button", { name: "Comp 1 month" })).toBeVisible({
        timeout: 45_000,
      });
      await expect(page.getByRole("button", { name: "Purge organization" })).toBeVisible();

      // Billing action API works with the superadmin cookie and requires a reason
      const noReason = await page.request.post("/api/superadmin/billing/actions", {
        data: { organizationId: orgId, action: "comp_month", reason: "" },
      });
      expect(noReason.status()).toBe(400);
      const comp = await page.request.post("/api/superadmin/billing/actions", {
        data: { organizationId: orgId, action: "comp_month", reason: "E2E: comp demo workspace" },
      });
      expect(comp.status()).toBe(200);

      // Members API works with the superadmin cookie
      const membersOk = await page.request.get(
        `/api/superadmin/organizations/${orgId}/members?page=1&pageSize=20`,
      );
      expect(membersOk.status()).toBe(200);
      const membersBody = await membersOk.json();
      expect(Array.isArray(membersBody.members)).toBe(true);
      expect(membersBody.pagination).toBeTruthy();
      expect(membersBody.organization?.id).toBe(orgId);

      // Members tile navigates to the dedicated roster page
      await page.getByRole("link", { name: /View .+ members/ }).click();
      await expect(page).toHaveURL(new RegExp(`/superadmin/organizations/${orgId}/members`), {
        timeout: 30_000,
      });
      await expect(page.getByRole("heading", { name: "Members" })).toBeVisible({
        timeout: 30_000,
      });

      // Member detail GET is org-scoped; PATCH updates allowed fields only
      const membershipId = await getMembershipId(EMPLOYEE.email);
      const memberDetail = await page.request.get(
        `/api/superadmin/organizations/${orgId}/members/${membershipId}`,
      );
      expect(memberDetail.status()).toBe(200);
      const detailBody = await memberDetail.json();
      expect(detailBody.member?.id).toBe(membershipId);
      expect(detailBody.organization?.id).toBe(orgId);

      const wrongMembership = await page.request.get(
        `/api/superadmin/organizations/${orgId}/members/00000000-0000-4000-8000-000000000099`,
      );
      expect(wrongMembership.status()).toBe(404);

      const previousDepartment = String(detailBody.member?.department ?? "");
      const nextDepartment =
        previousDepartment === "E2E Superadmin Dept" ? "E2E Superadmin Dept 2" : "E2E Superadmin Dept";
      const patchOk = await page.request.patch(
        `/api/superadmin/organizations/${orgId}/members/${membershipId}`,
        {
          data: {
            department: nextDepartment,
            email: "should-not-change@example.com",
            role: "manager",
            status: "deactivated",
          },
        },
      );
      expect(patchOk.status()).toBe(200);
      const patched = await patchOk.json();
      expect(patched.member?.department).toBe(nextDepartment);
      expect(patched.member?.email).toBe(detailBody.member.email);
      expect(patched.member?.role).toBe(detailBody.member.role);
      expect(patched.member?.status).toBe(detailBody.member.status);

      // Soft UI: Eye opens the view dialog
      const viewButton = page.getByRole("button", { name: new RegExp(`View ${EMPLOYEE.name}`) }).first();
      await expect(viewButton).toBeVisible({ timeout: 30_000 });
      await viewButton.click();
      await expect(page.getByRole("heading", { name: "View profile" })).toBeVisible({
        timeout: 15_000,
      });
      await page.getByRole("button", { name: "Close" }).click();
    });

    test("superadmin APIs reject requests without the superadmin cookie", async ({ browser }) => {
      const context = await browser.newContext();
      const { orgId } = readShared();
      const membershipId = await getMembershipId(EMPLOYEE.email);
      const response = await context.request.get(
        "http://localhost:3000/api/superadmin/organizations",
      );
      expect([401, 403]).toContain(response.status());

      const membersUnauthorized = await context.request.get(
        `http://localhost:3000/api/superadmin/organizations/${orgId}/members`,
      );
      expect(membersUnauthorized.status()).toBe(403);

      const memberDetailUnauthorized = await context.request.get(
        `http://localhost:3000/api/superadmin/organizations/${orgId}/members/${membershipId}`,
      );
      expect(memberDetailUnauthorized.status()).toBe(403);

      const memberPatchUnauthorized = await context.request.patch(
        `http://localhost:3000/api/superadmin/organizations/${orgId}/members/${membershipId}`,
        { data: { department: "Should Fail" } },
      );
      expect(memberPatchUnauthorized.status()).toBe(403);
      await context.close();
    });

    test("sign out returns the user to the login page", async ({ browser }) => {
      const employee = await newSession(browser, EMPLOYEE);
      await employee.page.goto("/employee-dashboard");
      await employee.page.getByTitle("Sign out").click();
      await expect(employee.page).toHaveURL(/\/login/, { timeout: 45_000 });
      // Session really is gone — protected pages bounce back to login
      await employee.page.goto("/taskboard");
      await expect(employee.page).toHaveURL(/\/login/, { timeout: 45_000 });
      await employee.context.close();
    });
  });
