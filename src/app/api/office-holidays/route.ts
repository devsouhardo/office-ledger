import type { NextRequest } from "next/server";
import { handleOfficeHolidays } from "@/server/services/supabase-domain";
export async function GET(req: NextRequest) {
  return handleOfficeHolidays(req);
}
export async function POST(req: NextRequest) {
  return handleOfficeHolidays(req);
}
