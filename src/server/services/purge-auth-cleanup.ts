// src/server/services/purge-auth-cleanup.ts
/** Post-purge auth.users cleanup with retry against deletion_cleanup_tasks. */

import { shouldSkipAuthDeleteDueToCreatedOrgs } from "./purge-organization-rules.ts";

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

async function survivingOrgIdsCreatedByAuthUser(
  admin: PurgeAuthAdminClient,
  authUserId: string,
): Promise<string[]> {
  const { data: appUser, error: userError } = await admin
    .from("app_users")
    .select("id")
    .eq("auth_user_id", authUserId)
    .maybeSingle();
  if (userError) throw new Error(userError.message);
  if (!appUser?.id) return [];

  const { data: orgs, error: orgError } = await admin
    .from("organizations")
    .select("id")
    .eq("created_by_user_id", appUser.id);
  if (orgError) throw new Error(orgError.message);
  return (orgs ?? []).map((o: { id: string }) => o.id);
}

/**
 * Processes pending + failed (retry_count < max_retries) auth cleanup tasks.
 * Each task is attempted at most once per invocation; call again to retry failures.
 * Skips deleteUser when the user still owns surviving organizations (Bug 3).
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

        const survivingOrgIds = await survivingOrgIdsCreatedByAuthUser(admin, task.resource_id);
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
        if (completeError) throw new Error(`Failed to mark task completed: ${completeError.message}`);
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
