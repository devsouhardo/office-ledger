// src/server/services/purge-auth-cleanup.ts
/** Post-purge auth.users cleanup with retry against deletion_cleanup_tasks. */

import {
  AUTH_CLEANUP_PROTECTING_STATUSES,
  shouldSkipAuthDeleteDueToCreatedOrgs,
} from "./purge-organization-rules.ts";

export type CleanupAuthTask = {
  id: string;
  resource_id: string | null;
  status: string;
  retry_count?: number | null;
  max_retries?: number | null;
  organization_id?: string | null;
};

export type CleanupAuthUsersResult = {
  completed: number;
  failed: number;
  exhausted: number;
  skipped: number;
  errors: string[];
};

export type PurgeAuthAdminClient = {
  from: (table: string) => any;
  auth: { admin: { deleteUser: (id: string) => Promise<{ error: { message: string } | null }> } };
};

function isRetryable(task: CleanupAuthTask): boolean {
  const retries = task.retry_count ?? 0;
  const max = task.max_retries ?? 3;
  if (task.status === "pending") return true;
  if (task.status === "failed" && retries < max) return true;
  return false;
}

export function selectRetryableCleanupTasks(tasks: CleanupAuthTask[]): CleanupAuthTask[] {
  return tasks.filter(isRetryable);
}

/**
 * Processes pending + failed (retry_count < max_retries) auth cleanup tasks.
 * Each task is attempted at most once per invocation; call again to retry failures.
 * Skips deleteUser when the user still owns surviving organizations (Bug 3) or still
 * holds a protecting membership in another org (Bug 5) — the sweep runs arbitrarily
 * later than the SQL that queued the task, so both guards must be re-checked here.
 */
export async function cleanupAuthUsers(
  organizationId: string,
  admin: PurgeAuthAdminClient,
): Promise<CleanupAuthUsersResult> {
  const result: CleanupAuthUsersResult = {
    completed: 0,
    failed: 0,
    exhausted: 0,
    skipped: 0,
    errors: [],
  };
  const attemptedIds = new Set<string>();

  while (true) {
    const { data: tasks, error } = await admin
      .from("deletion_cleanup_tasks")
      .select("*")
      .eq("organization_id", organizationId)
      .eq("resource_type", "auth_user")
      .in("status", ["pending", "failed"])
      .limit(10);

    if (error) throw new Error(error.message);

    const batch = selectRetryableCleanupTasks((tasks ?? []) as CleanupAuthTask[]).filter(
      (t) => !attemptedIds.has(t.id),
    );
    if (!batch.length) break;

    for (const task of batch) {
      attemptedIds.add(task.id);
      const nextRetry = (task.retry_count ?? 0) + 1;
      const maxRetries = task.max_retries ?? 3;

      try {
        const { error: claimError } = await admin
          .from("deletion_cleanup_tasks")
          .update({ status: "processing" })
          .eq("id", task.id);
        if (claimError) throw new Error(`Failed to claim task: ${claimError.message}`);

        if (!task.resource_id) {
          throw new Error("Missing auth user id.");
        }

        // Get app_user once, shared for both created_by and membership checks
        const { data: appUser, error: userError } = await admin
          .from("app_users")
          .select("id")
          .eq("auth_user_id", task.resource_id)
          .maybeSingle();
        if (userError) throw new Error(userError.message);

        // Check 1: user still owns surviving organizations
        if (appUser?.id) {
          const { data: orgs, error: orgError } = await admin
            .from("organizations")
            .select("id")
            .eq("created_by_user_id", appUser.id);
          if (orgError) throw new Error(orgError.message);
          const survivingOrgIds = (orgs ?? []).map((o: { id: string }) => o.id);

          if (shouldSkipAuthDeleteDueToCreatedOrgs(survivingOrgIds)) {
            const { error: skipError } = await admin
              .from("deletion_cleanup_tasks")
              .update({
                status: "completed",
                completed_at: new Date().toISOString(),
                last_error: `Skipped: user still created_by on ${survivingOrgIds.length} org(s).`,
              })
              .eq("id", task.id);
            if (skipError) throw new Error(`Failed to mark task skipped: ${skipError.message}`);
            result.skipped += 1;
            result.completed += 1;
            continue;
          }

          // Check 2: user has protecting membership in another org (Bug 5)
          const { data: protectingMembership, error: membershipError } = await admin
            .from("memberships")
            .select("id")
            .eq("user_id", appUser.id)
            .neq("organization_id", organizationId)
            .in("status", [...AUTH_CLEANUP_PROTECTING_STATUSES])
            .limit(1)
            .maybeSingle();
          if (membershipError) throw new Error(membershipError.message);

          if (protectingMembership) {
            const { error: skipError } = await admin
              .from("deletion_cleanup_tasks")
              .update({
                status: "completed",
                completed_at: new Date().toISOString(),
                last_error: "Skipped: user has protecting membership in another organization.",
              })
              .eq("id", task.id);
            if (skipError) throw new Error(`Failed to mark task skipped: ${skipError.message}`);
            result.skipped += 1;
            result.completed += 1;
            continue;
          }
        }

        const { error: deleteError } = await admin.auth.admin.deleteUser(task.resource_id);
        if (deleteError) {
          const message = deleteError.message.toLowerCase();
          const alreadyDeleted =
            message.includes("not found") || message.includes("user not found");
          if (!alreadyDeleted) throw new Error(deleteError.message);
        }

        const { error: completeError } = await admin
          .from("deletion_cleanup_tasks")
          .update({
            status: "completed",
            completed_at: new Date().toISOString(),
            last_error: null,
          })
          .eq("id", task.id);
        if (completeError)
          throw new Error(`Failed to mark task completed: ${completeError.message}`);
        result.completed += 1;
      } catch (err) {
        const message = err instanceof Error ? err.message : "Unknown error";
        const { error: failError } = await admin
          .from("deletion_cleanup_tasks")
          .update({
            status: "failed",
            last_error: message,
            retry_count: nextRetry,
          })
          .eq("id", task.id);
        if (failError)
          console.error(
            `[purge-auth-cleanup] failed to record failure for task ${task.id}`,
            failError,
          );

        result.failed += 1;
        result.errors.push(`${task.resource_id ?? task.id}: ${message}`);
        if (nextRetry >= maxRetries) result.exhausted += 1;
      }
    }
  }

  return result;
}
