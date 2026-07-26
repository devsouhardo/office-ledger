import type { NextRequest } from "next/server";
import { handleNotices } from "@/server/services/supabase-domain";
export async function GET(req: NextRequest) {
  return handleNotices(req);
}
export async function POST(req: NextRequest) {
  return handleNotices(req);
}
