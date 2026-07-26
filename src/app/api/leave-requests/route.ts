import type { NextRequest } from "next/server";
import { handleLeaveRequests } from "@/server/services/supabase-domain";
export async function GET(req: NextRequest) {
  return handleLeaveRequests(req);
}
export async function POST(req: NextRequest) {
  return handleLeaveRequests(req);
}
