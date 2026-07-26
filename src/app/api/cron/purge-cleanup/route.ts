// src/app/api/cron/purge-cleanup/route.ts
import type { NextRequest } from "next/server";
import { handlePurgeCleanupCron } from "@/server/services/purge-cleanup-cron";

export async function GET(req: NextRequest) {
  return handlePurgeCleanupCron(req);
}

export async function POST(req: NextRequest) {
  return handlePurgeCleanupCron(req);
}
