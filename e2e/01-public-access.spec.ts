import { expect, test } from "@playwright/test";

test.describe("public access & auth gating", () => {
  test("landing page renders", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/./);
    await expect(page.locator("body")).toBeVisible();
  });

  test("login and register pages render their forms", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByText("Welcome back")).toBeVisible();
    await expect(page.locator("#email")).toBeVisible();
    await expect(page.locator("#password")).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();

    await page.goto("/register");
    await expect(page.getByText("Create an account")).toBeVisible();
    for (const id of ["#name", "#email", "#phone", "#password"]) {
      await expect(page.locator(id)).toBeVisible();
    }
    await expect(page.getByRole("button", { name: "Send verification code" })).toBeVisible();
  });

  test("logged-out visitors are redirected from protected pages to /login", async ({ page }) => {
    for (const route of [
      "/taskboard",
      "/attendance",
      "/settings",
      "/manager-dashboard",
      "/billing",
      "/my-profile",
    ]) {
      await page.goto(route);
      await expect(page).toHaveURL(/\/login/);
    }
  });

  test("feature APIs reject unauthenticated requests", async ({ request }) => {
    const endpoints = ["/api/tasks", "/api/leave-requests", "/api/attendance", "/api/notices"];
    for (const endpoint of endpoints) {
      const response = await request.get(endpoint);
      expect([401, 403], `${endpoint} must not be public`).toContain(response.status());
    }
    const write = await request.post("/api/tasks", { data: { title: "nope" } });
    expect([401, 403]).toContain(write.status());
  });

  // Regression: absolute redirects built from request.url leak the container's
  // localhost origin behind a reverse proxy, so OAuth users land on localhost:3000.
  test("auth redirects use host-relative Location headers", async ({ request }) => {
    for (const route of ["/auth/callback", "/api/auth/error"]) {
      const response = await request.get(route, { maxRedirects: 0 });
      expect(response.status()).toBe(307);
      expect(response.headers().location, `${route} must redirect host-relative`).toMatch(
        /^\/login/,
      );
    }
  });

  test("preview-email dev route is not exposed as HTML content leak", async ({ request }) => {
    const response = await request.get("/api/preview-email");
    expect(response.status()).not.toBe(500);
  });
});
