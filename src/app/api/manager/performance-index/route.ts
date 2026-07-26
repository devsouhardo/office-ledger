import type { NextRequest } from "next/server";
import { handlePerformanceIndex } from "@/server/services/supabase-domain";
export async function GET(req: NextRequest) {
  return handlePerformanceIndex(req);
}
