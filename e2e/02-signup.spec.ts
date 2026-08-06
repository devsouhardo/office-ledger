import { expect, type Page, test } from "@playwright/test";
import { DEMO, forceSignupOtp, KNOWN_OTP } from "./helpers/db";

async function fillDetails(page: Page, overrides: Partial<typeof DEMO> = {}) {
  const values = { ...DEMO, ...overrides };
  await page.locator("#name").fill(values.name);
  await page.locator("#email").fill(values.email);
  await page.locator("#phone").fill(values.phone);
  await page.locator("#password").fill(values.password);
}

test.describe
  .serial("signup — validation, OTP, happy path", () => {
    test("empty form is blocked by required-field validation", async ({ page }) => {
      await page.goto("/register");
      await page.getByRole("button", { name: "Send verification code" }).click();
      // HTML5 validation keeps us on the details step, nothing submitted
      await expect(page.locator("#name")).toHaveJSProperty("validity.valueMissing", true);
      await expect(page.locator("#otp")).toHaveCount(0);
    });

    test("half-filled form (missing phone) is rejected by the server", async ({ page }) => {
      await page.goto("/register");
      await fillDetails(page, { phone: "" });
      await page.locator("#phone").fill("");
      await page.getByRole("button", { name: "Send verification code" }).click();
      await expect(
        page.getByText("Full name, email, phone, and a 6 character password are required."),
      ).toBeVisible();
    });

    test("too-short password is rejected", async ({ page }) => {
      await page.goto("/register");
      await fillDetails(page, { password: "11111" });
      await page.getByRole("button", { name: "Send verification code" }).click();
      await expect(
        page.getByText("Full name, email, phone, and a 6 character password are required."),
      ).toBeVisible();
    });

    test("malformed email (no dot in domain) is rejected", async ({ page }) => {
      await page.goto("/register");
      await fillDetails(page, { email: "demo@invalid" });
      await page.getByRole("button", { name: "Send verification code" }).click();
      await expect(page.getByText("Enter a valid email address.")).toBeVisible();
    });

    test("full signup: OTP step, wrong code, resend cooldown, then success", async ({ page }) => {
      await page.goto("/register");
      await fillDetails(page);
      await page.getByRole("button", { name: "Send verification code" }).click();

      // OTP step reached — details lock, code input appears
      await expect(page.getByText(/We sent a 6 digit verification code/)).toBeVisible({
        timeout: 30_000,
      });
      await expect(page.locator("#email")).toBeDisabled();
      await expect(page.getByRole("button", { name: /Resend in \d+s/ })).toBeDisabled();

      // Overwrite the pending OTP with a known code so the real verify path runs
      await forceSignupOtp(DEMO.email);

      // Wrong code first
      await page.locator("#otp").fill("000000");
      await page.getByRole("button", { name: "Verify and create account" }).click();
      await expect(page.getByText("Invalid verification code.")).toBeVisible();

      // Non-numeric input is stripped by the field
      await page.locator("#otp").fill("abc123");
      await expect(page.locator("#otp")).toHaveValue("123");

      // Correct code
      await page.locator("#otp").fill(KNOWN_OTP);
      await page.getByRole("button", { name: "Verify and create account" }).click();
      await expect(page).toHaveURL(/\/login\?registered=true/, { timeout: 30_000 });
      await expect(page.getByText("Account created. Sign in to continue.")).toBeVisible();
    });

    test("duplicate email gets the same non-enumerable OTP response", async ({ page }) => {
      await page.goto("/register");
      await fillDetails(page);
      await page.getByRole("button", { name: "Send verification code" }).click();
      await expect(page.getByText(/We sent a 6 digit verification code/)).toBeVisible({
        timeout: 30_000,
      });
      await expect(page.getByText(/account .* already exists/i)).toHaveCount(0);
      await expect(page.locator("#otp")).toBeVisible();
    });
  });
