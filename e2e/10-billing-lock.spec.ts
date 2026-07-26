import { expect, test } from "@playwright/test";
import { DEMO, EMPLOYEE, readShared, setSubscription } from "./helpers/db";
import { newSession } from "./helpers/ui";

// Verifies the subscription paywall end-to-end for both roles, then re-activates
// so the demo workspace is left in a usable state after the run.
test.describe
  .serial("billing paywall lock/unlock", () => {
    test("expired subscription locks members and pins the owner to billing", async ({
      browser,
    }) => {
      const { orgId } = readShared();
      expect(orgId, "orgId must be produced by 04-create-org").toBeTruthy();
      await setSubscription(orgId, "inactive");

      // Employee sees the full-screen lock card, not app data
      const employee = await newSession(browser, EMPLOYEE);
      await employee.page.goto("/employee-dashboard");
      await expect(employee.page.getByText("Subscription required")).toBeVisible({
        timeout: 45_000,
      });
      await expect(
        employee.page.getByText(
          /waiting for the organization owner to complete the subscription payment/i,
        ),
      ).toBeVisible();

      // Employee's feature APIs are blocked server-side too
      const apiResponse = await employee.page.request.get("/api/tasks");
      expect(apiResponse.status()).toBe(402);
      await employee.context.close();

      // Owner is redirected to billing
      const owner = await newSession(browser, DEMO);
      await owner.page.goto("/taskboard");
      await expect(owner.page).toHaveURL(/\/billing/, { timeout: 45_000 });
      await owner.context.close();
    });

    test("re-activation restores access for everyone", async ({ browser }) => {
      const { orgId } = readShared();
      await setSubscription(orgId, "active");

      const employee = await newSession(browser, EMPLOYEE);
      await employee.page.goto("/employee-dashboard");
      await expect(employee.page).toHaveURL(/\/employee-dashboard/, { timeout: 45_000 });
      await expect(employee.page.getByText("Subscription required")).toBeHidden();
      const apiResponse = await employee.page.request.get("/api/tasks");
      expect(apiResponse.status()).toBe(200);
      await employee.context.close();
    });
  });
