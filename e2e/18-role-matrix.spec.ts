import { type APIRequestContext, type BrowserContext, expect, test } from "@playwright/test";
import { DEMO, EMPLOYEE, getMembershipId, saveShared } from "./helpers/db";
import { newSession } from "./helpers/ui";

// API-level access matrix for every workspace role. UI gating is covered by the
// page specs; this pins the server-side authorization for each role so a regressed
// guard fails loudly even if the UI still hides the button.
let ownerContext: BrowserContext;
let ownerApi: APIRequestContext;
let employeeContext: BrowserContext;
let employeeApi: APIRequestContext;
let employeeMembershipId: string;

const FORBIDDEN = [401, 403];

test.describe
  .serial("role access matrix (API authorization)", () => {
    test.beforeAll(async ({ browser }) => {
      const owner = await newSession(browser, DEMO);
      ownerContext = owner.context;
      ownerApi = owner.context.request;
      const employee = await newSession(browser, EMPLOYEE);
      employeeContext = employee.context;
      employeeApi = employee.context.request;
      employeeMembershipId = await getMembershipId(EMPLOYEE.email);
    });

    test.afterAll(async () => {
      await ownerContext?.close();
      await employeeContext?.close();
    });

    test("employee: can read/self-serve, cannot manage", async () => {
      // Allowed
      expect((await employeeApi.get("/api/tasks")).status()).toBe(200);
      expect((await employeeApi.get("/api/leave-requests")).status()).toBe(200);
      expect((await employeeApi.get("/api/notifications")).status()).toBe(200);

      // Manager-only surface
      expect(
        (
          await employeeApi.post("/api/tasks", { data: { title: "x", deadline: "2027-01-01" } })
        ).status(),
      ).toBe(403);
      expect(FORBIDDEN).toContain(
        (await employeeApi.post("/api/notices", { data: { title: "x", content: "y" } })).status(),
      );
      expect(FORBIDDEN).toContain((await employeeApi.get("/api/manager/inbox")).status());
      expect(FORBIDDEN).toContain((await employeeApi.get("/api/manager/masterchart")).status());
      expect(FORBIDDEN).toContain((await employeeApi.get("/api/manager/daily-tracker")).status());
      expect(FORBIDDEN).toContain(
        (await employeeApi.post("/api/office-holidays", { data: { date: "2027-01-01" } })).status(),
      );
      expect(FORBIDDEN).toContain(
        (
          await employeeApi.patch(`/api/memberships/${employeeMembershipId}`, {
            data: { action: "promote" },
          })
        ).status(),
      );

      // Owner-only surface
      expect(FORBIDDEN).toContain((await employeeApi.get("/api/audit-log")).status());
      expect(FORBIDDEN).toContain(
        (await employeeApi.post("/api/workspaces/current/refresh-invite-code")).status(),
      );
      expect(FORBIDDEN).toContain(
        (
          await employeeApi.patch("/api/workspaces/current", { data: { officeStartTime: "00:00" } })
        ).status(),
      );
      expect(FORBIDDEN).toContain(
        (
          await employeeApi.post("/api/billing/checkout", {
            data: { planCode: "workspace_monthly" },
          })
        ).status(),
      );
    });

    test("non-owner manager: workspace management yes, owner controls no", async () => {
      const promote = await ownerApi.patch(`/api/memberships/${employeeMembershipId}`, {
        data: { action: "promote" },
      });
      expect(promote.status()).toBe(200);

      try {
        // Manager powers now work for the promoted account
        const createTask = await employeeApi.post("/api/tasks", {
          data: { title: "E2E role-matrix task", deadline: "2027-01-01" },
        });
        expect(createTask.status()).toBe(201);
        const { task } = await createTask.json();
        expect((await employeeApi.delete(`/api/tasks/${task.id}`)).status()).toBe(200);

        expect((await employeeApi.get("/api/manager/inbox")).status()).toBe(200);
        expect((await employeeApi.get("/api/manager/masterchart")).status()).toBe(200);

        const notice = await employeeApi.post("/api/notices", {
          data: { title: "E2E role-matrix notice", content: "temp", audience: "all" },
        });
        expect([200, 201]).toContain(notice.status());
        const noticeBody = await notice.json();
        const noticeId = noticeBody.notice?.id ?? noticeBody.announcement?.id;
        if (noticeId)
          expect((await employeeApi.delete(`/api/notices/${noticeId}`)).status()).toBe(200);

        // Owner-only controls stay closed to plain managers
        expect(FORBIDDEN).toContain((await employeeApi.get("/api/audit-log")).status());
        expect(FORBIDDEN).toContain(
          (await employeeApi.post("/api/workspaces/current/refresh-invite-code")).status(),
        );
        expect(FORBIDDEN).toContain(
          (
            await employeeApi.patch(`/api/memberships/${employeeMembershipId}`, {
              data: { action: "grant_owner" },
            })
          ).status(),
        );
        expect(FORBIDDEN).toContain(
          (
            await employeeApi.post("/api/billing/checkout", {
              data: { planCode: "workspace_monthly" },
            })
          ).status(),
        );
      } finally {
        // Always restore the employee role, even if an assertion above fails
        const demote = await ownerApi.patch(`/api/memberships/${employeeMembershipId}`, {
          data: { action: "demote" },
        });
        expect(demote.status()).toBe(200);
      }

      // Demotion took effect
      expect(
        (
          await employeeApi.post("/api/tasks", { data: { title: "x", deadline: "2027-01-01" } })
        ).status(),
      ).toBe(403);
    });

    test("owner: owner controls work", async () => {
      expect((await ownerApi.get("/api/audit-log")).status()).toBe(200);
      expect(
        (
          await ownerApi.patch("/api/workspaces/current", { data: { officeStartTime: "00:00" } })
        ).status(),
      ).toBe(200);

      const refresh = await ownerApi.post("/api/workspaces/current/refresh-invite-code");
      expect(refresh.status()).toBe(200);
      const { inviteCode } = await refresh.json();
      expect(inviteCode).toMatch(/^[A-Z0-9]{6}$/);
      saveShared({ inviteCode });
    });

    test("superadmin boundary: workspace roles cannot reach platform APIs", async () => {
      expect(FORBIDDEN).toContain((await ownerApi.get("/api/superadmin/organizations")).status());
      expect(FORBIDDEN).toContain(
        (await employeeApi.get("/api/superadmin/organizations")).status(),
      );
      expect(FORBIDDEN).toContain(
        (await ownerApi.post("/api/superadmin/billing/actions", { data: {} })).status(),
      );
    });
  });
