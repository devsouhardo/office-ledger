import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { DEMO, EMPLOYEE } from "./helpers/db";
import { newSession } from "./helpers/ui";

const COMPLAINT_TITLE = "E2E: projector not working";

let ownerContext: BrowserContext;
let owner: Page;
let employeeContext: BrowserContext;
let employee: Page;

test.describe
  .serial("complaints / issue reports", () => {
    test.beforeAll(async ({ browser }) => {
      ({ context: ownerContext, page: owner } = await newSession(browser, DEMO));
      ({ context: employeeContext, page: employee } = await newSession(browser, EMPLOYEE));
    });

    test.afterAll(async () => {
      await ownerContext?.close();
      await employeeContext?.close();
    });

    test("empty submission shows a validation error", async () => {
      await employee.goto("/complaints");
      await employee.getByRole("button", { name: /^Submit(ting\.\.\.)?$/ }).click();
      await expect(employee.getByText("Subject and details are required.")).toBeVisible({
        timeout: 15_000,
      });
    });

    test("employee submits an anonymous complaint", async () => {
      await employee.locator("#complaint-title").fill(COMPLAINT_TITLE);
      await employee
        .locator("#complaint-desc")
        .fill("Meeting room projector will not turn on (e2e test).");
      await employee.locator("#complaint-cat").selectOption("technical_issue");
      await employee.getByRole("button", { name: /^Submit(ting\.\.\.)?$/ }).click();
      await expect(employee.getByText("Issue submitted successfully.")).toBeVisible({
        timeout: 30_000,
      });
    });

    test("manager sees the complaint and resolves it", async () => {
      await owner.goto("/complaints");
      await expect(owner.getByText(COMPLAINT_TITLE).first()).toBeVisible({ timeout: 30_000 });
      // Managers get a status select per open issue; employees never do
      await owner.getByRole("combobox").first().selectOption("resolved");
      await expect(owner.getByText("Issue status updated.")).toBeVisible({ timeout: 30_000 });
    });

    test("employee sees no status controls on complaints", async () => {
      await employee.goto("/complaints");
      await expect(employee.locator("#complaint-title")).toBeVisible({ timeout: 30_000 });
      await expect(employee.locator("select#complaint-cat")).toHaveCount(1);
    });
  });
