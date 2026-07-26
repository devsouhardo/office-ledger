import type { NextRequest } from "next/server";
import { handlePerformanceDaily } from "@/server/services/supabase-domain";
export async function GET(req: NextRequest) {
  return handlePerformanceDaily(req);
}
