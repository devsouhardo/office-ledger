import type { NextRequest } from "next/server";
import { handleTasks } from "@/server/services/supabase-domain";
export async function GET(req: NextRequest) {
  return handleTasks(req);
}
export async function POST(req: NextRequest) {
  return handleTasks(req);
}
