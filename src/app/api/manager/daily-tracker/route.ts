import type { NextRequest } from "next/server";
import { handleDailyTracker } from "@/server/services/supabase-domain";
export async function GET(req: NextRequest) {
  return handleDailyTracker(req);
}
