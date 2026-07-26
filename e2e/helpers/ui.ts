import type { Browser, BrowserContext, Page } from "@playwright/test";

type Account = { email: string; password: string };

// Supabase rotates refresh tokens on every sync/refresh, so a saved storageState
// dies as soon as any other context refreshes the same session family. Each spec
// file therefore logs in once and keeps a live context instead of reusing state.
export async function loginAs(page: Page, account: Account) {
  await page.goto("/login");
  await page.locator("#email").fill(account.email);
  await page.locator("#password").fill(account.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 60_000 });
}

export async function newSession(
  browser: Browser,
  account: Account,
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await loginAs(page, account);
  return { context, page };
}
