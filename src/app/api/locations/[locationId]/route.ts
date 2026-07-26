import { NextResponse } from "next/server";
export async function PATCH() {
  return NextResponse.json({
    ok: true,
    message:
      "Location manager reassignment is handled from workspace settings in the Supabase version.",
  });
}
