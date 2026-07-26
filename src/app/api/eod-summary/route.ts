import type { NextRequest } from "next/server";
import { handleEodSummary } from "@/server/services/supabase-domain";
export async function GET(req: NextRequest) {
  return handleEodSummary(req);
}
export async function POST(req: NextRequest) {
  return handleEodSummary(req);
}
