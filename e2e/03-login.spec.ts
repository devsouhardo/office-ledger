import { expect, test } from "@playwright/test";
import { DEMO } from "./helpers/db";

test.describe
  .serial("login", () => {
    test("wrong password shows an error and stays on /login", async ({ page }) => {
      await page.goto("/login");
      await page.locator("#email").fill(DEMO.email);
      await page.locator("#password").fill("wrong-password");
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page.getByRole("alert")).toBeVisible();
      await expect(page).toHaveURL(/\/login/);
    });

    test("unknown account shows an error", async ({ page }) => {
      await page.goto("/login");
      await page.locator("#email").fill("nobody.e2e.does.not.exist@mail.com");
      await page.locator("#password").fill("11111111");
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page.getByRole("alert")).toBeVisible();
    });

    test("empty submit is blocked client-side", async ({ page }) => {
      await page.goto("/login");
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page.locator("#email")).toHaveJSProperty("validity.valueMissing", true);
    });

    test("fresh user logs in, lands on setup-office, and /login redirects back into the app", async ({
      page,
    }) => {
      await page.goto("/login");
      await page.locator("#email").fill(DEMO.email);
      await page.locator("#password").fill(DEMO.password);
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page).toHaveURL(/\/setup-office/, { timeout: 45_000 });

      // Already-authenticated visits to /login bounce back into the app
      await page.goto("/login");
      await expect(page).not.toHaveURL(/\/login/);
    });
  });
