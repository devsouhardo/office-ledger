import type { NextRequest } from "next/server";
import { handlePerformanceCorrection } from "@/server/services/supabase-domain";
export async function POST(req: NextRequest) {
  return handlePerformanceCorrection(req);
}
