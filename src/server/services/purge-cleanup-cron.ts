// src/server/services/purge-cleanup-cron.ts
/** Cron: retry pending/failed deletion_cleanup_tasks via cleanupAuthUsers. */

import { NextResponse, type NextRequest } from "next/server"
import { createSupabaseAdminClient } from "@/lib/supabase/admin"
import {
  cleanupAuthUsers,
  selectRetryableCleanupTasks,
  type CleanupAuthTask,
  type CleanupAuthUsersResult,
  type PurgeAuthAdminClient,
} from "./purge-auth-cleanup.ts"
import { safeEqual } from "./purge-token.ts"

function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status })
}

export function cronAuthorized(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim()
  if (!secret) return { ok: false as const, status: 500, error: "CRON_SECRET is not configured." }
  const header = req.headers.get("authorization") ?? ""
  return safeEqual(header, `Bearer ${secret}`)
    ? { ok: true as const }
    : { ok: false as const, status: 401, error: "Unauthorized cron request." }
}

export function organizationIdsWithRetryableTasks(tasks: CleanupAuthTask[]): string[] {
  return [
    ...new Set(
      selectRetryableCleanupTasks(tasks)
        .map((t) => t.organization_id)
        .filter((id): id is string => Boolean(id)),
    ),
  ]
}

export async function handlePurgeCleanupCron(
  req: NextRequest,
  admin: PurgeAuthAdminClient = createSupabaseAdminClient() as PurgeAuthAdminClient,
) {
  const authorized = cronAuthorized(req)
  if (!authorized.ok) return jsonError(authorized.error, authorized.status)

  try {
    const { data: tasks, error } = await admin
      .from("deletion_cleanup_tasks")
      .select("id, resource_id, status, retry_count, max_retries, organization_id")
      .eq("resource_type", "auth_user")
      .in("status", ["pending", "failed"])
      .limit(500)

    if (error) throw new Error(error.message)

    const orgIds = organizationIdsWithRetryableTasks((tasks ?? []) as CleanupAuthTask[])
    const results: Array<{ organizationId: string } & CleanupAuthUsersResult> = []

    for (const organizationId of orgIds) {
      const cleanup = await cleanupAuthUsers(organizationId, admin)
      results.push({ organizationId, ...cleanup })
    }

    return NextResponse.json({
      success: true,
      organizationsProcessed: orgIds.length,
      results,
    })
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Purge cleanup cron failed.", 500)
  }
}
