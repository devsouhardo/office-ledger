import { NextResponse } from "next/server";
import { getSessionPayload } from "@/server/services/supabase-domain";

export async function GET() {
  const payload = await getSessionPayload();
  return NextResponse.json(payload ?? { user: null });
}
