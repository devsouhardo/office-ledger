import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { DEMO, EMPLOYEE } from "./helpers/db";
import { newSession } from "./helpers/ui";

const ANNOUNCEMENT_TITLE = "E2E: office closed for maintenance";

let ownerContext: BrowserContext;
let owner: Page;
let employeeContext: BrowserContext;
let employee: Page;

test.describe
  .serial("announcements", () => {
    test.beforeAll(async ({ browser }) => {
      ({ context: ownerContext, page: owner } = await newSession(browser, DEMO));
      ({ context: employeeContext, page: employee } = await newSession(browser, EMPLOYEE));
    });

    test.afterAll(async () => {
      await ownerContext?.close();
      await employeeContext?.close();
    });

    test("empty publish is blocked by required fields", async () => {
      await owner.goto("/announcements");
      await owner.getByRole("button", { name: "Publish", exact: true }).first().click();
      await owner
        .getByRole("button", { name: /^Publish(ing\.\.\.)?$/ })
        .last()
        .click();
      await expect(owner.locator("#ann-title")).toHaveJSProperty("validity.valueMissing", true);
    });

    test("manager publishes an announcement", async () => {
      await owner.locator("#ann-title").fill(ANNOUNCEMENT_TITLE);
      await owner
        .locator("#ann-content")
        .fill("The office will be closed Friday afternoon (e2e test).");
      await owner.getByRole("button", { name: "Publish", exact: true }).last().click();
      await expect(owner.getByText(ANNOUNCEMENT_TITLE).first()).toBeVisible({ timeout: 30_000 });
    });

    test("employee sees the announcement but cannot publish or archive", async () => {
      await employee.goto("/announcements");
      await expect(employee.getByText(ANNOUNCEMENT_TITLE).first()).toBeVisible({ timeout: 30_000 });
      await expect(employee.getByRole("button", { name: "Publish", exact: true })).toHaveCount(0);
      await expect(employee.getByRole("button", { name: "Archive" })).toHaveCount(0);
    });

    test("manager archives the announcement", async () => {
      await owner.goto("/announcements");
      await owner.getByRole("button", { name: "Archive", exact: true }).first().click();
      await owner
        .getByRole("alertdialog")
        .getByRole("button", { name: "Archive", exact: true })
        .click();
      await expect(owner.getByText(/Archived \(\d+\)/)).toBeVisible({ timeout: 30_000 });
    });
  });
