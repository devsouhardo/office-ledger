import type { NextRequest } from "next/server";
import { handleMasterchart } from "@/server/services/supabase-domain";
export async function GET(req: NextRequest) {
  return handleMasterchart(req);
}
