import type { NextRequest } from "next/server";
import { handleWorkspaceCurrent } from "@/server/services/supabase-domain";
export async function GET(req: NextRequest) {
  return handleWorkspaceCurrent(req);
}
export async function PATCH(req: NextRequest) {
  return handleWorkspaceCurrent(req);
}
