import type { NextRequest } from "next/server";
import { handleMeetings } from "@/server/services/supabase-domain";
export async function GET(req: NextRequest) {
  return handleMeetings(req);
}
export async function POST(req: NextRequest) {
  return handleMeetings(req);
}
